const API_BASE = '/api';
const TOKEN_KEY = 'sppToken';
const USER_KEY = 'sppUser';

export const auth = {
  get token() {
    return localStorage.getItem(TOKEN_KEY);
  },
  get user() {
    try {
      return JSON.parse(localStorage.getItem(USER_KEY) || 'null');
    } catch {
      return null;
    }
  },
  save(token, user) {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  },
  clear() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  },
  canWrite() {
    return ['editor', 'admin'].includes(this.user?.role);
  },
  isAdmin() {
    return this.user?.role === 'admin';
  },
};

async function request(path, options = {}) {
  const { method = 'GET', body } = options;
  const init = { method, headers: {} };

  if (auth.token) init.headers.Authorization = `Bearer ${auth.token}`;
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
    if (response.status === 401 && path !== '/auth/login') auth.clear();
    const error = new Error(
      (data && data.error && data.error.message) || `Ошибка сервера (${response.status})`,
    );
    error.status = response.status;
    error.code = data?.error?.code;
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
  login: (email, password) =>
    request('/auth/login', { method: 'POST', body: { email, password } }),
  logout: () => request('/auth/logout', { method: 'POST' }),
  forgot: (email) => request('/auth/forgot', { method: 'POST', body: { email } }),
  reset: (token, password) =>
    request('/auth/reset', { method: 'POST', body: { token, password } }),
  listUsers: () => request('/admin/users'),
  listSessions: () => request('/admin/sessions'),
  list: () => request('/products'),
  get: (id) => request(`/products/${encodeURIComponent(id)}`),
  create: (data) => request('/products', { method: 'POST', body: toPayload(data) }),
  update: (id, data) =>
    request(`/products/${encodeURIComponent(id)}`, { method: 'PUT', body: toPayload(data) }),
  remove: (id) => request(`/products/${encodeURIComponent(id)}`, { method: 'DELETE' }),
};
