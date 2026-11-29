import { getCover } from '../lib/db.js';

const cache = new Map();
const MAX = 180;

export async function coverFor(id) {
  if (cache.has(id)) {
    const v = cache.get(id);
    cache.delete(id);
    cache.set(id, v);
    return v;
  }
  const d = await getCover(id);
  cache.set(id, d);
  if (cache.size > MAX) cache.delete(cache.keys().next().value);
  return d;
}
export const dropCover = (id) => cache.delete(id);
export const clearCovers = () => cache.clear();

let io;
async function fill(img) {
  const d = await coverFor(Number(img.dataset.cover));
  if (d && img.isConnected) {
    img.src = d;
    img.addEventListener('load', () => img.classList.add('loaded'), { once: true });
  }
}

// Carga perezosa: solo se leen de SQLite las portadas que aparecen en pantalla.
export function hydrateCovers(root = document) {
  io ??= new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        io.unobserve(e.target);
        fill(e.target);
      }
    },
    { rootMargin: '600px 0px' }
  );
  root.querySelectorAll('img[data-cover]:not([src])').forEach((img) => io.observe(img));
}
export const resetCoverObserver = () => io?.disconnect();
