'use strict';

const { EventEmitter } = require('node:events');

const storage = require('./storage');
const { collectAll } = require('./collect');
const { makePost, makeComment } = require('./sources/common');
const { createCache, mulberry32, round } = require('./util');
const {
  matchFilter, evaluators, applySort, paginate, buildSearchIndex, search
} = require('./query');

class PubSub {
  constructor() {
    this.emitter = new EventEmitter();
    this.emitter.setMaxListeners(0);
  }

  publish(topic, payload) {
    this.emitter.emit(topic, payload);
  }

  iterator(topic) {
    const emitter = this.emitter;
    const queue = [];
    let pending = null;
    let closed = false;

    const handler = (payload) => {
      if (pending) {
        const resolve = pending;
        pending = null;
        resolve({ value: payload, done: false });
      } else {
        queue.push(payload);
      }
    };

    emitter.on(topic, handler);

    return {
      [Symbol.asyncIterator]() { return this; },
      next() {
        if (queue.length) return Promise.resolve({ value: queue.shift(), done: false });
        if (closed) return Promise.resolve({ value: undefined, done: true });
        return new Promise((resolve) => { pending = resolve; });
      },
      return() {
        closed = true;
        emitter.off(topic, handler);
        if (pending) {
          pending({ value: undefined, done: true });
          pending = null;
        }
        return Promise.resolve({ done: true });
      },
      throw(error) {
        this.return();
        return Promise.reject(error);
      }
    };
  }
}

class DataStore {
  constructor() {
    this.data = null;
    this.byId = {};
    this.commentsByPost = new Map();
    this.reviewsByProduct = new Map();
    this.postsByAuthor = new Map();
    this.searchIndex = new Map();
    this.sources = [];
    this.cache = createCache(200, 30000);
    this.pubsub = new PubSub();
    this.startedAt = Date.now();
    this.queryCount = 0;
    this.totalQueryMs = 0;
    this.saveTimer = null;
  }

  async init() {
    const stored = storage.load();
    if (stored) {
      this.hydrate(stored);
      console.log(`[data] Снимок загружен: ${this.totalRecords()} записей`);
      return;
    }

    const result = await collectAll();
    this.hydrate(result.data);
    storage.save(result.data);
    console.log(`[data] Собрано ${this.totalRecords()} записей из ${result.sources.length} источников`);
  }

  hydrate(data) {
    this.data = data;
    this.byId = {
      user: new Map(data.users.map((item) => [item.id, item])),
      post: new Map(data.posts.map((item) => [item.id, item])),
      product: new Map(data.products.map((item) => [item.id, item])),
      comment: new Map(data.comments.map((item) => [item.id, item])),
      review: new Map(data.reviews.map((item) => [item.id, item]))
    };

    this.commentsByPost = new Map();
    for (const comment of data.comments) {
      if (!this.commentsByPost.has(comment.postId)) this.commentsByPost.set(comment.postId, []);
      this.commentsByPost.get(comment.postId).push(comment);
    }

    this.reviewsByProduct = new Map();
    for (const review of data.reviews) {
      if (!this.reviewsByProduct.has(review.productId)) this.reviewsByProduct.set(review.productId, []);
      this.reviewsByProduct.get(review.productId).push(review);
    }

    this.postsByAuthor = new Map();
    for (const post of data.posts) {
      if (!this.postsByAuthor.has(post.authorId)) this.postsByAuthor.set(post.authorId, []);
      this.postsByAuthor.get(post.authorId).push(post);
    }

    this.searchIndex = buildSearchIndex({
      user: data.users,
      post: data.posts,
      product: data.products
    });

    this.sources = data.meta?.sources || [];
    this.invalidate();
  }

  invalidate() {
    this.cache.clear();
  }

  totalRecords() {
    if (!this.data) return 0;
    return this.data.users.length + this.data.posts.length + this.data.products.length +
      this.data.comments.length + this.data.reviews.length;
  }

  get(type, id) {
    return this.byId[type]?.get(id) || null;
  }

  user(id) { return this.get('user', id); }
  post(id) { return this.get('post', id); }
  product(id) { return this.get('product', id); }
  comment(id) { return this.get('comment', id); }
  review(id) { return this.get('review', id); }

  userPostCount(user) {
    return this.postsByAuthor.get(user.id)?.length || 0;
  }

  userScore(user) {
    const posts = this.postsByAuthor.get(user.id) || [];
    const reactions = posts.reduce((sum, post) => sum + post.reactions, 0);
    return round(user.age * 0.1 + posts.length * 2 + reactions * 0.01, 2);
  }

  commentsOf(postId, sort, page) {
    const items = applySort(this.commentsByPost.get(postId) || [], sort, 'comment');
    return paginate(items, page);
  }

  reviewsOf(productId, sort, page) {
    const items = applySort(this.reviewsByProduct.get(productId) || [], sort, 'review');
    return paginate(items, page);
  }

  postsOf(userId, filter, sort, page) {
    let items = this.postsByAuthor.get(userId) || [];
    if (filter) items = items.filter((post) => matchFilter(post, filter, evaluators.post));
    items = applySort(items, sort, 'post', {
      authorName: (post) => this.user(post.authorId)?.name,
      commentCount: (post) => this.commentsByPost.get(post.id)?.length || 0
    });
    return paginate(items, page);
  }

  favoritesOf(userId) {
    const user = this.user(userId);
    if (!user) return [];
    return user.favoriteProductIds.map((id) => this.product(id)).filter(Boolean);
  }

  relatedPosts(postId, limit = 5) {
    const source = this.post(postId);
    if (!source) return [];

    return this.data.posts
      .filter((post) => post.id !== postId)
      .map((post) => ({
        post,
        weight: post.tags.filter((tag) => source.tags.includes(tag)).length * 100 +
          (post.authorId === source.authorId ? 20 : 0) + post.reactions * 0.01
      }))
      .filter((entry) => entry.weight > 0)
      .sort((a, b) => b.weight - a.weight)
      .slice(0, Math.min(limit, 20))
      .map((entry) => entry.post);
  }

  allUsers(filter, sort, page) {
    let items = this.data.users;
    if (filter) items = items.filter((user) => matchFilter(user, filter, evaluators.user));
    items = applySort(items, sort, 'user', {
      score: (user) => this.userScore(user),
      country: (user) => user.location.country,
      city: (user) => user.location.city,
      postCount: (user) => this.userPostCount(user)
    });
    return paginate(items, page);
  }

  allPosts(filter, sort, page) {
    let items = this.data.posts;
    if (filter) items = items.filter((post) => matchFilter(post, filter, evaluators.post));
    items = applySort(items, sort, 'post', {
      authorName: (post) => this.user(post.authorId)?.name,
      commentCount: (post) => this.commentsByPost.get(post.id)?.length || 0
    });
    return paginate(items, page);
  }

  allProducts(filter, sort, page) {
    let items = this.data.products;
    if (filter) items = items.filter((product) => matchFilter(product, filter, evaluators.product));
    items = applySort(items, sort, 'product');
    return paginate(items, page);
  }

  searchGlobal(query, limit) {
    return search(this.searchIndex, query, limit).map((key) => {
      const separator = key.indexOf(':');
      const type = key.slice(0, separator);
      const id = key.slice(separator + 1);
      const node = this.get(type, id);
      return node ? { type, node } : null;
    }).filter(Boolean);
  }

  stats() {
    const users = this.data.users.length;
    const posts = this.data.posts.length;
    const products = this.data.products.length;

    const countryCounts = new Map();
    for (const user of this.data.users) {
      countryCounts.set(user.location.country, (countryCounts.get(user.location.country) || 0) + 1);
    }
    const categoryCounts = new Map();
    for (const product of this.data.products) {
      categoryCounts.set(product.category, (categoryCounts.get(product.category) || 0) + 1);
    }

    const topCountries = [...countryCounts].map(([country, count]) => ({ country, count }))
      .sort((a, b) => b.count - a.count).slice(0, 10);
    const topCategories = [...categoryCounts].map(([category, count]) => ({ category, count }))
      .sort((a, b) => b.count - a.count).slice(0, 10);

    const reactionSum = this.data.posts.reduce((sum, post) => sum + post.reactions, 0);
    const ratingSum = this.data.products.reduce((sum, product) => sum + product.rating, 0);

    return {
      users,
      posts,
      products,
      comments: this.data.comments.length,
      reviews: this.data.reviews.length,
      totalRecords: this.totalRecords(),
      avgPostReactions: posts ? round(reactionSum / posts, 2) : 0,
      avgProductRating: products ? round(ratingSum / products, 2) : 0,
      topCountries,
      topCategories,
      generatedAt: this.data.meta?.generatedAt || null
    };
  }

  health() {
    return {
      status: 'ok',
      uptimeSeconds: round((Date.now() - this.startedAt) / 1000, 1),
      records: this.totalRecords(),
      memoryMB: round(process.memoryUsage().heapUsed / 1024 / 1024, 1),
      queryCount: this.queryCount,
      avgQueryMs: this.queryCount ? round(this.totalQueryMs / this.queryCount, 2) : 0,
      cacheSize: this.cache.size
    };
  }

  recordQuery(ms) {
    this.queryCount += 1;
    this.totalQueryMs += ms;
  }

  scheduleSave() {
    this.invalidate();
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.saveNow(), 500);
  }

  saveNow() {
    clearTimeout(this.saveTimer);
    this.saveTimer = null;
    if (this.data) storage.save(this.data);
  }

  random(seed = Date.now()) {
    return mulberry32(seed >>> 0);
  }

  createPost(input) {
    const authorId = this.user(input.authorId) ? input.authorId : this.data.users[0].id;
    const post = makePost(this.data.posts.length + 1, this.random(), [authorId], {
      title: input.title,
      body: input.body,
      tags: input.tags || [],
      authorId,
      source: 'mutation'
    });

    this.data.posts.push(post);
    this.byId.post.set(post.id, post);
    if (!this.postsByAuthor.has(authorId)) this.postsByAuthor.set(authorId, []);
    this.postsByAuthor.get(authorId).push(post);

    this.scheduleSave();
    this.pubsub.publish('postCreated', post);
    return post;
  }

  updatePost(id, input) {
    const post = this.post(id);
    if (!post) throw new Error(`Пост ${id} не найден`);

    for (const field of ['title', 'body', 'tags', 'reactions']) {
      if (input[field] != null) post[field] = input[field];
    }
    post.updatedAt = new Date().toISOString();

    this.scheduleSave();
    this.pubsub.publish('postUpdated', post);
    return post;
  }

  deletePost(id) {
    const post = this.post(id);
    if (!post) return false;

    this.data.posts = this.data.posts.filter((item) => item.id !== id);
    this.byId.post.delete(id);
    const authorPosts = this.postsByAuthor.get(post.authorId) || [];
    this.postsByAuthor.set(post.authorId, authorPosts.filter((item) => item.id !== id));

    const commentIds = (this.commentsByPost.get(id) || []).map((comment) => comment.id);
    this.data.comments = this.data.comments.filter((item) => !commentIds.includes(item.id));
    for (const commentId of commentIds) this.byId.comment.delete(commentId);
    this.commentsByPost.delete(id);

    this.scheduleSave();
    return true;
  }

  addComment(postId, body, authorId) {
    const post = this.post(postId);
    if (!post) throw new Error(`Пост ${postId} не найден`);

    const chosenAuthor = this.user(authorId) ? authorId : this.data.users[0].id;
    const comment = makeComment(
      this.data.comments.length + 1,
      this.random(),
      postId,
      [chosenAuthor],
      { body, source: 'mutation' }
    );

    this.data.comments.push(comment);
    this.byId.comment.set(comment.id, comment);
    if (!this.commentsByPost.has(postId)) this.commentsByPost.set(postId, []);
    this.commentsByPost.get(postId).push(comment);

    this.scheduleSave();
    this.pubsub.publish('commentAdded', { postId, comment });
    return comment;
  }

  likePost(id) {
    const post = this.post(id);
    if (!post) throw new Error(`Пост ${id} не найден`);
    post.reactions += 1;
    this.scheduleSave();
    this.pubsub.publish('postUpdated', post);
    return post;
  }

  toggleFavorite(userId, productId) {
    const user = this.user(userId);
    const product = this.product(productId);
    if (!user || !product) throw new Error('Пользователь или товар не найден');

    const index = user.favoriteProductIds.indexOf(productId);
    if (index >= 0) user.favoriteProductIds.splice(index, 1);
    else user.favoriteProductIds.push(productId);

    this.scheduleSave();
    return user;
  }

  async refreshSources() {
    const result = await collectAll();
    this.hydrate(result.data);
    storage.save(result.data);
    this.pubsub.publish('statsChanged', this.stats());
    return {
      startedAt: result.startedAt,
      finishedAt: result.finishedAt,
      sources: result.sources,
      totalRecords: result.totalRecords
    };
  }
}

module.exports = { DataStore, PubSub };
