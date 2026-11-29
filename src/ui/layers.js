// Pila de capas (páginas y diálogos) con soporte para el botón "atrás" de Android.
const stack = [];
const root = () => document.getElementById('layers');

export function pushLayer(el, { onClose } = {}) {
  root().appendChild(el);
  const layer = { el, onClose, closed: false };
  stack.push(layer);
  requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('open')));
  return layer;
}

export function closeLayer(layer, result) {
  if (!layer || layer.closed) return;
  layer.closed = true;
  const i = stack.indexOf(layer);
  if (i >= 0) stack.splice(i, 1);
  layer.el.classList.remove('open');
  const done = () => layer.el.remove();
  layer.el.addEventListener('transitionend', done, { once: true });
  setTimeout(done, 350);
  layer.onClose?.(result);
}

export function closeTop() {
  const l = stack[stack.length - 1];
  if (!l) return false;
  if (l.beforeClose && l.beforeClose() === false) return true;
  closeLayer(l);
  return true;
}

export const layerCount = () => stack.length;

export function html(strings, ...vals) {
  const t = document.createElement('template');
  t.innerHTML = typeof strings === 'string' ? strings : String.raw(strings, ...vals);
  return t.content.firstElementChild;
}
