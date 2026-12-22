'use strict';

const { GraphQLScalarType, Kind } = require('graphql');
const { makeExecutableSchema } = require('@graphql-tools/schema');
const { paginate } = require('./query');

const typeDefs = /* GraphQL */ `
  scalar DateTime
  scalar JSON

  enum SortDirection { ASC DESC }

  enum SourceStatus { OK PARTIAL FALLBACK }

  input SortInput {
    field: String!
    direction: SortDirection = ASC
  }

  input PageInput {
    page: Int = 1
    pageSize: Int = 20
  }

  input UserFilter {
    id: ID
    search: String
    country: String
    city: String
    gender: String
    minAge: Int
    maxAge: Int
    isActive: Boolean
    tag: String
    and: [UserFilter!]
    or: [UserFilter!]
    not: UserFilter
  }

  input PostFilter {
    id: ID
    search: String
    authorId: ID
    tag: String
    minReactions: Int
    maxReactions: Int
    from: DateTime
    to: DateTime
    and: [PostFilter!]
    or: [PostFilter!]
    not: PostFilter
  }

  input ProductFilter {
    id: ID
    search: String
    category: String
    minPrice: Float
    maxPrice: Float
    minRating: Float
    inStock: Boolean
    tag: String
    and: [ProductFilter!]
    or: [ProductFilter!]
    not: ProductFilter
  }

  input CreatePostInput {
    title: String!
    body: String!
    tags: [String!]
    authorId: ID
  }

  input UpdatePostInput {
    title: String
    body: String
    tags: [String!]
    reactions: Int
  }

  type Coordinates { lat: Float!, lon: Float! }
  type Location { country: String!, city: String!, coordinates: Coordinates! }
  type Company { name: String!, industry: String! }

  type User {
    id: ID!
    name: String!
    email: String!
    age: Int!
    gender: String!
    phone: String!
    registeredAt: DateTime!
    isActive: Boolean!
    location: Location!
    company: Company
    tags: [String!]!
    score: Float!
    postCount: Int!
    favoriteCount: Int!
    source: String!
    posts(filter: PostFilter, sort: [SortInput!], page: PageInput): PostConnection!
    favorites(page: PageInput): ProductConnection!
  }

  type Comment {
    id: ID!
    body: String!
    createdAt: DateTime!
    likes: Int!
    source: String!
    author: User!
    post: Post
  }

  type Post {
    id: ID!
    title: String!
    body: String!
    tags: [String!]!
    reactions: Int!
    createdAt: DateTime!
    updatedAt: DateTime
    source: String!
    author: User!
    commentCount: Int!
    comments(sort: [SortInput!], page: PageInput): CommentConnection!
    relatedPosts(limit: Int = 5): [Post!]!
  }

  type Review {
    id: ID!
    rating: Int!
    body: String!
    createdAt: DateTime!
    author: User!
  }

  type Product {
    id: ID!
    title: String!
    description: String!
    category: String!
    price: Float!
    rating: Float!
    stock: Int!
    inStock: Boolean!
    tags: [String!]!
    createdAt: DateTime!
    source: String!
    reviews(sort: [SortInput!], page: PageInput): ReviewConnection!
  }

  type PageInfo {
    page: Int!
    pageSize: Int!
    totalCount: Int!
    totalPages: Int!
    hasNextPage: Boolean!
    hasPreviousPage: Boolean!
  }

  type UserEdge { cursor: String!, node: User! }
  type PostEdge { cursor: String!, node: Post! }
  type ProductEdge { cursor: String!, node: Product! }
  type CommentEdge { cursor: String!, node: Comment! }
  type ReviewEdge { cursor: String!, node: Review! }

  type UserConnection { items: [User!]!, edges: [UserEdge!]!, pageInfo: PageInfo! }
  type PostConnection { items: [Post!]!, edges: [PostEdge!]!, pageInfo: PageInfo! }
  type ProductConnection { items: [Product!]!, edges: [ProductEdge!]!, pageInfo: PageInfo! }
  type CommentConnection { items: [Comment!]!, edges: [CommentEdge!]!, pageInfo: PageInfo! }
  type ReviewConnection { items: [Review!]!, edges: [ReviewEdge!]!, pageInfo: PageInfo! }

  union SearchResult = User | Post | Product

  type CountryCount { country: String!, count: Int! }
  type CategoryCount { category: String!, count: Int! }

  type Stats {
    users: Int!
    posts: Int!
    products: Int!
    comments: Int!
    reviews: Int!
    totalRecords: Int!
    avgPostReactions: Float!
    avgProductRating: Float!
    topCountries: [CountryCount!]!
    topCategories: [CategoryCount!]!
    generatedAt: DateTime
  }

  type SourceInfo {
    name: String!
    url: String
    status: String!
    records: Int!
    fetched: Int!
    error: String
    lastUpdated: DateTime!
  }

  type Health {
    status: String!
    uptimeSeconds: Float!
    records: Int!
    memoryMB: Float!
    queryCount: Int!
    avgQueryMs: Float!
    cacheSize: Int!
  }

  type RefreshResult {
    startedAt: DateTime!
    finishedAt: DateTime!
    sources: [SourceInfo!]!
    totalRecords: Int!
  }

  type CommentNotice { postId: ID!, comment: Comment! }

  type Query {
    users(filter: UserFilter, sort: [SortInput!], page: PageInput): UserConnection!
    user(id: ID!): User
    posts(filter: PostFilter, sort: [SortInput!], page: PageInput): PostConnection!
    post(id: ID!): Post
    products(filter: ProductFilter, sort: [SortInput!], page: PageInput): ProductConnection!
    product(id: ID!): Product
    search(query: String!, limit: Int = 20): [SearchResult!]!
    stats: Stats!
    sources: [SourceInfo!]!
    health: Health!
  }

  type Mutation {
    createPost(input: CreatePostInput!): Post!
    updatePost(id: ID!, input: UpdatePostInput!): Post!
    deletePost(id: ID!): Boolean!
    addComment(postId: ID!, body: String!, authorId: ID): Comment!
    likePost(id: ID!): Post!
    toggleFavorite(userId: ID!, productId: ID!): User!
    refreshSources: RefreshResult!
  }

  type Subscription {
    postCreated: Post!
    postUpdated: Post!
    commentAdded(postId: ID): CommentNotice!
    statsChanged: Stats!
  }
`;

const DateTimeScalar = new GraphQLScalarType({
  name: 'DateTime',
  serialize(value) {
    if (value instanceof Date) return value.toISOString();
    if (value == null) return null;
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) throw new Error('Некорректное значение DateTime');
    return date.toISOString();
  },
  parseValue(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) throw new Error('Некорректное значение DateTime');
    return date.toISOString();
  },
  parseLiteral(ast) {
    if (ast.kind !== Kind.STRING) throw new Error('DateTime должен быть строкой');
    const date = new Date(ast.value);
    if (Number.isNaN(date.getTime())) throw new Error('Некорректное значение DateTime');
    return date.toISOString();
  }
});

const JSONScalar = new GraphQLScalarType({
  name: 'JSON',
  serialize: (value) => value,
  parseValue: (value) => value,
  parseLiteral(ast) {
    if (ast.kind === Kind.STRING) return ast.value;
    if (ast.kind === Kind.INT || ast.kind === Kind.FLOAT) return Number(ast.value);
    if (ast.kind === Kind.BOOLEAN) return ast.value;
    if (ast.kind === Kind.NULL) return null;
    if (ast.kind === Kind.LIST) return ast.values.map((child) => JSONScalar.parseLiteral(child));
    if (ast.kind === Kind.OBJECT) {
      const result = {};
      for (const field of ast.fields) result[field.name.value] = JSONScalar.parseLiteral(field.value);
      return result;
    }
    return null;
  }
});

function filteredIterator(store, topic, predicate) {
  const source = store.pubsub.iterator(topic);
  return (async function* generator() {
    for await (const payload of source) {
      if (predicate(payload)) yield payload;
    }
  })();
}

const resolvers = {
  DateTime: DateTimeScalar,
  JSON: JSONScalar,

  Query: {
    users: (_, args, { store }) => store.allUsers(args.filter, args.sort, args.page),
    user: (_, { id }, { store }) => store.user(id),
    posts: (_, args, { store }) => store.allPosts(args.filter, args.sort, args.page),
    post: (_, { id }, { store }) => store.post(id),
    products: (_, args, { store }) => store.allProducts(args.filter, args.sort, args.page),
    product: (_, { id }, { store }) => store.product(id),
    search: (_, { query, limit }, { store }) => store.searchGlobal(query, limit)
      .map(({ node, type }) => ({
        ...node,
        __typename: type === 'user' ? 'User' : type === 'post' ? 'Post' : 'Product'
      })),
    stats: (_, __, { store }) => store.stats(),
    sources: (_, __, { store }) => store.sources,
    health: (_, __, { store }) => store.health()
  },

  SearchResult: {
    __resolveType: (object) => object.__typename || null
  },

  User: {
    score: (user, _, { store }) => store.userScore(user),
    postCount: (user, _, { store }) => store.userPostCount(user),
    favoriteCount: (user) => user.favoriteProductIds.length,
    posts: (user, args, { store }) => store.postsOf(user.id, args.filter, args.sort, args.page),
    favorites: (user, args, { store }) => paginate(store.favoritesOf(user.id), args.page)
  },

  Post: {
    author: (post, _, { store }) => store.user(post.authorId),
    commentCount: (post, _, { store }) => store.commentsByPost.get(post.id)?.length || 0,
    comments: (post, args, { store }) => store.commentsOf(post.id, args.sort, args.page),
    relatedPosts: (post, args, { store }) => store.relatedPosts(post.id, args.limit)
  },

  Comment: {
    author: (comment, _, { store }) => store.user(comment.authorId),
    post: (comment, _, { store }) => store.post(comment.postId)
  },

  Review: {
    author: (review, _, { store }) => store.user(review.authorId)
  },

  Product: {
    inStock: (product) => product.stock > 0,
    reviews: (product, args, { store }) => store.reviewsOf(product.id, args.sort, args.page)
  },

  Mutation: {
    createPost: (_, { input }, { store }) => store.createPost(input),
    updatePost: (_, { id, input }, { store }) => store.updatePost(id, input),
    deletePost: (_, { id }, { store }) => store.deletePost(id),
    addComment: (_, { postId, body, authorId }, { store }) => store.addComment(postId, body, authorId),
    likePost: (_, { id }, { store }) => store.likePost(id),
    toggleFavorite: (_, { userId, productId }, { store }) => store.toggleFavorite(userId, productId),
    refreshSources: (_, __, { store }) => store.refreshSources()
  },

  Subscription: {
    postCreated: {
      subscribe: (_, __, { store }) => store.pubsub.iterator('postCreated'),
      resolve: (payload) => payload
    },
    postUpdated: {
      subscribe: (_, __, { store }) => store.pubsub.iterator('postUpdated'),
      resolve: (payload) => payload
    },
    commentAdded: {
      subscribe: (_, args, { store }) => filteredIterator(
        store,
        'commentAdded',
        (payload) => !args.postId || payload.postId === args.postId
      ),
      resolve: (payload) => payload
    },
    statsChanged: {
      subscribe: (_, __, { store }) => store.pubsub.iterator('statsChanged'),
      resolve: (payload) => payload
    }
  }
};

function createSchema() {
  return makeExecutableSchema({ typeDefs, resolvers });
}

module.exports = { createSchema, typeDefs };
