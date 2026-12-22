function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[char]);
}

function formatNumber(value) {
  return new Intl.NumberFormat('ru-RU').format(Number(value) || 0);
}

function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('ru-RU');
}

function tagsHtml(tags) {
  return (tags || []).slice(0, 5).map((tag) => `<span class="tag">${escapeHtml(tag)}</span>`).join('');
}

const SORT_FIELDS = {
  users: [
    ['name', 'Имя'], ['age', 'Возраст'], ['registeredAt', 'Дата регистрации'],
    ['score', 'Очки'], ['postCount', 'Посты'], ['email', 'Email']
  ],
  posts: [
    ['createdAt', 'Дата'], ['reactions', 'Реакции'], ['title', 'Заголовок'], ['commentCount', 'Комментарии']
  ],
  products: [
    ['title', 'Название'], ['price', 'Цена'], ['rating', 'Рейтинг'],
    ['stock', 'Остаток'], ['category', 'Категория']
  ]
};

function field(label, control) {
  return `<div class="field"><label>${label}</label>${control}</div>`;
}

function textInput(tab, name, value, placeholder = '') {
  return `<input type="text" data-filter="${name}" data-tab="${tab}" value="${escapeHtml(value)}" placeholder="${escapeHtml(placeholder)}">`;
}

function numberInput(tab, name, value, placeholder = '') {
  return `<input type="number" data-filter="${name}" data-tab="${tab}" value="${escapeHtml(value)}" placeholder="${escapeHtml(placeholder)}">`;
}

function selectInput(tab, name, value, options) {
  const items = options.map(([optionValue, label]) => {
    const selected = String(value) === String(optionValue) ? ' selected' : '';
    return `<option value="${escapeHtml(optionValue)}"${selected}>${escapeHtml(label)}</option>`;
  }).join('');
  return `<select data-filter="${name}" data-tab="${tab}">${items}</select>`;
}

function renderFilters(state) {
  const tab = state.tab;
  const filters = state.filters[tab] || {};
  let html = '';

  if (tab === 'overview') {
    return '<h2>Фильтры</h2><p class="muted">Выберите раздел, чтобы настроить фильтрацию, сортировку и пагинацию.</p>';
  }

  if (tab === 'users') {
    const countries = [['', 'Любая страна'], ...state.stats.topCountries.map((item) => [item.country, item.country])];
    html += field('Поиск по имени, email, городу', textInput(tab, 'search', filters.search, 'например: Анна'));
    html += field('Страна', selectInput(tab, 'country', filters.country, countries));
    html += `<div class="row2">${field('Возраст от', numberInput(tab, 'minAge', filters.minAge, '18'))}${field('Возраст до', numberInput(tab, 'maxAge', filters.maxAge, '70'))}</div>`;
    html += field('Активность', selectInput(tab, 'isActive', filters.isActive, [['', 'Любая'], ['true', 'Активные'], ['false', 'Неактивные']]));
    html += field('Тег', textInput(tab, 'tag', filters.tag, 'eco'));
  } else if (tab === 'posts') {
    html += field('Поиск по заголовку и тексту', textInput(tab, 'search', filters.search, 'graphql'));
    html += field('ID автора', textInput(tab, 'authorId', filters.authorId, 'u_000001'));
    html += field('Тег', textInput(tab, 'tag', filters.tag, 'api'));
    html += field('Реакций от', numberInput(tab, 'minReactions', filters.minReactions, '0'));
    html += `<div class="row2">${field('Дата от', `<input type="date" data-filter="from" data-tab="${tab}" value="${escapeHtml(filters.from)}">`)}${field('Дата до', `<input type="date" data-filter="to" data-tab="${tab}" value="${escapeHtml(filters.to)}">`)}</div>`;
  } else if (tab === 'products') {
    const categories = [['', 'Любая категория'], ...state.stats.topCategories.map((item) => [item.category, item.category])];
    html += field('Поиск по товару', textInput(tab, 'search', filters.search, 'компактный'));
    html += field('Категория', selectInput(tab, 'category', filters.category, categories));
    html += `<div class="row2">${field('Цена от', numberInput(tab, 'minPrice', filters.minPrice, '0'))}${field('Цена до', numberInput(tab, 'maxPrice', filters.maxPrice, '500'))}</div>`;
    html += field('Рейтинг от', numberInput(tab, 'minRating', filters.minRating, '0'));
    html += field('Наличие', selectInput(tab, 'inStock', filters.inStock, [['', 'Любое'], ['true', 'В наличии'], ['false', 'Нет в наличии']]));
    html += field('Тег', textInput(tab, 'tag', filters.tag, 'premium'));
  } else {
    html += field('Поиск по всем сущностям', textInput(tab, 'query', filters.query, 'graphql'));
    html += '<p class="muted">Ищет по пользователям, постам и товарам через единый GraphQL-запрос.</p>';
  }

  if (SORT_FIELDS[tab]) {
    html += field('Сортировка', selectInput('sort', 'field', state.sort.field, [['', 'Без сортировки'], ...SORT_FIELDS[tab]]));
    html += field('Направление', selectInput('sort', 'direction', state.sort.direction, [['ASC', 'Возрастание'], ['DESC', 'Убывание']]));
  }

  html += field('Записей на странице', selectInput('page', 'pageSize', state.pageSize, [['10', '10'], ['20', '20'], ['50', '50'], ['100', '100']]));

  html += `<div class="actions"><button type="button" data-action="apply">Применить</button><button type="button" data-action="reset">Сбросить</button></div>`;

  if (tab === 'posts') {
    html += `<div class="section"><h4>Создать пост</h4>
      ${field('Заголовок', textInput('newpost', 'title', '', 'Новый заголовок'))}
      ${field('Текст', textInput('newpost', 'body', '', 'Краткое описание'))}
      ${field('Теги (через запятую)', textInput('newpost', 'tags', '', 'graphql, api'))}
      <div class="actions"><button type="button" data-action="create-post">Опубликовать</button></div>
    </div>`;
  }

  return html;
}

function renderHealth(data) {
  if (!data) return '';
  const h = data.health;
  return `
    <span class="chip">Записей: <strong>${formatNumber(h.records)}</strong></span>
    <span class="chip">Uptime: <strong>${h.uptimeSeconds} c</strong></span>
    <span class="chip">Средний ответ: <strong>${h.avgQueryMs} мс</strong></span>
    <span class="chip">Запросов: <strong>${formatNumber(h.queryCount)}</strong></span>
    <span class="chip">Память: <strong>${h.memoryMB} МБ</strong></span>
  `;
}

function renderOverview(data) {
  const stats = data.stats;
  const cards = [
    ['Пользователи', stats.users], ['Посты', stats.posts], ['Товары', stats.products],
    ['Комментарии', stats.comments], ['Отзывы', stats.reviews], ['Всего записей', stats.totalRecords],
    ['Ср. реакции', stats.avgPostReactions], ['Ср. рейтинг', stats.avgProductRating]
  ].map(([label, value]) => `<div class="card"><div class="label">${label}</div><div class="value">${formatNumber(value)}</div></div>`).join('');

  const countries = stats.topCountries.map((item, index) =>
    `<tr><td>${index + 1}</td><td>${escapeHtml(item.country)}</td><td>${formatNumber(item.count)}</td></tr>`).join('');
  const categories = stats.topCategories.map((item, index) =>
    `<tr><td>${index + 1}</td><td>${escapeHtml(item.category)}</td><td>${formatNumber(item.count)}</td></tr>`).join('');
  const sources = data.sources.map((source) => `
    <tr>
      <td><span class="status-dot ${escapeHtml(source.status.toLowerCase())}"></span>${escapeHtml(source.name)}</td>
      <td>${escapeHtml(source.status)}</td>
      <td>${formatNumber(source.records)}</td>
      <td class="muted">${escapeHtml(source.url || '')}</td>
    </tr>`).join('');

  return `
    <h2>Обзор данных</h2>
    <div class="cards">${cards}</div>
    <div class="section"><h4>Источники (автоматический сбор)</h4>
      <table><thead><tr><th>Источник</th><th>Статус</th><th>Записей</th><th>URL</th></tr></thead><tbody>${sources}</tbody></table>
    </div>
    <div class="section"><h4>Топ стран</h4>
      <table><thead><tr><th>#</th><th>Страна</th><th>Пользователей</th></tr></thead><tbody>${countries}</tbody></table>
    </div>
    <div class="section"><h4>Топ категорий</h4>
      <table><thead><tr><th>#</th><th>Категория</th><th>Товаров</th></tr></thead><tbody>${categories}</tbody></table>
    </div>
  `;
}

function renderTable(tab, connection) {
  let head;
  let rows;

  if (tab === 'users') {
    head = '<tr><th>ID</th><th>Имя</th><th>Email</th><th>Возраст</th><th>Страна</th><th>Посты</th><th>Очки</th></tr>';
    rows = connection.items.map((item) => `
      <tr data-action="detail" data-type="user" data-id="${escapeHtml(item.id)}">
        <td class="muted">${escapeHtml(item.id)}</td><td><strong>${escapeHtml(item.name)}</strong><br>${tagsHtml(item.tags)}</td>
        <td>${escapeHtml(item.email)}</td><td>${item.age}</td>
        <td>${escapeHtml(item.location.country)} / ${escapeHtml(item.location.city)}</td>
        <td>${item.postCount}</td><td>${item.score}</td>
      </tr>`).join('');
  } else if (tab === 'posts') {
    head = '<tr><th>ID</th><th>Заголовок</th><th>Автор</th><th>Реакции</th><th>Комментарии</th><th>Дата</th></tr>';
    rows = connection.items.map((item) => `
      <tr data-action="detail" data-type="post" data-id="${escapeHtml(item.id)}">
        <td class="muted">${escapeHtml(item.id)}</td>
        <td><strong>${escapeHtml(item.title)}</strong><br>${tagsHtml(item.tags)}</td>
        <td>${escapeHtml(item.author?.name || '—')}</td><td>${item.reactions}</td>
        <td>${item.commentCount}</td><td>${formatDate(item.createdAt)}</td>
      </tr>`).join('');
  } else {
    head = '<tr><th>ID</th><th>Название</th><th>Категория</th><th>Цена</th><th>Рейтинг</th><th>Остаток</th></tr>';
    rows = connection.items.map((item) => `
      <tr data-action="detail" data-type="product" data-id="${escapeHtml(item.id)}">
        <td class="muted">${escapeHtml(item.id)}</td>
        <td><strong>${escapeHtml(item.title)}</strong><br>${tagsHtml(item.tags)}</td>
        <td>${escapeHtml(item.category)}</td><td>${item.price} ₽</td><td>${item.rating}</td>
        <td>${item.inStock ? 'Да' : 'Нет'}</td>
      </tr>`).join('');
  }

  return `<table><thead>${head}</thead><tbody>${rows}</tbody></table>`;
}

function renderSearch(items) {
  if (!items.length) return '<div class="loading">Ничего не найдено</div>';
  const rows = items.map((item) => `
    <tr data-action="detail" data-type="${escapeHtml(item.__typename.toLowerCase())}" data-id="${escapeHtml(item.id)}">
      <td>${escapeHtml(item.__typename)}</td><td class="muted">${escapeHtml(item.id)}</td>
      <td><strong>${escapeHtml(item.name || item.title)}</strong></td>
      <td>${escapeHtml(item.email || item.category || '')}</td>
    </tr>`).join('');
  return `<table><thead><tr><th>Тип</th><th>ID</th><th>Название</th><th>Дополнительно</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function renderPagination(pageInfo, tab) {
  return `
    <div class="pagination">
      <span>Страница ${pageInfo.page} из ${pageInfo.totalPages} · всего ${formatNumber(pageInfo.totalCount)}</span>
      <button type="button" data-action="prev" data-tab="${tab}" ${pageInfo.hasPreviousPage ? '' : 'disabled'}>← Назад</button>
      <button type="button" data-action="next" data-tab="${tab}" ${pageInfo.hasNextPage ? '' : 'disabled'}>Вперёд →</button>
    </div>`;
}

function renderDetail(type, data) {
  if (!data) return '<div class="loading">Запись не найдена</div>';

  let body = '';

  if (type === 'user') {
    body = `
      <div class="section"><h4>Профиль</h4>
        <div class="nested">
          <strong>${escapeHtml(data.name)}</strong> · ${data.age} лет · ${escapeHtml(data.gender)}<br>
          ${escapeHtml(data.email)} · ${escapeHtml(data.phone)}<br>
          <span class="meta">${escapeHtml(data.location.country)}, ${escapeHtml(data.location.city)} ·
          ${escapeHtml(data.company?.name || '')} / ${escapeHtml(data.company?.industry || '')} ·
          очки: ${data.score} · постов: ${data.postCount}</span>
        </div>
      </div>
      <div class="section"><h4>Посты пользователя (вложенный уровень)</h4>
        ${data.posts.items.map((post) => `
          <div class="nested">
            <strong>${escapeHtml(post.title)}</strong> · реакций: ${post.reactions}<br>
            <span class="meta">Комментарии:</span>
            ${post.comments.items.map((comment) => `<div>${escapeHtml(comment.author.name)}: ${escapeHtml(comment.body)}</div>`).join('') || '<div class="meta">нет</div>'}
            <span class="meta">Похожие: ${post.relatedPosts.map((related) => escapeHtml(related.title)).join(', ') || '—'}</span>
          </div>`).join('') || '<div class="muted">Постов нет</div>'}
      </div>
      <div class="section"><h4>Избранные товары</h4>
        ${data.favorites.items.map((product) => `<div class="nested">${escapeHtml(product.title)} · ${product.price} ₽ · рейтинг ${product.rating}</div>`).join('') || '<div class="muted">Пусто</div>'}
      </div>`;
  } else if (type === 'post') {
    body = `
      <div class="section"><h4>Пост</h4>
        <div class="nested">
          <strong>${escapeHtml(data.title)}</strong><br>${escapeHtml(data.body)}<br>
          <span class="meta">${escapeHtml(data.author.name)} · ${escapeHtml(data.author.company?.name || '')} ·
          ${escapeHtml(data.author.location.country)} · реакций: ${data.reactions} · ${formatDate(data.createdAt)}</span>
        </div>
      </div>
      <div class="section"><h4>Комментарии (${data.comments.pageInfo.totalCount})</h4>
        ${data.comments.items.map((comment) => `<div class="nested">${escapeHtml(comment.author.name)}: ${escapeHtml(comment.body)} <span class="meta">♥ ${comment.likes}</span></div>`).join('') || '<div class="muted">Нет комментариев</div>'}
      </div>
      <div class="section"><h4>Похожие посты</h4>
        ${data.relatedPosts.map((post) => `<div class="nested">${escapeHtml(post.title)}</div>`).join('') || '<div class="muted">Нет</div>'}
      </div>`;
  } else {
    body = `
      <div class="section"><h4>Товар</h4>
        <div class="nested">
          <strong>${escapeHtml(data.title)}</strong><br>${escapeHtml(data.description)}<br>
          <span class="meta">${escapeHtml(data.category)} · ${data.price} ₽ · рейтинг ${data.rating} · остаток: ${data.stock} · ${tagsHtml(data.tags)}</span>
        </div>
      </div>
      <div class="section"><h4>Отзывы (${data.reviews.pageInfo.totalCount})</h4>
        ${data.reviews.items.map((review) => `<div class="nested">${review.rating}★ ${escapeHtml(review.author.name)}: ${escapeHtml(review.body)}</div>`).join('') || '<div class="muted">Нет отзывов</div>'}
      </div>`;
  }

  return `<div class="detail-head"><h2>${escapeHtml(data.name || data.title || 'Запись')}</h2><button class="close" data-action="close-detail">Закрыть</button></div>${body}`;
}

const Views = {
  escapeHtml, formatNumber, renderFilters, renderHealth, renderOverview,
  renderTable, renderSearch, renderPagination, renderDetail
};
