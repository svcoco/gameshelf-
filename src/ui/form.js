import { esc } from '../lib/util.js';
import { resizeImage } from '../lib/util.js';
import { CONDITIONS, REGIONS, STORES } from '../lib/platforms.js';
import { getGame, saveGame, getCover, savePlatform } from '../lib/db.js';
import { pushLayer, closeLayer, html } from './layers.js';
import { toast, confirmDialog, bottomSheet } from './dialogs.js';
import { pickFromTgdb } from './tgdbPicker.js';
import { icon } from './icons.js';
import { dropCover } from './covers.js';

const opt = (v, label, sel) => `<option value="${esc(v)}" ${String(sel) === String(v) ? 'selected' : ''}>${esc(label)}</option>`;

export function openPlatformEditor(platform = null) {
  return new Promise((resolve) => {
    let saved = null;
    const p = platform || { name: '', short: '', color: '#546e7a', aliases: '' };
    const sh = bottomSheet({
      title: platform ? 'Editar plataforma' : 'Nueva plataforma',
      onClose: () => resolve(saved),
      body: `<form class="stack">
        <label class="field"><span>Nombre</span><input name="name" value="${esc(p.name)}" required placeholder="Ej. Nintendo Switch 2"></label>
        <div class="row2">
          <label class="field"><span>Abreviatura</span><input name="short" value="${esc(p.short)}" maxlength="6" required placeholder="NSW2"></label>
          <label class="field"><span>Color</span><input name="color" type="color" value="${esc(p.color)}"></label>
        </div>
        <button class="btn primary block" type="submit">Guardar</button></form>`,
    });
    sh.body.querySelector('form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = e.target;
      const name = f.elements.name.value.trim();
      const short = f.elements.short.value.trim().toUpperCase();
      if (!name || !short) return;
      saved = await savePlatform({
        ...p,
        name,
        short,
        color: f.elements.color.value,
        aliases: p.aliases || name.toLowerCase().replace(/[^a-z0-9]/g, ''),
      });
      sh.close();
    });
  });
}

/**
 * Formulario de alta / edición.
 * opts: { id?, defaults?: {platform_id, medium}, platforms, onSaved(id) }
 */
export async function openGameForm({ id = null, defaults = {}, getPlatformsFn, onSaved }) {
  let platforms = await getPlatformsFn();
  const existing = id ? await getGame(id) : null;
  let cover; // undefined = sin cambios; null = quitar; string = nueva
  let shownCover = existing?.has_cover ? await getCover(existing.id) : null;
  let tgdbId = existing?.tgdb_id ?? null;
  const g = existing || { title: '', platform_id: defaults.platform_id || '', medium: defaults.medium || 'physical' };
  const v = (k) => esc(g[k] ?? '');

  const platOptions = () =>
    `<option value="">Elige plataforma…</option>` +
    platforms.map((p) => opt(p.id, p.name, g.platform_id)).join('') +
    `<option value="__new">＋ Nueva plataforma…</option>`;

  const el = html(`<div class="page form-page"><header class="pagebar">
      <button class="iconbtn" data-act="back" aria-label="Cerrar">${icon('close')}</button>
      <h1>${existing ? 'Editar juego' : 'Nuevo juego'}</h1><span style="width:44px"></span></header>
    <form class="page-body stack" autocomplete="off" novalidate>
      <div class="cover-edit">
        <div class="cover-prev" data-prev></div>
        <div class="cover-actions">
          <button type="button" class="btn ghost sm" data-act="pick-img">${icon('image', 16)} Elegir imagen</button>
          <button type="button" class="btn ghost sm" data-act="rm-img">Quitar</button>
          <input type="file" accept="image/*" hidden data-file>
        </div>
      </div>

      <label class="field"><span>Título *</span><input name="title" value="${v('title')}" required placeholder="Nombre del juego" enterkeyhint="next"></label>
      <div class="row2">
        <label class="field"><span>Plataforma *</span><select name="platform_id">${platOptions()}</select></label>
        <div class="field"><span>Medio</span>
          <div class="seg" data-medium>
            <button type="button" data-v="physical" class="${g.medium !== 'digital' ? 'on' : ''}">Físico</button>
            <button type="button" data-v="digital" class="${g.medium === 'digital' ? 'on' : ''}">Digital</button>
          </div></div>
      </div>

      <button type="button" class="btn tgdb block" data-act="tgdb">${icon('search', 18)} Buscar datos en TheGamesDB</button>

      <div class="only-physical row2">
        <label class="field"><span>Estado</span><select name="condition"><option value="">—</option>${CONDITIONS.map(([k, l]) => opt(k, l, g.condition)).join('')}</select></label>
        <label class="field"><span>Región</span><select name="region"><option value="">—</option>${REGIONS.map(([k, l]) => opt(k, l, g.region)).join('')}</select></label>
      </div>
      <label class="field only-digital"><span>Tienda / servicio</span><input name="store" list="stores" value="${v('store')}" placeholder="Steam, PS Store…"><datalist id="stores">${STORES.map((s) => `<option value="${esc(s)}">`).join('')}</datalist></label>

      <div class="row2">
        <label class="field"><span>Lanzamiento</span><input name="release_date" value="${v('release_date')}" placeholder="AAAA-MM-DD" inputmode="numeric"></label>
        <label class="field"><span>Jugadores</span><input name="players" value="${v('players')}" placeholder="1-4"></label>
      </div>
      <label class="field"><span>Desarrollador</span><input name="developer" value="${v('developer')}"></label>
      <label class="field"><span>Editor</span><input name="publisher" value="${v('publisher')}"></label>
      <label class="field"><span>Género</span><input name="genre" value="${v('genre')}" placeholder="Acción, Aventura…"></label>
      <label class="field"><span>Sinopsis</span><textarea name="overview" rows="4">${v('overview')}</textarea></label>
      <div class="row2">
        <label class="field"><span>Precio de compra</span><input name="price" value="${v('price')}" inputmode="decimal" placeholder="0.00"></label>
        <label class="field"><span>Fecha de compra</span><input name="purchase_date" value="${v('purchase_date')}" placeholder="AAAA-MM-DD" inputmode="numeric"></label>
      </div>
      <label class="field"><span>Notas</span><textarea name="notes" rows="3" placeholder="Edición, extras, dónde lo compraste…">${v('notes')}</textarea></label>

      <div class="formbar">
        <button type="submit" class="btn primary grow" data-after="close">${existing ? 'Guardar cambios' : 'Guardar'}</button>
        ${existing ? '' : `<button type="submit" class="btn ghost" data-after="again">Guardar y agregar otro</button>`}
      </div>
    </form></div>`);

  const form = el.querySelector('form');
  const prev = el.querySelector('[data-prev]');
  const segBtns = [...el.querySelectorAll('[data-medium] button')];
  let medium = g.medium === 'digital' ? 'digital' : 'physical';

  const paintMedium = () => {
    segBtns.forEach((b) => b.classList.toggle('on', b.dataset.v === medium));
    el.classList.toggle('is-digital', medium === 'digital');
  };
  const paintCover = () => {
    prev.innerHTML = shownCover ? `<img src="${shownCover}" alt="">` : `<div class="noimg">${icon('image', 28)}<span>Sin portada</span></div>`;
  };
  paintMedium();
  paintCover();

  let dirty = false;
  form.addEventListener('input', () => (dirty = true));

  const layer = pushLayer(el);
  layer.beforeClose = () => {
    if (!dirty) return true;
    confirmDialog({ title: '¿Descartar cambios?', message: 'Se perderá lo que escribiste.', confirmText: 'Descartar', danger: true }).then((ok) => {
      if (ok) {
        dirty = false;
        closeLayer(layer);
      }
    });
    return false;
  };

  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act],[data-medium] button');
    if (!b) return;
    if (b.dataset.v) {
      medium = b.dataset.v;
      dirty = true;
      return paintMedium();
    }
    switch (b.dataset.act) {
      case 'back':
        if (layer.beforeClose()) closeLayer(layer);
        break;
      case 'pick-img':
        el.querySelector('[data-file]').click();
        break;
      case 'rm-img':
        cover = null;
        shownCover = null;
        dirty = true;
        paintCover();
        break;
      case 'tgdb': {
        const res = await pickFromTgdb({
          title: form.elements.title.value.trim(),
          platformId: Number(form.platform_id.value) || null,
          platforms,
        });
        if (!res) break;
        const set = (name, val) => {
          if (val) form.elements[name].value = val;
        };
        if (!form.elements.title.value.trim()) set('title', res.title);
        set('release_date', res.release_date);
        set('players', res.players);
        set('overview', res.overview);
        set('developer', res.developer);
        set('publisher', res.publisher);
        set('genre', res.genre);
        if (!form.platform_id.value && res.platformId) form.platform_id.value = String(res.platformId);
        tgdbId = res.tgdb_id;
        if (res.cover) {
          cover = res.cover;
          shownCover = res.cover;
          paintCover();
        }
        dirty = true;
        toast('Datos importados de TheGamesDB');
        break;
      }
    }
  });

  el.querySelector('[data-file]').addEventListener('change', async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    try {
      cover = await resizeImage(f);
      shownCover = cover;
      dirty = true;
      paintCover();
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  form.platform_id.addEventListener('change', async () => {
    if (form.platform_id.value !== '__new') return;
    const newId = await openPlatformEditor();
    platforms = await getPlatformsFn();
    g.platform_id = newId || '';
    form.platform_id.innerHTML = platOptions();
    form.platform_id.value = newId ? String(newId) : '';
  });

  let after = 'close';
  el.querySelectorAll('button[type=submit]').forEach((b) => b.addEventListener('click', () => (after = b.dataset.after)));

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const title = form.elements.title.value.trim();
    const pid = Number(form.platform_id.value);
    if (!title) {
      form.elements.title.focus();
      return toast('Escribe el título', 'error');
    }
    if (!pid) return toast('Elige una plataforma', 'error');
    const data = {
      id: existing?.id,
      title,
      platform_id: pid,
      medium,
      release_date: form.release_date.value.trim(),
      developer: form.developer.value.trim(),
      publisher: form.publisher.value.trim(),
      genre: form.genre.value.trim(),
      players: form.players.value.trim(),
      overview: form.overview.value.trim(),
      condition: medium === 'physical' ? form.condition.value : '',
      region: medium === 'physical' ? form.region.value : '',
      store: medium === 'digital' ? form.store.value.trim() : '',
      price: form.price.value.trim(),
      purchase_date: form.purchase_date.value.trim(),
      notes: form.notes.value.trim(),
      tgdb_id: tgdbId,
    };
    try {
      const newId = await saveGame(data, cover);
      dropCover(newId);
      dirty = false;
      await onSaved?.(newId);
      if (after === 'again' && !existing) {
        closeLayer(layer);
        toast(`“${title}” agregado`);
        setTimeout(() => openGameForm({ defaults: { platform_id: pid, medium }, getPlatformsFn, onSaved }), 120);
      } else {
        closeLayer(layer);
        toast(existing ? 'Cambios guardados' : 'Juego agregado');
      }
    } catch (err) {
      toast(`No se pudo guardar: ${err.message || err}`, 'error');
    }
  });

  if (!existing) setTimeout(() => form.elements.title.focus(), 350);
}
