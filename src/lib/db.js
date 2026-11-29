import { Capacitor } from '@capacitor/core';
import { DEFAULT_PLATFORMS } from './platforms.js';
import { nowIso } from './util.js';

const DB_NAME = 'gameshelf';
const SCHEMA_VERSION = 2;

/* ------------------------------------------------------------------ */
/* Adaptadores: SQLite nativo (Android) y sql.js (navegador, desarrollo) */
/* ------------------------------------------------------------------ */
let adapter;

async function nativeAdapter() {
  const { CapacitorSQLite, SQLiteConnection } = await import('@capacitor-community/sqlite');
  const sqlite = new SQLiteConnection(CapacitorSQLite);
  const consistent = (await sqlite.checkConnectionsConsistency()).result;
  const exists = (await sqlite.isConnection(DB_NAME, false)).result;
  const conn =
    consistent && exists
      ? await sqlite.retrieveConnection(DB_NAME, false)
      : await sqlite.createConnection(DB_NAME, false, 'no-encryption', 1, false);
  await conn.open();
  return {
    kind: 'sqlite-native',
    async exec(sql) {
      await conn.execute(sql);
    },
    async query(sql, params = []) {
      const r = await conn.query(sql, params);
      return r.values || [];
    },
    async run(sql, params = []) {
      const r = await conn.run(sql, params);
      return { changes: r.changes?.changes ?? 0, lastId: r.changes?.lastId };
    },
    async batch(items) {
      if (!items.length) return;
      await conn.executeSet(items.map((i) => ({ statement: i.sql, values: i.params || [] })), true);
    },
  };
}

async function webAdapter() {
  const initSqlJs = (await import('sql.js')).default;
  const SQL = await initSqlJs({ locateFile: (f) => `${import.meta.env.BASE_URL}${f}` });
  const KEY = 'gameshelf-web-db';
  let saved = null;
  try {
    const b64 = localStorage.getItem(KEY);
    if (b64) saved = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  } catch {
    /* sin persistencia */
  }
  const db = saved ? new SQL.Database(saved) : new SQL.Database();
  let timer;
  const persist = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      try {
        const bytes = db.export();
        let s = '';
        for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        localStorage.setItem(KEY, btoa(s));
      } catch {
        /* cuota excedida: ignorar en desarrollo */
      }
    }, 300);
  };
  const all = (sql, params = []) => {
    const st = db.prepare(sql);
    st.bind(params);
    const rows = [];
    while (st.step()) rows.push(st.getAsObject());
    st.free();
    return rows;
  };
  return {
    kind: 'sqlite-web (sql.js)',
    async exec(sql) {
      db.exec(sql);
      persist();
    },
    async query(sql, params = []) {
      return all(sql, params);
    },
    async run(sql, params = []) {
      db.run(sql, params);
      const lastId = all('SELECT last_insert_rowid() AS id')[0].id;
      const changes = all('SELECT changes() AS c')[0].c;
      persist();
      return { changes, lastId };
    },
    async batch(items) {
      db.exec('BEGIN');
      try {
        for (const i of items) db.run(i.sql, i.params || []);
        db.exec('COMMIT');
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
      persist();
    },
  };
}

/* ------------------------------------------------------------------ */
/* Esquema                                                             */
/* ------------------------------------------------------------------ */
const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS platforms (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  short TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '#546e7a',
  aliases TEXT NOT NULL DEFAULT '',
  sort INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS games (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  platform_id INTEGER NOT NULL,
  medium TEXT NOT NULL DEFAULT 'physical',
  release_date TEXT NOT NULL DEFAULT '',
  developer TEXT NOT NULL DEFAULT '',
  publisher TEXT NOT NULL DEFAULT '',
  genre TEXT NOT NULL DEFAULT '',
  players TEXT NOT NULL DEFAULT '',
  overview TEXT NOT NULL DEFAULT '',
  condition TEXT NOT NULL DEFAULT '',
  region TEXT NOT NULL DEFAULT '',
  store TEXT NOT NULL DEFAULT '',
  price TEXT NOT NULL DEFAULT '',
  purchase_date TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  tgdb_id INTEGER,
  has_cover INTEGER NOT NULL DEFAULT 0,
  cover_url TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS covers (game_id INTEGER PRIMARY KEY, data TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_games_platform ON games(platform_id);
CREATE INDEX IF NOT EXISTS idx_games_medium ON games(medium);
`;

export async function initDb() {
  adapter = Capacitor.isNativePlatform() ? await nativeAdapter() : await webAdapter();
  await adapter.exec(SCHEMA);
  const v = await adapter.query(`SELECT value FROM meta WHERE key='schema_version'`);
  if (!v.length) {
    await adapter.run(`INSERT INTO meta(key,value) VALUES('schema_version', ?)`, [String(SCHEMA_VERSION)]);
    await seedPlatforms();
  } else if (Number(v[0].value) < 2) {
    // v2: URL de portada pendiente de descargar (importación CSV)
    await adapter.exec(`ALTER TABLE games ADD COLUMN cover_url TEXT NOT NULL DEFAULT ''`);
    await adapter.run(`UPDATE meta SET value='2' WHERE key='schema_version'`);
  }
  return adapter.kind;
}

async function seedPlatforms() {
  await adapter.batch(
    DEFAULT_PLATFORMS.map(([name, short, color, aliases], i) => ({
      sql: 'INSERT INTO platforms(name,short,color,aliases,sort) VALUES(?,?,?,?,?)',
      params: [name, short, color, aliases, i],
    }))
  );
}

/* ------------------------------------------------------------------ */
/* Ajustes                                                             */
/* ------------------------------------------------------------------ */
export async function getSetting(key, fallback = '') {
  const r = await adapter.query('SELECT value FROM settings WHERE key=?', [key]);
  return r.length ? r[0].value : fallback;
}
export async function setSetting(key, value) {
  if (value === null || value === undefined || value === '') {
    await adapter.run('DELETE FROM settings WHERE key=?', [key]);
  } else {
    await adapter.run('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', [key, String(value)]);
  }
}

/* ------------------------------------------------------------------ */
/* Plataformas                                                         */
/* ------------------------------------------------------------------ */
export const getPlatforms = () => adapter.query('SELECT * FROM platforms ORDER BY sort, name');

export async function savePlatform(p) {
  if (p.id) {
    await adapter.run('UPDATE platforms SET name=?, short=?, color=?, aliases=? WHERE id=?', [p.name, p.short, p.color, p.aliases || '', p.id]);
    return p.id;
  }
  const max = await adapter.query('SELECT COALESCE(MAX(sort),0)+1 AS n FROM platforms');
  const r = await adapter.run('INSERT INTO platforms(name,short,color,aliases,sort) VALUES(?,?,?,?,?)', [
    p.name, p.short, p.color, p.aliases || '', max[0].n,
  ]);
  return r.lastId;
}

export async function platformGameCount(id) {
  return (await adapter.query('SELECT COUNT(*) AS n FROM games WHERE platform_id=?', [id]))[0].n;
}
export async function deletePlatform(id) {
  await adapter.run('DELETE FROM platforms WHERE id=?', [id]);
}

/* ------------------------------------------------------------------ */
/* Juegos                                                              */
/* ------------------------------------------------------------------ */
const LIST_COLS = 'id,title,platform_id,medium,release_date,developer,publisher,genre,has_cover,created_at';

export const listGames = () => adapter.query(`SELECT ${LIST_COLS} FROM games`);

export async function getGame(id) {
  const r = await adapter.query('SELECT * FROM games WHERE id=?', [id]);
  return r[0] || null;
}

const FIELDS = [
  'title', 'platform_id', 'medium', 'release_date', 'developer', 'publisher', 'genre', 'players', 'overview',
  'condition', 'region', 'store', 'price', 'purchase_date', 'notes', 'tgdb_id',
];

// cover: undefined = no tocar, null = quitar, string(dataURL) = reemplazar
export async function saveGame(g, cover) {
  const ts = nowIso();
  let id = g.id;
  const vals = FIELDS.map((f) => (f === 'tgdb_id' ? g[f] ?? null : g[f] ?? ''));
  if (id) {
    await adapter.run(`UPDATE games SET ${FIELDS.map((f) => `${f}=?`).join(',')}, updated_at=? WHERE id=?`, [...vals, ts, id]);
  } else {
    const r = await adapter.run(
      `INSERT INTO games(${FIELDS.join(',')},created_at,updated_at) VALUES(${FIELDS.map(() => '?').join(',')},?,?)`,
      [...vals, ts, ts]
    );
    id = r.lastId;
  }
  if (cover === null) {
    await adapter.run('DELETE FROM covers WHERE game_id=?', [id]);
    await adapter.run(`UPDATE games SET has_cover=0, cover_url='' WHERE id=?`, [id]);
  } else if (typeof cover === 'string') {
    await adapter.run('INSERT INTO covers(game_id,data) VALUES(?,?) ON CONFLICT(game_id) DO UPDATE SET data=excluded.data', [id, cover]);
    await adapter.run('UPDATE games SET has_cover=1 WHERE id=?', [id]);
  }
  return id;
}

// Inserta varios juegos de una vez (importación). Cada item: campos de FIELDS + cover_url + created_at.
export async function addGames(list) {
  const ts = nowIso();
  const sql = `INSERT INTO games(${FIELDS.join(',')},cover_url,created_at,updated_at) VALUES(${FIELDS.map(() => '?').join(',')},?,?,?)`;
  for (let i = 0; i < list.length; i += 40) {
    await adapter.batch(
      list.slice(i, i + 40).map((g) => ({
        sql,
        params: [...FIELDS.map((f) => (f === 'tgdb_id' ? g[f] ?? null : g[f] ?? '')), g.cover_url || '', g.created_at || ts, ts],
      }))
    );
  }
  return list.length;
}

export const pendingCovers = () => adapter.query(`SELECT id,title,cover_url FROM games WHERE has_cover=0 AND cover_url<>'' ORDER BY id`);

export async function setCover(id, data) {
  await adapter.run('INSERT INTO covers(game_id,data) VALUES(?,?) ON CONFLICT(game_id) DO UPDATE SET data=excluded.data', [id, data]);
  await adapter.run('UPDATE games SET has_cover=1 WHERE id=?', [id]);
}

export async function deleteGame(id) {
  await adapter.run('DELETE FROM covers WHERE game_id=?', [id]);
  await adapter.run('DELETE FROM games WHERE id=?', [id]);
}

export async function getCover(id) {
  const r = await adapter.query('SELECT data FROM covers WHERE game_id=?', [id]);
  return r.length ? r[0].data : null;
}

/* ------------------------------------------------------------------ */
/* Volcado / restauración completa (usado por los respaldos)           */
/* ------------------------------------------------------------------ */
export async function dumpAll() {
  const platforms = await adapter.query('SELECT * FROM platforms ORDER BY sort,id');
  const games = await adapter.query('SELECT * FROM games ORDER BY id');
  const covers = await adapter.query('SELECT game_id,data FROM covers ORDER BY game_id');
  return { platforms, games, covers };
}

const PLATFORM_COLS = ['id', 'name', 'short', 'color', 'aliases', 'sort'];
const GAME_COLS = ['id', ...FIELDS, 'has_cover', 'cover_url', 'created_at', 'updated_at'];

async function writeAll({ platforms, games, covers }) {
  await adapter.batch([
    { sql: 'DELETE FROM covers' },
    { sql: 'DELETE FROM games' },
    { sql: 'DELETE FROM platforms' },
  ]);
  const ins = (table, cols, rows) =>
    rows.map((r) => ({
      sql: `INSERT INTO ${table}(${cols.join(',')}) VALUES(${cols.map(() => '?').join(',')})`,
      params: cols.map((c) => r[c] ?? (c === 'tgdb_id' ? null : c === 'has_cover' || c === 'id' || c === 'sort' || c === 'platform_id' ? 0 : '')),
    }));
  await adapter.batch(ins('platforms', PLATFORM_COLS, platforms));
  await adapter.batch(ins('games', GAME_COLS, games));
  for (let i = 0; i < covers.length; i += 25) {
    await adapter.batch(ins('covers', ['game_id', 'data'], covers.slice(i, i + 25)));
  }
}

export async function replaceAll(data) {
  const previous = await dumpAll();
  try {
    await writeAll(data);
  } catch (e) {
    try {
      await writeAll(previous);
    } catch {
      /* si también falla, se informa el error original */
    }
    throw e;
  }
}

export async function dbStats() {
  const n = (await adapter.query('SELECT COUNT(*) AS n FROM games'))[0].n;
  const p = (await adapter.query(`SELECT COUNT(*) AS n FROM games WHERE medium='physical'`))[0].n;
  const c = (await adapter.query('SELECT COUNT(*) AS n FROM covers'))[0].n;
  return { total: n, physical: p, digital: n - p, covers: c, engine: adapter.kind };
}
