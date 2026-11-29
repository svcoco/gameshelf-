import { http } from './net.js';
import { getSetting, setSetting } from './db.js';
import { normKey, resizeImage } from './util.js';

const API = 'https://api.thegamesdb.net/v1';

export const TGDB_KEY_URL = 'https://forums.thegamesdb.net/viewforum.php?f=10';

export async function getApiKey() {
  return (await getSetting('tgdb_api_key', '')).trim();
}

async function call(path, params) {
  const key = await getApiKey();
  if (!key) throw new Error('Falta la API key de TheGamesDB (Ajustes → TheGamesDB)');
  const r = await http({ url: `${API}${path}`, params: { apikey: key, ...params } });
  if (r.status === 403 || r.status === 401) throw new Error('TheGamesDB rechazó la API key o se agotó la cuota mensual');
  if (!r.ok || !r.data || typeof r.data !== 'object') throw new Error(`TheGamesDB respondió con error (${r.status})`);
  return r.data;
}

// Quita prefijos de fabricante para comparar "Sony Playstation 2" con "PlayStation 2".
function platformKeys(name, alias) {
  const strip = (s) => normKey(s).replace(/^(sony|microsoft|nintendo|sega)(?=.)/, '');
  return [normKey(name), strip(name), normKey(alias || ''), strip(alias || '')].filter(Boolean);
}

export function matchPlatform(tgdbName, tgdbAlias, platforms) {
  const keys = platformKeys(tgdbName, tgdbAlias);
  return (
    platforms.find((p) => {
      const mine = [normKey(p.name), ...String(p.aliases || '').split(',').map((a) => a.trim()).filter(Boolean)];
      return keys.some((k) => mine.includes(k));
    }) || null
  );
}

/**
 * Busca juegos por nombre. Devuelve una lista ordenada con los de la plataforma indicada primero.
 */
export async function searchGames(name, platforms, preferredPlatformId) {
  const data = await call('/Games/ByGameName', {
    name,
    fields: 'players,publishers,genres,overview',
    include: 'boxart,platform',
  });
  const games = data.data?.games || [];
  const box = data.include?.boxart;
  const base = box?.base_url || {};
  const plats = data.include?.platform?.data || {};

  const out = games.map((g) => {
    const arts = box?.data?.[g.id] || box?.data?.[String(g.id)] || [];
    const front = arts.find((a) => a.type === 'boxart' && a.side === 'front') || arts.find((a) => a.type === 'boxart') || null;
    const pl = plats[g.platform] || plats[String(g.platform)] || {};
    const mine = matchPlatform(pl.name || '', pl.alias || '', platforms);
    return {
      id: g.id,
      title: g.game_title,
      release_date: g.release_date || '',
      players: g.players ? String(g.players) : '',
      overview: g.overview || '',
      tgdbPlatformName: pl.name || '',
      platformId: mine?.id ?? null,
      devIds: g.developers || [],
      genreIds: g.genres || [],
      pubIds: g.publishers || [],
      thumb: front && base.thumb ? base.thumb + front.filename : '',
      coverUrl: front ? (base.large || base.medium || base.original || '') + front.filename : '',
    };
  });

  const q = name.trim().toLowerCase();
  const score = (r) => (r.platformId && r.platformId === preferredPlatformId ? 2 : 0) + (r.title?.toLowerCase() === q ? 1 : 0);
  return out
    .map((r, i) => ({ r, i }))
    .sort((a, b) => score(b.r) - score(a.r) || a.i - b.i)
    .map((x) => x.r);
}

/* Nombres de géneros / desarrolladores / editores: TheGamesDB solo devuelve IDs. */
async function lookupNames(kind, ids) {
  // kind: 'genres' | 'developers' | 'publishers'
  if (!ids?.length) return [];
  const cacheKey = `tgdb_names_${kind}`;
  let cache = {};
  try {
    cache = JSON.parse(await getSetting(cacheKey, '{}'));
  } catch {
    cache = {};
  }
  const missing = ids.filter((i) => !cache[i]);
  if (missing.length) {
    try {
      const path = { genres: '/Genres', developers: '/Developers', publishers: '/Publishers' }[kind];
      const data = await call(path, {});
      const table = data.data?.[kind] || {};
      for (const id of ids) {
        const e = table[id] || table[String(id)];
        if (e?.name) cache[id] = e.name;
      }
      await setSetting(cacheKey, JSON.stringify(cache));
    } catch {
      /* sin nombres: se continúa con lo que haya en caché */
    }
  }
  return ids.map((i) => cache[i]).filter(Boolean);
}

export async function resolveDetails(result) {
  const [genres, devs, pubs] = await Promise.all([
    lookupNames('genres', result.genreIds),
    lookupNames('developers', result.devIds),
    lookupNames('publishers', result.pubIds),
  ]);
  return { genre: genres.join(', '), developer: devs.join(', '), publisher: pubs.join(', ') };
}

export async function downloadCover(url) {
  if (!url) return null;
  const r = await http({ url, responseType: 'blob' });
  if (!r.ok || typeof r.data !== 'string' || r.data.length < 100) throw new Error('No se pudo descargar la portada');
  const ext = (url.split('?')[0].split('.').pop() || 'jpg').toLowerCase();
  const mime = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
  return resizeImage(`data:${mime};base64,${r.data}`);
}
