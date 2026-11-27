const API_BASE = '/api';

async function request(path, options = {}) {
  const { method = 'GET', body } = options;
  const init = { method, headers: {} };

  if (body instanceof FormData) {
    init.body = body;
  } else if (body !== undefined) {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }

  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, init);
  } catch {
    throw new Error('Не удалось связаться с сервером. Проверьте, запущен ли API.');
  }

  const text = await response.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }

  if (!response.ok) {
    const error = new Error(
      (data && data.error && data.error.message) || `Ошибка сервера (${response.status})`,
    );
    error.status = response.status;
    error.details = (data && data.error && data.error.details) || [];
    throw error;
  }

  return data;
}

function toPayload({ name, description, price, category, image }) {
  if (!image) {
    return { name, description, price: Number(price), category };
  }

  const formData = new FormData();
  formData.append('name', name);
  formData.append('description', description || '');
  formData.append('price', String(price));
  formData.append('category', category);
  formData.append('image', image);
  return formData;
}

export const api = {
  list: () => request('/products'),
  get: (id) => request(`/products/${encodeURIComponent(id)}`),
  create: (data) => request('/products', { method: 'POST', body: toPayload(data) }),
  update: (id, data) =>
    request(`/products/${encodeURIComponent(id)}`, { method: 'PUT', body: toPayload(data) }),
  remove: (id) =>
    request(`/products/${encodeURIComponent(id)}`, { method: 'DELETE' }),
};
