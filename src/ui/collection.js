import { esc, hash, textColorFor, yearOf } from '../lib/util.js';
import { icon } from './icons.js';
import { hydrateCovers, resetCoverObserver } from './covers.js';

const SPINE_W = 27;

function art(g, p) {
  const c = p?.color || '#546e7a';
  const fg = textColorFor(c);
  const ph = `<div class="ph ${g.has_cover ? 'quiet' : ''}" style="--c:${c};--fg:${fg}"><span class="ph-plat">${esc(p?.short || '?')}</span>${
    g.has_cover ? '' : `<span class="ph-title">${esc(g.title)}</span>`
  }</div>`;
  const img = g.has_cover ? `<img data-cover="${g.id}" alt="${esc(g.title)}" draggable="false" decoding="async">` : '';
  return `${ph}${img}`;
}

const badges = (g, p) =>
  `<span class="badge plat" style="--c:${p?.color || '#546e7a'};--fg:${textColorFor(p?.color)}">${esc(p?.short || '')}</span>` +
  (g.medium === 'digital' ? `<span class="badge cloud" title="Digital">${icon('cloud', 12)}</span>` : '');

function coverBtn(g, p, cls = 'gcover') {
  return `<button class="${cls}" data-id="${g.id}" aria-label="${esc(g.title)}"><div class="art">${art(g, p)}${badges(g, p)}</div></button>`;
}

function spine(g, p) {
  const c = p?.color || '#546e7a';
  const h = 150 + (hash(String(g.id) + g.title) % 9) * 3;
  return `<button class="spine" data-id="${g.id}" style="--c:${c};--fg:${textColorFor(c)};--h:${h}px" aria-label="${esc(g.title)}">
    <span class="band">${esc(p?.short || '')}</span><span class="t">${esc(g.title)}</span></button>`;
}

function tile(g, p) {
  return `<button class="tile" data-id="${g.id}"><div class="art">${art(g, p)}${badges(g, p)}</div>
    <div class="cap"><b>${esc(g.title)}</b><i>${esc(yearOf(g.release_date) || p?.name || '')}</i></div></button>`;
}

const chunk = (arr, n) => {
  const out = [];
  for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n));
  return out;
};

function plaque(p, n) {
  const c = p?.color || '#546e7a';
  return `<div class="plaque" style="--c:${c};--fg:${textColorFor(c)}"><b>${esc(p?.name || 'Sin plataforma')}</b><span>${n}</span></div>`;
}

function groupByPlatform(games, platMap) {
  const groups = [];
  const idx = new Map();
  for (const g of games) {
    if (!idx.has(g.platform_id)) {
      const grp = { p: platMap.get(g.platform_id), items: [] };
      idx.set(g.platform_id, grp);
      groups.push(grp);
    }
    idx.get(g.platform_id).items.push(g);
  }
  return groups;
}

function shelfRows(items, platMap, mode, width) {
  const pad = 14;
  const usable = Math.max(240, width - pad * 2);
  if (mode === 'spines') {
    const n = Math.max(6, Math.floor(usable / (SPINE_W + 2)));
    return chunk(items, n)
      .map(
        (row) => `<div class="shelf"><div class="shelf-items spines">${row.map((g) => spine(g, platMap.get(g.platform_id))).join('')}</div><div class="plank"></div></div>`
      )
      .join('');
  }
  const n = Math.max(3, Math.floor(usable / 112));
  return chunk(items, n)
    .map(
      (row) =>
        `<div class="shelf"><div class="shelf-items covers" style="--n:${n}">${row.map((g) => coverBtn(g, platMap.get(g.platform_id))).join('')}</div><div class="plank"></div></div>`
    )
    .join('');
}

function digitalVault(items, platMap, grouped, width) {
  const usable = Math.max(240, width - 28);
  const n = Math.max(3, Math.floor(usable / 112));
  const body = grouped
    ? groupByPlatform(items, platMap)
        .map((grp) => `${plaque(grp.p, grp.items.length)}<div class="vault-grid" style="--n:${n}">${grp.items.map((g) => coverBtn(g, grp.p)).join('')}</div>`)
        .join('')
    : `<div class="vault-grid" style="--n:${n}">${items.map((g) => coverBtn(g, platMap.get(g.platform_id))).join('')}</div>`;
  return `<section class="vault"><h2 class="sect"><span>${icon('cloud', 16)} Biblioteca digital</span><em>${items.length}</em></h2>${body}</section>`;
}

/**
 * Pinta la colección.
 * view: 'spines' | 'shelf' | 'grid'
 */
export function renderCollection(container, { games, platMap, view, sort, hasAny }) {
  resetCoverObserver();
  const width = container.clientWidth || window.innerWidth;
  if (!games.length) {
    container.innerHTML = hasAny
      ? `<div class="empty"><div class="empty-ic">${icon('search', 34)}</div><h2>Sin resultados</h2><p>Prueba con otro filtro o término de búsqueda.</p></div>`
      : `<div class="empty"><div class="empty-shelf"><i></i><i></i><i></i></div><h2>Tu estante está vacío</h2><p>Agrega tu primer juego con el botón <b>+</b>. Puedes buscar la portada y los datos en TheGamesDB o escribirlos tú.</p></div>`;
    return;
  }

  if (view === 'grid') {
    const n = Math.max(3, Math.floor((width - 28) / 112));
    const grouped = sort === 'platform';
    container.innerHTML = grouped
      ? groupByPlatform(games, platMap)
          .map((grp) => `${plaque(grp.p, grp.items.length)}<div class="tiles" style="--n:${n}">${grp.items.map((g) => tile(g, grp.p)).join('')}</div>`)
          .join('')
      : `<div class="tiles" style="--n:${n}">${games.map((g) => tile(g, platMap.get(g.platform_id))).join('')}</div>`;
  } else {
    const physical = games.filter((g) => g.medium !== 'digital');
    const digital = games.filter((g) => g.medium === 'digital');
    const grouped = sort === 'platform';
    let out = '';
    if (physical.length) {
      out += `<section class="wall"><h2 class="sect"><span>${icon('disc', 16)} Colección física</span><em>${physical.length}</em></h2>`;
      out += grouped
        ? groupByPlatform(physical, platMap)
            .map((grp) => plaque(grp.p, grp.items.length) + shelfRows(grp.items, platMap, view, width))
            .join('')
        : shelfRows(physical, platMap, view, width);
      out += '</section>';
    }
    if (digital.length) out += digitalVault(digital, platMap, grouped, width);
    container.innerHTML = out;
  }
  hydrateCovers(container);
}
