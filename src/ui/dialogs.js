import { esc } from '../lib/util.js';
import { pushLayer, closeLayer, html } from './layers.js';

export function toast(msg, kind = 'info') {
  const t = html(`<div class="toast ${kind}">${esc(msg)}</div>`);
  document.getElementById('toasts').appendChild(t);
  requestAnimationFrame(() => t.classList.add('show'));
  setTimeout(() => {
    t.classList.remove('show');
    setTimeout(() => t.remove(), 300);
  }, kind === 'error' ? 4800 : 2600);
}

export function confirmDialog({ title, message = '', confirmText = 'Aceptar', cancelText = 'Cancelar', danger = false }) {
  return new Promise((resolve) => {
    const el = html(`<div class="scrim center"><div class="dialog" role="dialog">
      <h3>${esc(title)}</h3>${message ? `<p>${message}</p>` : ''}
      <div class="dialog-actions"><button class="btn ghost" data-x="no">${esc(cancelText)}</button>
      <button class="btn ${danger ? 'danger' : 'primary'}" data-x="yes">${esc(confirmText)}</button></div></div></div>`);
    let answered = false;
    const layer = pushLayer(el, { onClose: () => !answered && resolve(false) });
    el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-x]');
      if (b || e.target === el) {
        answered = true;
        resolve(b?.dataset.x === 'yes');
        closeLayer(layer);
      }
    });
  });
}

// Hoja inferior genérica. Devuelve { el, layer, close }.
export function bottomSheet({ title, body = '', onClose, tall = false }) {
  const el = html(`<div class="scrim bottom"><div class="sheet ${tall ? 'tall' : ''}" role="dialog">
    <div class="sheet-grab"></div><div class="sheet-head"><h3>${esc(title)}</h3></div>
    <div class="sheet-body">${body}</div></div></div>`);
  const layer = pushLayer(el, { onClose });
  el.addEventListener('click', (e) => {
    if (e.target === el) closeLayer(layer);
  });
  return { el, body: el.querySelector('.sheet-body'), layer, close: (r) => closeLayer(layer, r) };
}
