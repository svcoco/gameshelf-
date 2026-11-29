import { esc, textColorFor, normKey } from '../lib/util.js';
import { listGames, savePlatform, addGames } from '../lib/db.js';
import { parseCsv, analyzeCsv, shortFor, colorFor, downloadPendingCovers } from '../lib/csvImport.js';
import { bottomSheet, toast } from './dialogs.js';
import { icon } from './icons.js';

async function readText(file) {
  const buf = await file.arrayBuffer();
  let text = new TextDecoder('utf-8').decode(buf);
  if (text.includes('�')) text = new TextDecoder('windows-1252').decode(buf); // exports antiguos de Excel
  return text;
}

/**
 * Importa un CSV de inventario: muestra un resumen, crea plataformas nuevas si hace falta e inserta los juegos.
 * ctx: { getPlatformsFn, onDataChanged }
 */
export async function startCsvImport(file, ctx) {
  let analysis;
  try {
    const parsed = parseCsv(await readText(file));
    analysis = analyzeCsv(parsed, await ctx.getPlatformsFn(), await listGames());
  } catch (e) {
    return toast(e.message || 'No se pudo leer el CSV', 'error');
  }
  const { items, platforms: summary, withMedium } = analysis;
  if (!items.length) return toast('El archivo no contiene juegos', 'error');

  const dups = items.filter((i) => i.duplicate).length;
  const withUrl = items.filter((i) => i.cover_url).length;
  const newPlats = summary.filter((p) => !p.platformId).length;

  const sh = bottomSheet({
    title: 'Importar desde CSV',
    tall: true,
    body: `<div class="stack">
      <p><b>${items.length}</b> juegos en “${esc(file.name)}”.</p>
      <ul class="platlist imp">${summary
        .map((p) => {
          const c = p.platformId ? '#3a3027' : colorFor(p.csvName);
          return `<li><span class="dot" style="--c:${c};--fg:${textColorFor(c)}">${p.platformId ? icon('check', 12) : '＋'}</span>
            <span class="pn">${esc(p.name)}<i>${p.platformId ? 'Plataforma existente' : 'Se creará como plataforma nueva'}</i></span><b>${p.count}</b></li>`;
        })
        .join('')}</ul>
      <label class="field"><span>Medio ${withMedium ? `(${withMedium} lo indican; el resto usa este valor)` : '(el archivo no lo indica)'}</span>
        <select name="medium"><option value="physical">Físico</option><option value="digital">Digital</option></select></label>
      ${dups ? `<label class="check"><input type="checkbox" name="skipdup" checked><span>Omitir los que ya tengo con el mismo título y plataforma (${dups})</span></label>` : ''}
      ${withUrl ? `<label class="check"><input type="checkbox" name="covers" checked><span>Descargar portadas ahora (${withUrl}, necesita internet)</span></label>` : ''}
      <button class="btn primary block" data-go>${icon('download', 18)} <span data-label></span></button>
      <p class="hint">${newPlats ? `${newPlats} plataforma(s) nueva(s) se crearán automáticamente. ` : ''}Puedes editar todo después; las portadas que no se descarguen quedan pendientes en Ajustes.</p></div>`,
  });

  const q = (n) => sh.body.querySelector(`[name=${n}]`);
  const count = () => items.length - (q('skipdup')?.checked ? dups : 0);
  const label = () => (sh.body.querySelector('[data-label]').textContent = `Importar ${count()} juegos`);
  label();
  q('skipdup')?.addEventListener('change', label);

  sh.body.querySelector('[data-go]').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      const idByKey = new Map();
      for (const p of summary) {
        idByKey.set(
          p.key,
          p.platformId ?? (await savePlatform({ name: p.csvName, short: shortFor(p.csvName), color: colorFor(p.csvName), aliases: normKey(p.csvName) }))
        );
      }
      const skip = !!q('skipdup')?.checked;
      const def = q('medium').value;
      const toAdd = items
        .filter((i) => !(skip && i.duplicate))
        .map((i) => ({ ...i, platform_id: idByKey.get(i.platKey), medium: i.medium || def }));
      await addGames(toAdd);
      const wantCovers = !!q('covers')?.checked;
      sh.close();
      await ctx.onDataChanged();
      toast(`${toAdd.length} juegos importados`);
      if (wantCovers) setTimeout(() => runCoverDownload(ctx), 350);
    } catch (err) {
      btn.disabled = false;
      toast(`No se pudo importar: ${err.message || err}`, 'error');
    }
  });
}

/** Descarga las portadas pendientes con barra de progreso y botón de cancelar. */
export function runCoverDownload(ctx) {
  const signal = { cancelled: false };
  const sh = bottomSheet({
    title: 'Descargando portadas',
    onClose: () => (signal.cancelled = true),
    body: `<div class="stack"><div class="progress"><i data-bar style="width:0%"></i></div>
      <p class="hint" data-msg><span class="spin"></span> Preparando…</p>
      <button class="btn ghost block" data-stop>Cancelar</button></div>`,
  });
  const bar = sh.body.querySelector('[data-bar]');
  const msg = sh.body.querySelector('[data-msg]');
  sh.body.querySelector('[data-stop]').onclick = () => sh.close();
  let lastRefresh = 0;
  return downloadPendingCovers({
    signal,
    onProgress: ({ done, ok, fail, total }) => {
      bar.style.width = `${Math.round((done / total) * 100)}%`;
      msg.innerHTML = `<span class="spin"></span> ${done} de ${total} · ${ok} descargadas${fail ? ` · ${fail} sin portada` : ''}`;
      if (ok - lastRefresh >= 12) {
        lastRefresh = ok;
        ctx.onDataChanged();
      }
    },
  })
    .then(async (r) => {
      await ctx.onDataChanged();
      if (!signal.cancelled) sh.close();
      if (!r.total) toast('No hay portadas pendientes');
      else if (r.offline) toast('Sin conexión: las portadas quedan pendientes en Ajustes', 'error');
      else if (r.cancelled) toast(`Cancelado: ${r.ok} portadas descargadas`);
      else toast(`${r.ok} portadas descargadas${r.fail ? `, ${r.fail} no disponibles` : ''}`);
    })
    .catch((e) => {
      sh.close();
      toast(e.message || String(e), 'error');
    });
}
