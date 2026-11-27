import { api } from './api.js';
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
  row.querySelector('[data-edit]').href = `#/products/${item.id}/edit`;
  row.querySelector('[data-action="delete"]').dataset.id = String(item.id);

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
    renderError(error.message);
  }
}

function render() {
  const match = resolve(currentPath());
  if (!match) {
    renderNotFound();
    return;
  }
  match.handler(match.params);
}

route('/products', loadList);
route('/products/new', () => loadForm(null));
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
  if (form.id !== 'product-form') return;
  event.preventDefault();
  handleSubmit(form);
});

app.addEventListener('click', (event) => {
  const button = event.target.closest('[data-action]');
  if (!button) return;

  if (button.dataset.action === 'delete') {
    handleDelete(button);
  } else if (button.dataset.action === 'retry') {
    render();
  }
});

onRouteChange(render);
render();
