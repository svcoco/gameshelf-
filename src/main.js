import './styles.css';
import '@fontsource-variable/bricolage-grotesque';
import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { initDb, getPlatforms, listGames } from './lib/db.js';
import { SORTS } from './lib/platforms.js';
import { debounce, esc, norm, yearOf } from './lib/util.js';
import { icon } from './ui/icons.js';
import { closeTop } from './ui/layers.js';
import { renderCollection } from './ui/collection.js';
import { openDetail } from './ui/detail.js';
import { openGameForm } from './ui/form.js';
import { openSettings } from './ui/settings.js';
import { clearCovers } from './ui/covers.js';
import { toast } from './ui/dialogs.js';

const LS_KEY = 'gameshelf-ui-v1';
const ui = { view: 'shelf', medium: 'all', platform: null, sort: 'platform', q: '' };
try {
  Object.assign(ui, JSON.parse(localStorage.getItem(LS_KEY) || '{}'), { q: '' });
} catch {
  /* valores por defecto */
}
const saveUi = () => {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify({ view: ui.view, medium: ui.medium, platform: ui.platform, sort: ui.sort }));
  } catch {
    /* ignorar */
  }
};

const data = { platforms: [], platMap: new Map(), games: [] };
const collator = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });

const $ = (sel, root = document) => root.querySelector(sel);
let shell;

function buildShell() {
  document.getElementById('app').innerHTML = `
  <div class="statusguard"></div>
  <div class="shell">
    <header class="top">
      <div class="brand"><h1><span class="logo">${icon('shelf', 22)}</span>Game-shelf</h1><p data-sub></p></div>
      <button class="iconbtn" data-act="settings" aria-label="Ajustes">${icon('gear', 22)}</button>
    </header>
    <div class="searchrow">
      <label class="search">${icon('search', 18)}<input type="search" data-q placeholder="Buscar juego…" enterkeyhint="search" autocomplete="off"></label>
      <div class="seg views" data-views>
        <button data-v="spines" aria-label="Estante con lomos" title="Estante (lomos)">${icon('spines', 18)}</button>
        <button data-v="shelf" aria-label="Estante con portadas" title="Estante (portadas)">${icon('shelf', 18)}</button>
        <button data-v="grid" aria-label="Mosaico" title="Mosaico">${icon('grid', 18)}</button>
      </div>
    </div>
    <div class="sticky">
      <div class="bar">
        <div class="seg medium" data-medium>
          <button data-v="all">Todos</button><button data-v="physical">Físicos</button><button data-v="digital">Digitales</button>
        </div>
        <label class="sortsel" title="Ordenar">${icon('sort', 16)}<select data-sort>${SORTS.map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></label>
      </div>
      <div class="chips" data-chips></div>
    </div>
    <main data-list></main>
    <button class="fab" data-act="add" aria-label="Agregar juego">${icon('plus', 28)}</button>
  </div>`;
  shell = document.getElementById('app');
}

/* ---------------- Datos y filtros ---------------- */
async function reload() {
  data.platforms = await getPlatforms();
  data.platMap = new Map(data.platforms.map((p) => [p.id, p]));
  data.games = await listGames();
  clearCovers();
  refresh();
}

function baseFiltered() {
  let arr = data.games;
  if (ui.medium !== 'all') arr = arr.filter((g) => g.medium === ui.medium);
  if (ui.q) {
    const q = norm(ui.q);
    arr = arr.filter((g) => norm(`${g.title} ${g.developer} ${g.publisher} ${g.genre}`).includes(q));
  }
  return arr;
}

function sorted(arr) {
  const pSort = (g) => data.platMap.get(g.platform_id)?.sort ?? 9999;
  const out = [...arr];
  switch (ui.sort) {
    case 'title':
      out.sort((a, b) => collator.compare(a.title, b.title));
      break;
    case 'year':
      out.sort((a, b) => (yearOf(a.release_date) || '9999').localeCompare(yearOf(b.release_date) || '9999') || collator.compare(a.title, b.title));
      break;
    case 'added':
      out.sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id);
      break;
    default:
      out.sort((a, b) => pSort(a) - pSort(b) || collator.compare(a.title, b.title));
  }
  return out;
}

/* ---------------- Render ---------------- */
function paintChips(base) {
  const counts = new Map();
  for (const g of base) counts.set(g.platform_id, (counts.get(g.platform_id) || 0) + 1);
  if (ui.platform && !counts.has(ui.platform)) {
    ui.platform = null;
    saveUi();
  }
  const chips = [`<button class="chip ${ui.platform ? '' : 'on'}" data-p="">Todas <em>${base.length}</em></button>`];
  for (const p of data.platforms) {
    const n = counts.get(p.id);
    if (!n) continue;
    chips.push(
      `<button class="chip ${ui.platform === p.id ? 'on' : ''}" data-p="${p.id}"><i style="background:${esc(p.color)}"></i>${esc(p.name)} <em>${n}</em></button>`
    );
  }
  $('[data-chips]', shell).innerHTML = chips.join('');
  const on = $('.chip.on', shell);
  on?.scrollIntoView?.({ inline: 'center', block: 'nearest' });
}

function paintControls() {
  shell.querySelectorAll('[data-views] button').forEach((b) => b.classList.toggle('on', b.dataset.v === ui.view));
  shell.querySelectorAll('[data-medium] button').forEach((b) => b.classList.toggle('on', b.dataset.v === ui.medium));
  $('[data-sort]', shell).value = ui.sort;
}

function refresh() {
  const base = baseFiltered();
  paintChips(base);
  paintControls();
  const shown = sorted(ui.platform ? base.filter((g) => g.platform_id === ui.platform) : base);
  const total = data.games.length;
  const phys = data.games.filter((g) => g.medium !== 'digital').length;
  $('[data-sub]', shell).textContent = total
    ? shown.length === total
      ? `${total} juegos · ${phys} físicos · ${total - phys} digitales`
      : `Mostrando ${shown.length} de ${total}`
    : 'Tu colección de videojuegos';
  document.body.dataset.view = ui.view;
  renderCollection($('[data-list]', shell), { games: shown, platMap: data.platMap, view: ui.view, sort: ui.sort, hasAny: total > 0 });
}

/* ---------------- Acciones ---------------- */
const openForm = (id = null, defaults = {}) => openGameForm({ id, defaults, getPlatformsFn: getPlatforms, onSaved: reload });
const showDetail = (id) =>
  openDetail({ id, platMap: data.platMap, getPlatformsFn: getPlatforms, onChanged: reload, onEdit: (gid) => openForm(gid) });

function wire() {
  shell.addEventListener('click', (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'settings') return openSettings({ getPlatformsFn: getPlatforms, onDataChanged: reload });
    if (act === 'add') return openForm(null, { platform_id: ui.platform || '', medium: ui.medium === 'digital' ? 'digital' : 'physical' });

    const v = e.target.closest('[data-views] button');
    if (v) {
      ui.view = v.dataset.v;
      saveUi();
      return refresh();
    }
    const m = e.target.closest('[data-medium] button');
    if (m) {
      ui.medium = m.dataset.v;
      saveUi();
      return refresh();
    }
    const c = e.target.closest('.chip');
    if (c) {
      ui.platform = c.dataset.p ? Number(c.dataset.p) : null;
      saveUi();
      return refresh();
    }
    const item = e.target.closest('.gcover, .spine, .tile');
    if (item) showDetail(Number(item.dataset.id));
  });
  $('[data-sort]', shell).addEventListener('change', (e) => {
    ui.sort = e.target.value;
    saveUi();
    refresh();
  });
  $('[data-q]', shell).addEventListener(
    'input',
    debounce((e) => {
      ui.q = e.target.value.trim();
      refresh();
    }, 140)
  );
  let lastW = window.innerWidth;
  window.addEventListener(
    'resize',
    debounce(() => {
      if (window.innerWidth !== lastW) {
        lastW = window.innerWidth;
        refresh();
      }
    }, 200)
  );
}

function fatal(e) {
  document.getElementById('app').innerHTML = `<div class="empty"><h2>No se pudo abrir la base de datos</h2><p>${esc(e?.message || e)}</p></div>`;
}

async function boot() {
  try {
    await initDb();
  } catch (e) {
    console.error(e);
    return fatal(e);
  }
  buildShell();
  wire();
  await reload();
  if (Capacitor.isNativePlatform()) {
    CapApp.addListener('backButton', () => {
      if (closeTop()) return;
      const q = $('[data-q]', shell);
      if (q.value) {
        q.value = '';
        ui.q = '';
        return refresh();
      }
      if (ui.platform || ui.medium !== 'all') {
        ui.platform = null;
        ui.medium = 'all';
        saveUi();
        return refresh();
      }
      CapApp.exitApp();
    });
  }
  window.__gameshelf = { reload, data };
}

boot().catch((e) => {
  console.error(e);
  toast(String(e?.message || e), 'error');
});
