import { esc, yearOf } from '../lib/util.js';
import { CONDITIONS, REGIONS } from '../lib/platforms.js';
import { getGame, getCover, deleteGame, saveGame } from '../lib/db.js';
import { pushLayer, closeLayer, html } from './layers.js';
import { confirmDialog, toast } from './dialogs.js';
import { pickFromTgdb } from './tgdbPicker.js';
import { icon } from './icons.js';
import { textColorFor } from '../lib/util.js';
import { dropCover } from './covers.js';

const label = (list, k) => list.find(([x]) => x === k)?.[1] || k;

export async function openDetail({ id, platMap, getPlatformsFn, onChanged, onEdit }) {
  const g = await getGame(id);
  if (!g) return;
  const p = platMap.get(g.platform_id);
  const cover = g.has_cover ? await getCover(g.id) : null;
  const c = p?.color || '#546e7a';

  const rows = [
    ['Lanzamiento', g.release_date],
    ['Desarrollador', g.developer],
    ['Editor', g.publisher],
    ['Género', g.genre],
    ['Jugadores', g.players],
    g.medium === 'physical' ? ['Estado', label(CONDITIONS, g.condition)] : ['Tienda', g.store],
    g.medium === 'physical' ? ['Región', label(REGIONS, g.region)] : null,
    ['Precio', g.price],
    ['Compra', g.purchase_date],
  ].filter((r) => r && r[1]);

  const el = html(`<div class="page detail-page"><header class="pagebar floating">
      <button class="iconbtn" data-act="back" aria-label="Volver">${icon('back')}</button><span></span>
      <button class="iconbtn" data-act="edit" aria-label="Editar">${icon('edit')}</button></header>
    <div class="page-body">
      <div class="hero" style="--c:${c}">
        <div class="hero-art">${
          cover
            ? `<img src="${cover}" alt="${esc(g.title)}">`
            : `<div class="ph big" style="--c:${c};--fg:${textColorFor(c)}"><span class="ph-plat">${esc(p?.short || '')}</span><span class="ph-title">${esc(g.title)}</span></div>`
        }</div>
      </div>
      <div class="detail-main">
        <h1>${esc(g.title)}</h1>
        <div class="tags">
          <span class="tag" style="--c:${c};--fg:${textColorFor(c)}">${esc(p?.name || 'Sin plataforma')}</span>
          <span class="tag ${g.medium}">${g.medium === 'digital' ? icon('cloud', 14) + ' Digital' : icon('disc', 14) + ' Físico'}</span>
          ${yearOf(g.release_date) ? `<span class="tag plain">${yearOf(g.release_date)}</span>` : ''}
        </div>
        ${rows.length ? `<dl class="facts">${rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>` : ''}
        ${g.overview ? `<h3>Sinopsis</h3><p class="overview">${esc(g.overview)}</p>` : ''}
        ${g.notes ? `<h3>Notas</h3><p class="overview">${esc(g.notes)}</p>` : ''}
        ${!rows.length && !g.overview ? `<p class="hint">Aún no hay datos para este juego. Puedes completarlos a mano o traerlos de TheGamesDB.</p>` : ''}
        <div class="stack gap">
          <button class="btn tgdb block" data-act="tgdb">${icon('refresh', 18)} Completar datos desde TheGamesDB</button>
          <button class="btn danger-ghost block" data-act="del">${icon('trash', 18)} Eliminar de la colección</button>
        </div>
      </div>
    </div></div>`);

  const layer = pushLayer(el);
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    if (b.dataset.act === 'back') closeLayer(layer);
    if (b.dataset.act === 'edit') {
      closeLayer(layer);
      onEdit(g.id);
    }
    if (b.dataset.act === 'del') {
      const ok = await confirmDialog({
        title: 'Eliminar juego',
        message: `¿Eliminar <b>${esc(g.title)}</b> de tu colección? No se puede deshacer (salvo restaurando un respaldo).`,
        confirmText: 'Eliminar',
        danger: true,
      });
      if (!ok) return;
      await deleteGame(g.id);
      dropCover(g.id);
      closeLayer(layer);
      await onChanged();
      toast('Juego eliminado');
    }
    if (b.dataset.act === 'tgdb') {
      const platforms = await getPlatformsFn();
      const res = await pickFromTgdb({ title: g.title, platformId: g.platform_id, platforms });
      if (!res) return;
      // Solo rellena lo que está vacío; no pisa lo escrito a mano.
      const fill = (k) => (g[k] ? g[k] : res[k] || '');
      await saveGame(
        {
          ...g,
          release_date: fill('release_date'),
          players: fill('players'),
          overview: fill('overview'),
          developer: fill('developer'),
          publisher: fill('publisher'),
          genre: fill('genre'),
          tgdb_id: res.tgdb_id,
        },
        !g.has_cover && res.cover ? res.cover : undefined
      );
      dropCover(g.id);
      closeLayer(layer);
      await onChanged();
      toast('Datos completados');
      openDetail({ id: g.id, platMap, getPlatformsFn, onChanged, onEdit });
    }
  });
}
