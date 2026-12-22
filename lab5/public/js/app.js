const QUERY_BASE = `
  query {
    stats {
      users posts products comments reviews totalRecords
      avgPostReactions avgProductRating generatedAt
      topCountries { country count }
      topCategories { category count }
    }
    sources { name url status records fetched error lastUpdated }
    health { status uptimeSeconds records memoryMB queryCount avgQueryMs cacheSize }
  }
`;

const QUERY_USERS = `
  query ($filter: UserFilter, $sort: [SortInput!], $page: PageInput) {
    users(filter: $filter, sort: $sort, page: $page) {
      items {
        id name email age isActive tags score postCount
        location { country city }
      }
      pageInfo { page pageSize totalCount totalPages hasNextPage hasPreviousPage }
    }
  }
`;

const QUERY_POSTS = `
  query ($filter: PostFilter, $sort: [SortInput!], $page: PageInput) {
    posts(filter: $filter, sort: $sort, page: $page) {
      items {
        id title body tags reactions createdAt commentCount
        author { id name }
      }
      pageInfo { page pageSize totalCount totalPages hasNextPage hasPreviousPage }
    }
  }
`;

const QUERY_PRODUCTS = `
  query ($filter: ProductFilter, $sort: [SortInput!], $page: PageInput) {
    products(filter: $filter, sort: $sort, page: $page) {
      items { id title description category price rating stock inStock tags createdAt }
      pageInfo { page pageSize totalCount totalPages hasNextPage hasPreviousPage }
    }
  }
`;

const QUERY_SEARCH = `
  query ($query: String!, $limit: Int) {
    search(query: $query, limit: $limit) {
      __typename
      ... on User { id name email }
      ... on Post { id title }
      ... on Product { id title category }
    }
  }
`;

const QUERY_USER_DETAIL = `
  query ($id: ID!) {
    user(id: $id) {
      id name email age gender phone score postCount tags
      location { country city coordinates { lat lon } }
      company { name industry }
      posts(page: { page: 1, pageSize: 5 }, sort: [{ field: "reactions", direction: DESC }]) {
        items {
          id title reactions
          comments(page: { page: 1, pageSize: 3 }) {
            items { body author { name } }
            pageInfo { totalCount }
          }
          relatedPosts(limit: 2) { id title }
        }
        pageInfo { totalCount }
      }
      favorites(page: { page: 1, pageSize: 5 }) { items { id title price rating } }
    }
  }
`;

const QUERY_POST_DETAIL = `
  query ($id: ID!) {
    post(id: $id) {
      id title body tags reactions createdAt
      author { id name company { name } location { country } }
      comments(page: { page: 1, pageSize: 10 }, sort: [{ field: "likes", direction: DESC }]) {
        items { id body likes author { name } }
        pageInfo { totalCount }
      }
      relatedPosts(limit: 3) { id title }
    }
  }
`;

const QUERY_PRODUCT_DETAIL = `
  query ($id: ID!) {
    product(id: $id) {
      id title description category price rating stock inStock tags
      reviews(page: { page: 1, pageSize: 10 }, sort: [{ field: "rating", direction: DESC }]) {
        items { id rating body author { name } }
        pageInfo { totalCount }
      }
    }
  }
`;

const MUTATION_CREATE_POST = `
  mutation ($input: CreatePostInput!) {
    createPost(input: $input) { id title }
  }
`;

const MUTATION_REFRESH = `
  mutation {
    refreshSources {
      totalRecords startedAt finishedAt
      sources { name status records }
    }
  }
`;

const LIVE_POSTS = `
  subscription {
    postCreated { id title author { name } }
  }
`;

const LIVE_COMMENTS = `
  subscription {
    commentAdded { postId comment { body author { name } } }
  }
`;

const state = {
  tab: 'overview',
  page: 1,
  pageSize: 10,
  sort: { field: '', direction: 'ASC' },
  filters: {
    users: { search: '', country: '', minAge: '', maxAge: '', isActive: '', tag: '' },
    posts: { search: '', authorId: '', tag: '', minReactions: '', from: '', to: '' },
    products: { search: '', category: '', minPrice: '', maxPrice: '', minRating: '', inStock: '', tag: '' },
    search: { query: '' }
  },
  newpost: { title: '', body: '', tags: '' },
  stats: { topCountries: [], topCategories: [] }
};

const elements = {};
let liveSubscriptions = [];
let toastTimer = null;

function byId(id) {
  return document.getElementById(id);
}

function toast(message) {
  clearTimeout(toastTimer);
  elements.toast.textContent = message;
  elements.toast.classList.remove('hidden');
  toastTimer = setTimeout(() => elements.toast.classList.add('hidden'), 3500);
}

function showError(error) {
  console.error('[app]', error);
  toast(`Ошибка: ${error.message}`);
}

function numberOrNull(value) {
  if (value === '' || value == null) return undefined;
  const number = Number(value);
  return Number.isFinite(number) ? number : undefined;
}

function buildFilter() {
  const raw = state.filters[state.tab] || {};
  const result = {};

  for (const [key, value] of Object.entries(raw)) {
    if (value === '' || value == null) continue;
    if (['minAge', 'maxAge', 'minReactions', 'minPrice', 'maxPrice', 'minRating'].includes(key)) {
      result[key] = numberOrNull(value);
    } else if (key === 'isActive' || key === 'inStock') {
      result[key] = value === 'true';
    } else {
      result[key] = value;
    }
  }

  if (state.tab === 'posts' && raw.from) result.from = new Date(raw.from).toISOString();
  if (state.tab === 'posts' && raw.to) result.to = new Date(`${raw.to}T23:59:59`).toISOString();

  return Object.keys(result).length ? result : undefined;
}

function buildSort() {
  if (!state.sort.field) return undefined;
  return [{ field: state.sort.field, direction: state.sort.direction }];
}

function renderTabs() {
  elements.tabs.innerHTML = [
    ['overview', 'Обзор'], ['users', 'Пользователи'], ['posts', 'Посты'],
    ['products', 'Товары'], ['search', 'Поиск']
  ].map(([tab, label]) => `<button class="tab ${state.tab === tab ? 'active' : ''}" data-tab="${tab}">${label}</button>`).join('');
}

async function loadBase() {
  try {
    const data = await gql.request(QUERY_BASE);
    elements.health.innerHTML = Views.renderHealth(data);
    state.stats = data.stats;
    if (state.tab === 'overview') {
      elements.results.innerHTML = Views.renderOverview(data);
      elements.pagination.innerHTML = '';
    }
    elements.filters.innerHTML = Views.renderFilters(state);
  } catch (error) {
    showError(error);
  }
}

async function loadData() {
  if (state.tab === 'overview') {
    await loadBase();
    return;
  }

  elements.results.innerHTML = '<div class="loading">Загружаем данные через GraphQL…</div>';
  elements.pagination.innerHTML = '';

  try {
    if (state.tab === 'search') {
      const query = (state.filters.search.query || '').trim();
      if (!query) {
        elements.results.innerHTML = '<div class="loading">Введите запрос в поле слева</div>';
        return;
      }
      const data = await gql.request(QUERY_SEARCH, { query, limit: 20 });
      elements.results.innerHTML = Views.renderSearch(data.search);
      elements.resultHead.textContent = `Результаты поиска: ${data.search.length}`;
      return;
    }

    const variables = {
      filter: buildFilter(),
      sort: buildSort(),
      page: { page: state.page, pageSize: state.pageSize }
    };

    let connection;
    let title;
    if (state.tab === 'users') {
      connection = (await gql.request(QUERY_USERS, variables)).users;
      title = 'Пользователи';
    } else if (state.tab === 'posts') {
      connection = (await gql.request(QUERY_POSTS, variables)).posts;
      title = 'Посты';
    } else {
      connection = (await gql.request(QUERY_PRODUCTS, variables)).products;
      title = 'Товары';
    }

    elements.resultHead.innerHTML = `<h2>${title}</h2><span class="muted">Показано ${Views.formatNumber(connection.pageInfo.totalCount)}</span>`;
    elements.results.innerHTML = Views.renderTable(state.tab, connection);
    elements.pagination.innerHTML = Views.renderPagination(connection.pageInfo, state.tab);
  } catch (error) {
    showError(error);
    elements.results.innerHTML = `<div class="loading">${Views.escapeHtml(error.message)}</div>`;
  }
}

async function openDetail(type, id) {
  const queries = {
    user: QUERY_USER_DETAIL,
    post: QUERY_POST_DETAIL,
    product: QUERY_PRODUCT_DETAIL
  };
  const fields = { user: 'user', post: 'post', product: 'product' };

  elements.detailContent.innerHTML = '<div class="loading">Загружаем вложенные данные…</div>';
  elements.detail.classList.remove('hidden');

  try {
    const data = await gql.request(queries[type], { id });
    elements.detailContent.innerHTML = Views.renderDetail(type, data[fields[type]]);
  } catch (error) {
    showError(error);
    elements.detailContent.innerHTML = `<div class="loading">${Views.escapeHtml(error.message)}</div>`;
  }
}

function appendLive(text) {
  const item = document.createElement('div');
  item.className = 'live-item';
  item.innerHTML = text;
  elements.liveList.prepend(item);
  while (elements.liveList.children.length > 12) elements.liveList.lastChild.remove();
}

function startLive() {
  liveSubscriptions.push(gql.subscribe(LIVE_POSTS, (data) => {
    appendLive(`<strong>Новый пост</strong><br>${Views.escapeHtml(data.postCreated.title)} · ${Views.escapeHtml(data.postCreated.author.name)}`);
  }, (error) => console.warn('[live:posts]', error)));

  liveSubscriptions.push(gql.subscribe(LIVE_COMMENTS, (data) => {
    appendLive(`<strong>Комментарий</strong><br>${Views.escapeHtml(data.commentAdded.comment.author.name)}: ${Views.escapeHtml(data.commentAdded.comment.body)}`);
  }, (error) => console.warn('[live:comments]', error)));
}

async function refreshSources() {
  toast('Обновляем источники…');
  try {
    const data = await gql.request(MUTATION_REFRESH);
    toast(`Источники обновлены: ${Views.formatNumber(data.refreshSources.totalRecords)} записей`);
    await loadBase();
    await loadData();
  } catch (error) {
    showError(error);
  }
}

async function createPost() {
  const input = {
    title: state.newpost.title.trim(),
    body: state.newpost.body.trim(),
    tags: state.newpost.tags.split(',').map((tag) => tag.trim()).filter(Boolean)
  };

  if (!input.title || !input.body) {
    toast('Заполните заголовок и текст поста');
    return;
  }

  try {
    await gql.request(MUTATION_CREATE_POST, { input });
    toast('Пост создан');
    state.newpost = { title: '', body: '', tags: '' };
    state.page = 1;
    elements.filters.innerHTML = Views.renderFilters(state);
    await loadData();
  } catch (error) {
    showError(error);
  }
}

function bindEvents() {
  elements.tabs.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-tab]');
    if (!button) return;
    state.tab = button.dataset.tab;
    state.page = 1;
    state.sort = { field: '', direction: 'ASC' };
    renderTabs();
    elements.filters.innerHTML = Views.renderFilters(state);
    loadData();
  });

  elements.filters.addEventListener('input', (event) => {
    const element = event.target;
    const field = element.dataset.filter;
    const tab = element.dataset.tab;
    if (!field) return;

    if (tab === 'sort') state.sort[field] = element.value;
    else if (tab === 'page') {
      state.pageSize = Number(element.value) || 10;
      state.page = 1;
    } else if (tab === 'newpost') state.newpost[field] = element.value;
    else if (state.filters[tab]) state.filters[tab][field] = element.value;
  });

  elements.filters.addEventListener('change', (event) => {
    const element = event.target;
    if (!element.dataset.filter) return;
    const field = element.dataset.filter;
    const tab = element.dataset.tab;

    if (tab === 'sort') state.sort[field] = element.value;
    else if (tab === 'page') {
      state.pageSize = Number(element.value) || 10;
      state.page = 1;
    } else if (state.filters[tab]) state.filters[tab][field] = element.value;
  });

  document.addEventListener('click', async (event) => {
    const actionElement = event.target.closest('[data-action]');
    if (actionElement) {
      const action = actionElement.dataset.action;
      if (action === 'apply') {
        state.page = 1;
        await loadData();
      } else if (action === 'reset') {
        const tab = state.tab;
        for (const key of Object.keys(state.filters[tab] || {})) state.filters[tab][key] = '';
        state.sort = { field: '', direction: 'ASC' };
        state.page = 1;
        elements.filters.innerHTML = Views.renderFilters(state);
        await loadData();
      } else if (action === 'prev' || action === 'next') {
        state.page = Math.max(1, state.page + (action === 'next' ? 1 : -1));
        await loadData();
      } else if (action === 'create-post') {
        await createPost();
      } else if (action === 'detail') {
        await openDetail(actionElement.dataset.type, actionElement.dataset.id);
      } else if (action === 'close-detail') {
        elements.detail.classList.add('hidden');
      }
      return;
    }

    const row = event.target.closest('tr[data-action="detail"]');
    if (row) {
      await openDetail(row.dataset.type, row.dataset.id);
      return;
    }

    if (event.target === elements.detail) elements.detail.classList.add('hidden');
  });

  elements.refreshBtn.addEventListener('click', refreshSources);
}

async function init() {
  elements.tabs = byId('tabs');
  elements.filters = byId('filters');
  elements.results = byId('results');
  elements.resultHead = byId('resultHead');
  elements.pagination = byId('pagination');
  elements.health = byId('health');
  elements.liveList = byId('liveList');
  elements.detail = byId('detail');
  elements.detailContent = byId('detailContent');
  elements.toast = byId('toast');
  elements.refreshBtn = byId('refreshBtn');

  renderTabs();
  bindEvents();
  await loadBase();
  startLive();
}

document.addEventListener('DOMContentLoaded', init);
