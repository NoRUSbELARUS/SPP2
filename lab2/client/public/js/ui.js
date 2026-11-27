/** Клонирует разметку из <template> в index.html. */
export function view(name) {
  const template = document.getElementById(`tpl-${name}`);
  return template.content.firstElementChild.cloneNode(true);
}

export function formatPrice(value) {
  return new Intl.NumberFormat('ru-RU', {
    style: 'currency',
    currency: 'RUB',
    maximumFractionDigits: 2,
  }).format(Number(value));
}

export function formatDate(value) {
  return new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date(value));
}

export function fillBanner(container, message, details = []) {
  container.hidden = false;
  container.querySelector('[data-error-message]').textContent = message;

  const list = container.querySelector('[data-error-details]');
  list.replaceChildren();
  details.forEach(({ field, message: detailMessage }) => {
    const item = view('detail-item');
    item.textContent = `${field}: ${detailMessage}`;
    list.append(item);
  });
  list.hidden = details.length === 0;
}

export function hideBanner(container) {
  container.hidden = true;
}

export function showToast(message, type = 'error') {
  const toast = view('toast');
  toast.classList.add(`toast--${type}`);
  toast.querySelector('[data-toast-text]').textContent = message;

  const close = toast.querySelector('.toast__close');
  close.addEventListener('click', () => toast.remove());

  document.getElementById('toasts').append(toast);
  setTimeout(() => toast.remove(), 7000);
}

export function clearFieldErrors(form) {
  form.querySelectorAll('.is-invalid').forEach((element) => {
    element.classList.remove('is-invalid');
  });
  form.querySelectorAll('.field-error').forEach((element) => {
    element.textContent = '';
  });
}

export function showFieldErrors(form, details = []) {
  details.forEach(({ field, message }) => {
    const input = form.elements.namedItem(field);
    if (!input) return;
    input.classList.add('is-invalid');
    const wrapper = input.closest('.field');
    const error = wrapper && wrapper.querySelector('.field-error');
    if (error) error.textContent = message;
  });
}
