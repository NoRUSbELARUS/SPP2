import { api, auth } from './api.js';
import { currentPath, navigate, onRouteChange, resolve, route } from './router.js';
import {
  clearFieldErrors,
  fillBanner,
  formatDate,
  formatPrice,
  hideBanner,
  showFieldErrors,
  showToast,
  view,
} from './ui.js';

const app = document.getElementById('app');

function show(node) {
  app.replaceChildren(node);
}

function renderLoading(text) {
  const node = view('loading');
  node.querySelector('[data-text]').textContent = text;
  show(node);
}

function renderError(message) {
  const node = view('error');
  node.querySelector('[data-error-message]').textContent = message;
  show(node);
}

function renderNotFound() {
  show(view('not-found'));
}

function updateHeader() {
  const chip = document.querySelector('[data-user]');
  const logout = document.querySelector('[data-action="logout"]');
  const admin = document.querySelector('[data-action="admin"]');
  if (!chip || !logout) return;
  chip.hidden = !auth.user;
  logout.hidden = !auth.user;
  if (admin) admin.hidden = !auth.isAdmin();
  chip.textContent = auth.user
    ? `${auth.user.name || auth.user.email} · ${auth.user.role}`
    : '';
}

function renderAuth(template) {
  const page = view(template);
  if (template === 'reset') {
    const saved = sessionStorage.getItem('sppRecoveryToken');
    if (saved) page.querySelector('[name="token"]').value = saved;
  }
  show(page);
}

async function handleAuthSubmit(form, kind) {
  hideBanner(form.querySelector('[data-auth-error]'));
  clearFieldErrors(form);

  const button = form.querySelector('[data-submit]');
  const label = button.textContent;
  button.disabled = true;
  button.textContent = 'Отправляем…';

  try {
    if (kind === 'login') {
      const { token, user } = await api.login(
        form.elements.namedItem('email').value,
        form.elements.namedItem('password').value,
      );
      auth.save(token, user);
      updateHeader();
      showToast(`Вход выполнен: ${user.role}`, 'success');
      navigate('/products');
    } else if (kind === 'forgot') {
      const result = await api.forgot(form.elements.namedItem('email').value);
      if (result.recoveryToken) {
        sessionStorage.setItem('sppRecoveryToken', result.recoveryToken);
        navigate('/reset');
      }
      showToast(result.message, 'success');
    } else if (kind === 'reset') {
      const result = await api.reset(
        form.elements.namedItem('token').value,
        form.elements.namedItem('password').value,
      );
      sessionStorage.removeItem('sppRecoveryToken');
      showToast(result.message, 'success');
      navigate('/login');
    }
  } catch (error) {
    fillBanner(form.querySelector('[data-auth-error]'), error.message, error.details || []);
    showFieldErrors(form, error.details || []);
    showToast(error.message, 'error');
  } finally {
    button.disabled = false;
    button.textContent = label;
  }
}

function renderRow(item) {
  const row = view('row');

  const image = row.querySelector('[data-thumb-image]');
  const emptyThumb = row.querySelector('[data-thumb-empty]');
  if (item.imageUrl) {
    image.src = item.imageUrl;
    image.alt = item.name;
    image.hidden = false;
    emptyThumb.hidden = true;
  }

  row.querySelector('[data-name]').textContent = item.name;

  const description = row.querySelector('[data-description]');
  if (item.description) {
    description.textContent = item.description;
    description.hidden = false;
  }

  row.querySelector('[data-category]').textContent = item.category;
  row.querySelector('[data-price]').textContent = formatPrice(item.price);
  row.querySelector('[data-date]').textContent = formatDate(item.createdAt);
  const edit = row.querySelector('[data-edit]');
  const remove = row.querySelector('[data-action="delete"]');
  edit.href = `#/products/${item.id}/edit`;
  remove.dataset.id = String(item.id);
  if (!auth.canWrite()) {
    edit.hidden = true;
    remove.hidden = true;
  }

  return row;
}

function renderList(items) {
  const page = view('list');
  const tbody = page.querySelector('[data-rows]');

  items.forEach((item) => tbody.append(renderRow(item)));

  if (!items.length) {
    page.querySelector('[data-card]').replaceWith(view('empty'));
  }
  page.querySelector('[data-count]').textContent = String(items.length);
  if (!auth.canWrite()) page.querySelector('[data-create]')?.remove();

  show(page);
}

function renderForm(product) {
  const page = view('form');
  const form = page.querySelector('#product-form');
  const isEdit = Boolean(product);

  form.dataset.id = isEdit ? String(product.id) : '';
  page.querySelector('[data-title]').textContent = isEdit
    ? 'Редактировать товар'
    : 'Новый товар';
  form.querySelector('[name="name"]').value = product?.name ?? '';
  form.querySelector('[name="description"]').value = product?.description ?? '';
  form.querySelector('[name="price"]').value = product?.price ?? '';
  form.querySelector('[name="category"]').value = product?.category ?? 'электроника';
  form.querySelector('[data-submit]').textContent = isEdit
    ? 'Сохранить изменения'
    : 'Создать товар';

  if (isEdit && product.imageUrl) {
    const currentImage = form.querySelector('[data-current-image]');
    currentImage.hidden = false;
    const image = currentImage.querySelector('img');
    image.src = product.imageUrl;
    image.alt = product.name;
  }

  show(page);
}

async function loadList() {
  renderLoading('Загружаем товары…');
  try {
    renderList(await api.list());
  } catch (error) {
    if (error.status === 401) return navigate('/login');
    renderError(error.message);
  }
}

async function loadForm(id) {
  if (!id) {
    renderForm(null);
    return;
  }

  renderLoading('Загружаем товар…');
  try {
    renderForm(await api.get(id));
  } catch (error) {
    if (error.status === 401) return navigate('/login');
    renderError(error.message);
  }
}

function adminRow(cells) {
  const row = document.createElement('tr');
  cells.forEach((value) => {
    const cell = document.createElement('td');
    cell.textContent = value ?? '—';
    row.append(cell);
  });
  return row;
}

function renderAdmin(users, sessions) {
  const page = view('admin');

  const userRows = page.querySelector('[data-admin-users]');
  users.forEach((user) =>
    userRows.append(
      adminRow([user.id, user.email, user.name, user.role]),
    ),
  );

  const sessionRows = page.querySelector('[data-admin-sessions]');
  sessions.forEach((session) =>
    sessionRows.append(
      adminRow([
        session.email,
        session.role,
        session.jti,
        new Date(session.exp * 1000).toLocaleString('ru-RU'),
      ]),
    ),
  );

  show(page);
}

async function loadAdmin() {
  if (!auth.isAdmin()) {
    showToast('Раздел доступен только администратору', 'error');
    navigate('/products');
    return;
  }

  renderLoading('Загружаем пользователей…');
  try {
    const [users, sessions] = await Promise.all([
      api.listUsers(),
      api.listSessions(),
    ]);
    renderAdmin(users, sessions);
  } catch (error) {
    if (error.status === 401) return navigate('/login');
    if (error.status === 403) {
      showToast('Недостаточно прав', 'error');
      return navigate('/products');
    }
    renderError(error.message);
  }
}

const publicPaths = ['/login', '/forgot', '/reset'];

function render() {
  const path = currentPath();
  updateHeader();
  const match = resolve(path);
  if (!match) {
    renderNotFound();
    return;
  }
  if (!publicPaths.includes(path) && !auth.token) {
    navigate('/login');
    return;
  }
  match.handler(match.params);
}

route('/login', () => renderAuth('login'));
route('/forgot', () => renderAuth('forgot'));
route('/reset', () => renderAuth('reset'));
route('/products', loadList);
route('/admin', loadAdmin);
route('/products/new', () =>
  auth.canWrite() ? loadForm(null) : renderError('Недостаточно прав для создания товара'),
);
route('/products/:id/edit', (params) => loadForm(params.id));

async function handleSubmit(form) {
  const banner = form.querySelector('#form-error');
  hideBanner(banner);
  clearFieldErrors(form);

  const button = form.querySelector('[data-submit]');
  const originalLabel = button.textContent;
  button.disabled = true;
  button.textContent = 'Сохраняем…';

  const payload = {
    name: form.elements.namedItem('name').value,
    description: form.elements.namedItem('description').value,
    price: form.elements.namedItem('price').value,
    category: form.elements.namedItem('category').value,
    image: form.elements.namedItem('image').files[0] || null,
  };

  const id = form.dataset.id;
  try {
    if (id) {
      await api.update(id, payload);
      showToast('Товар успешно обновлён', 'success');
    } else {
      await api.create(payload);
      showToast('Товар успешно добавлен', 'success');
    }
    navigate('/products');
  } catch (error) {
    fillBanner(banner, error.message, error.details);
    showFieldErrors(form, error.details);
    showToast(error.message, 'error');
  } finally {
    button.disabled = false;
    button.textContent = originalLabel;
  }
}

async function handleDelete(button) {
  const row = button.closest('tr');
  button.disabled = true;

  try {
    await api.remove(button.dataset.id);

    // Удаляем только эту строку — без loader и полной перерисовки списка.
    row?.remove();

    const count = app.querySelector('[data-count]');
    if (count) {
      count.textContent = String(Math.max(0, Number(count.textContent) - 1));
    }

    const tbody = app.querySelector('[data-rows]');
    if (tbody && !tbody.children.length) {
      app.querySelector('[data-card]')?.replaceWith(view('empty'));
    }

    showToast('Товар удалён', 'success');
  } catch (error) {
    showToast(error.message, 'error');
    button.disabled = false;
  }
}

app.addEventListener('submit', (event) => {
  const form = event.target;
  if (form.id === 'product-form') {
    event.preventDefault();
    handleSubmit(form);
  } else if (['login-form', 'forgot-form', 'reset-form'].includes(form.id)) {
    event.preventDefault();
    handleAuthSubmit(form, form.id.replace('-form', ''));
  }
});

app.addEventListener('click', (event) => {
  const button = event.target.closest('[data-action]');
  if (!button) return;

  if (button.dataset.action === 'delete') {
    handleDelete(button);
  } else if (button.dataset.action === 'retry') {
    render();
  } else if (button.dataset.action === 'admin-refresh') {
    loadAdmin();
  }
});

document.querySelector('[data-action="admin"]')?.addEventListener('click', () => {
  navigate('/admin');
});

document.querySelector('[data-action="logout"]')?.addEventListener('click', async () => {
  try {
    await api.logout();
  } catch {
    // Локальный ключ всё равно удаляем.
  }
  auth.clear();
  updateHeader();
  navigate('/login');
});

onRouteChange(render);
updateHeader();
render();
