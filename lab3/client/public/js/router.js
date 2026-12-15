const routes = [];

export function route(pattern, handler) {
  const keys = [];
  const source = pattern.replace(/:([A-Za-z0-9_]+)/g, (_, key) => {
    keys.push(key);
    return '([^/]+)';
  });
  routes.push({ regex: new RegExp(`^${source}$`), keys, handler });
}

export function currentPath() {
  const hash = window.location.hash.replace(/^#/, '') || 'products';
  return hash.startsWith('/') ? hash : `/${hash}`;
}

export function navigate(path) {
  window.location.hash = `#${path}`;
}

export function onRouteChange(handler) {
  window.addEventListener('hashchange', handler);
}

export function resolve(path) {
  for (const entry of routes) {
    const match = path.match(entry.regex);
    if (!match) continue;

    const params = {};
    entry.keys.forEach((key, index) => {
      params[key] = decodeURIComponent(match[index + 1]);
    });
    return { handler: entry.handler, params };
  }
  return null;
}
