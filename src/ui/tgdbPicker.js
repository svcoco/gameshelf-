import { esc, yearOf } from '../lib/util.js';
import { getApiKey, searchGames, resolveDetails, downloadCover } from '../lib/tgdb.js';
import { friendlyNetError } from '../lib/net.js';
import { bottomSheet, toast } from './dialogs.js';
import { icon } from './icons.js';

/**
 * Hoja para buscar un juego en TheGamesDB. Resuelve con los datos elegidos o null.
 */
export async function pickFromTgdb({ title = '', platformId = null, platforms = [] }) {
  if (!(await getApiKey())) {
    toast('Primero guarda tu API key de TheGamesDB en Ajustes', 'error');
    return null;
  }
  return new Promise((resolve) => {
    let picked = null;
    const sh = bottomSheet({
      title: 'Buscar en TheGamesDB',
      tall: true,
      onClose: () => resolve(picked),
      body: `<form class="searchrow"><input type="search" name="q" placeholder="Nombre del juego" value="${esc(title)}" autocomplete="off" enterkeyhint="search"><button class="btn primary" type="submit">${icon('search', 18)}</button></form>
             <div class="results" aria-live="polite"><p class="hint">Escribe el nombre y pulsa buscar. Los resultados de tu plataforma aparecen primero.</p></div>`,
    });
    const form = sh.body.querySelector('form');
    const results = sh.body.querySelector('.results');
    let list = [];

    const run = async () => {
      const q = form.q.value.trim();
      if (!q) return;
      results.innerHTML = `<p class="hint"><span class="spin"></span> Buscando…</p>`;
      try {
        list = await searchGames(q, platforms, platformId);
        if (!list.length) {
          results.innerHTML = `<p class="hint">Sin resultados para “${esc(q)}”. Prueba con menos palabras.</p>`;
          return;
        }
        results.innerHTML = list
          .slice(0, 30)
          .map(
            (r, i) => `<button class="result" data-i="${i}">
              <span class="rthumb">${r.thumb ? `<img src="${esc(r.thumb)}" alt="" loading="lazy">` : icon('image', 18)}</span>
              <span class="rtxt"><b>${esc(r.title)}</b><i>${esc(r.tgdbPlatformName || '—')}${yearOf(r.release_date) ? ' · ' + yearOf(r.release_date) : ''}</i></span></button>`
          )
          .join('');
      } catch (e) {
        results.innerHTML = `<p class="hint err">${esc(friendlyNetError(e))}</p>`;
      }
    };

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      form.q.blur();
      run();
    });

    results.addEventListener('click', async (e) => {
      const b = e.target.closest('.result');
      if (!b) return;
      const r = list[Number(b.dataset.i)];
      results.innerHTML = `<p class="hint"><span class="spin"></span> Descargando datos y portada…</p>`;
      try {
        const [det, cover] = await Promise.all([
          resolveDetails(r),
          downloadCover(r.coverUrl).catch(() => null),
        ]);
        picked = {
          tgdb_id: r.id,
          title: r.title,
          release_date: r.release_date,
          players: r.players,
          overview: r.overview,
          platformId: r.platformId,
          ...det,
          cover,
        };
        sh.close();
      } catch (err) {
        results.innerHTML = `<p class="hint err">${esc(friendlyNetError(err))}</p>`;
      }
    });

    if (title) run();
  });
}
