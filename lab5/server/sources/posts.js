'use strict';

const { mulberry32 } = require('../util');
const { fetchJson, makePost, makeComment, COMMENT_BODIES } = require('./common');

const TARGET_POSTS = 3000;

module.exports = async function collectPosts(authorIds) {
  const random = mulberry32(30303);
  const errors = [];
  const realPosts = [];
  const realComments = [];

  try {
    const [posts, comments] = await Promise.all([
      fetchJson('https://jsonplaceholder.typicode.com/posts'),
      fetchJson('https://jsonplaceholder.typicode.com/comments')
    ]);
    if (Array.isArray(posts)) realPosts.push(...posts);
    if (Array.isArray(comments)) realComments.push(...comments);
  } catch (err) {
    errors.push(err.message);
  }

  const hasReal = realPosts.length > 0;
  const bodies = realComments.length
    ? realComments.map((item) => item.body)
    : COMMENT_BODIES;

  const posts = [];
  for (let index = 1; index <= TARGET_POSTS; index += 1) {
    const sample = realPosts[index % (realPosts.length || 1)];
    posts.push(makePost(index, random, authorIds, {
      title: sample?.title ? `${sample.title} #${index}` : undefined,
      body: sample?.body,
      authorId: index <= authorIds.length ? authorIds[index - 1] : undefined,
      source: hasReal ? 'jsonplaceholder.typicode.com' : 'synthetic'
    }));
  }

  const comments = [];
  for (const post of posts) {
    const count = 2 + Math.floor(random() * 4);
    for (let i = 0; i < count; i += 1) {
      comments.push(makeComment(comments.length + 1, random, post.id, authorIds, {
        body: bodies[Math.floor(random() * bodies.length)],
        source: hasReal ? 'jsonplaceholder.typicode.com' : 'synthetic'
      }));
    }
  }

  return {
    posts,
    comments,
    status: errors.length ? (hasReal ? 'partial' : 'fallback') : 'ok',
    fetched: realPosts.length + realComments.length,
    count: posts.length + comments.length,
    error: errors.length ? errors.join('; ') : null,
    url: 'https://jsonplaceholder.typicode.com/'
  };
};
