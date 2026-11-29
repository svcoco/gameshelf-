import { matchPlatform, downloadCover } from './tgdb.js';
import { pendingCovers, setCover } from './db.js';
import { norm, normKey, hash } from './util.js';

/* ------------------------------------------------------------------ */
/* Lector CSV (RFC 4180): comillas, "" escapadas, saltos de línea dentro de campos */
/* ------------------------------------------------------------------ */
export function parseCsv(text) {
  text = String(text).replace(/^﻿/, '');
  const firstLine = text.slice(0, text.search(/\r?\n/) === -1 ? text.length : text.search(/\r?\n/));
  const count = (c) => (firstLine.match(new RegExp(c === '\t' ? '\t' : `\\${c}`, 'g')) || []).length;
  const delim = [',', ';', '\t'].sort((a, b) => count(b) - count(a))[0];

  const rows = [];
  let row = [];
  let field = '';
  let inQ = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQ) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else inQ = false;
      } else field += c;
    } else if (c === '"' && field === '') inQ = true;
    else if (c === delim) {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      field = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.length > 1 || row[0] !== '') rows.push(row);

  if (!rows.length) return { headers: [], rows: [] };
  const headers = rows[0].map((h) => h.trim().toLowerCase());
  const out = rows.slice(1).map((r) => {
    const o = {};
    headers.forEach((h, i) => (o[h] = (r[i] ?? '').trim()));
    return o;
  });
  return { headers, rows: out };
}

/* ------------------------------------------------------------------ */
/* Conversión de filas a juegos de Game-shelf                           */
/* ------------------------------------------------------------------ */
const truthy = (v) => /^(1|yes|true|si|sí|y|x)$/i.test(String(v || '').trim());
const COMPANY_SUFFIX = /^(ltd\.?|inc\.?|llc\.?|co\.?|corp\.?|gmbh|s\.?a\.?|limited|b\.?v\.?|ab|ag|kk|k\.k\.)$/i;

// "A, A, B Co., Ltd." → "A, B Co., Ltd."
export function dedupeList(str) {
  const parts = String(str || '').split(',').map((s) => s.trim()).filter(Boolean);
  const merged = [];
  for (const p of parts) {
    if (COMPANY_SUFFIX.test(p) && merged.length) merged[merged.length - 1] += `, ${p}`;
    else merged.push(p);
  }
  const seen = new Set();
  return merged.filter((x) => (seen.has(x.toLowerCase()) ? false : seen.add(x.toLowerCase()))).join(', ');
}

// Los exports mezclan “resumen” y “descripción”; se conserva el texto más corto y útil como sinopsis.
export function pickOverview(short, long) {
  const c = [short, long].map((x) => (x || '').trim()).filter((x) => x.length > 0);
  if (!c.length) return '';
  let t = c.sort((a, b) => a.length - b.length)[0];
  if (t.length > 1200) t = t.slice(0, 1197).replace(/\s+\S*$/, '') + '…';
  return t;
}

function mapRegion(r) {
  const k = norm(r);
  if (!k) return '';
  if (/north america|usa|ntsc-?u|\bus\b/.test(k)) return 'NTSC-U';
  if (/japan|ntsc-?j|\bjp\b/.test(k)) return 'NTSC-J';
  if (/europe|pal|australia/.test(k)) return 'PAL';
  if (/worldwide|region free|free|global/.test(k)) return 'FREE';
  return 'OTHER';
}

function mediumOf(r) {
  const dig = truthy(r.collector_has_digital);
  const phys = ['collector_has_box', 'collector_has_disc_or_card', 'collector_has_manual', 'collector_has_other', 'collector_is_complete_in_box', 'collector_is_sealed'].some((k) => truthy(r[k]));
  if (dig && !phys) return 'digital';
  if (phys) return 'physical';
  return null; // el CSV no lo indica
}

function conditionOf(r) {
  if (truthy(r.collector_is_sealed)) return 'sealed';
  if (truthy(r.collector_is_complete_in_box)) return 'cib';
  if (truthy(r.collector_has_box)) return 'box';
  if (truthy(r.collector_has_disc_or_card)) return 'loose';
  return '';
}

const isoDate = (v) => {
  v = String(v || '').trim();
  if (/^\d{4}(-\d{2}(-\d{2})?)?$/.test(v)) return v;
  const t = Date.parse(v);
  return Number.isNaN(t) ? '' : new Date(t).toISOString().slice(0, 10);
};

// Variantes de la URL de portada: primero una más liviana de IGDB, luego la original.
export function coverVariants(url) {
  if (!url) return [];
  const m = /^(https:\/\/images\.igdb\.com\/igdb\/image\/upload\/)t_[a-z0-9_]+(\/[a-z0-9]+)\.(png|jpg|webp)$/i.exec(url);
  return m ? [`${m[1]}t_cover_big_2x${m[2]}.jpg`, url] : [url];
}

export function platformNameVariants(name) {
  const base = String(name || '').trim();
  const noParen = base.replace(/\s*\([^)]*\)\s*/g, ' ').trim();
  return [...new Set([base, noParen].filter(Boolean))];
}

export function shortFor(name) {
  const words = name.replace(/[()|/]/g, ' ').split(/\s+/).filter(Boolean);
  if (words.length === 1) return words[0].slice(0, 5).toUpperCase();
  const init = words.map((w) => (/^\d/.test(w) ? w : w[0])).join('').toUpperCase();
  return init.slice(0, 5);
}

export function colorFor(name) {
  const h = hash(name) % 360;
  const s = 0.45, l = 0.42;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => {
    const k = (n + h / 30) % 12;
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

/**
 * Analiza las filas del CSV. Devuelve los juegos listos y un resumen por plataforma.
 * platforms: plataformas actuales de la app; existing: juegos actuales (para detectar duplicados).
 */
export function analyzeCsv({ headers, rows }, platforms, existing) {
  if (!headers.includes('name') || !headers.includes('platform')) {
    throw new Error('No parece un CSV de colección: faltan las columnas “name” y “platform”.');
  }
  const have = new Set(existing.map((g) => `${g.platform_id}|${normKey(g.title)}`));
  const platSummary = new Map();
  const items = [];

  for (const r of rows) {
    const title = (r.name || '').trim();
    if (!title) continue;
    const pname = (r.platform || '').trim() || 'Sin plataforma';

    let plat = null;
    for (const v of platformNameVariants(pname)) {
      plat = matchPlatform(v, '', platforms);
      if (plat) break;
    }
    const key = plat ? `id:${plat.id}` : `new:${normKey(pname)}`;
    if (!platSummary.has(key)) platSummary.set(key, { key, name: plat?.name || pname, csvName: pname, platformId: plat?.id ?? null, count: 0 });
    platSummary.get(key).count++;

    const notes = [];
    if (r.edition && !norm(title).includes(norm(r.edition))) notes.push(`Edición: ${r.edition}`);
    if (r.notes) notes.push(r.notes);
    const price = parseFloat(String(r.purchased_price || '').replace(',', '.'));
    const added = isoDate(r.added_on);

    items.push({
      title,
      platKey: key,
      csvPlatform: pname,
      platform_id: plat?.id ?? null,
      medium: mediumOf(r), // null = usar el valor por defecto elegido
      release_date: isoDate(r.release_date),
      developer: dedupeList(r.developers),
      publisher: dedupeList(r.publishers),
      genre: dedupeList(r.genres),
      players: '',
      overview: pickOverview(r.description_short, r.description),
      condition: conditionOf(r),
      region: mapRegion(r.region),
      store: '',
      price: price > 0 ? String(price) : '',
      purchase_date: isoDate(r.purchased_on),
      notes: notes.join('\n'),
      tgdb_id: null,
      cover_url: (r.image_url_medium || r.image_url || '').trim(),
      created_at: /^\d{4}-\d{2}-\d{2}$/.test(added) ? `${added}T12:00:00.000Z` : undefined,
      duplicate: plat ? have.has(`${plat.id}|${normKey(title)}`) : false,
    });
  }
  return { items, platforms: [...platSummary.values()], withMedium: items.filter((i) => i.medium).length };
}

/* ------------------------------------------------------------------ */
/* Descarga de portadas pendientes                                      */
/* ------------------------------------------------------------------ */
export async function downloadPendingCovers({ onProgress, signal = {} } = {}) {
  const list = await pendingCovers();
  const total = list.length;
  let done = 0, ok = 0, fail = 0, streak = 0, offline = false;
  const queue = [...list];

  const work = async () => {
    while (queue.length && !signal.cancelled && !offline) {
      const g = queue.shift();
      let data = null;
      for (const url of coverVariants(g.cover_url)) {
        try {
          data = await downloadCover(url);
          if (data) break;
        } catch {
          /* se intenta la siguiente variante */
        }
      }
      if (data) {
        await setCover(g.id, data);
        ok++;
        streak = 0;
      } else {
        fail++;
        streak++;
        if (ok === 0 && streak >= 6) offline = true;
      }
      done++;
      onProgress?.({ done, ok, fail, total });
    }
  };
  await Promise.all([work(), work(), work()]);
  return { total, ok, fail, offline, cancelled: !!signal.cancelled };
}
