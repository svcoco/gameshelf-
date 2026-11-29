import { dumpAll, replaceAll } from './db.js';
import { nowIso, stamp } from './util.js';

export const BACKUP_FORMAT = 'game-shelf-backup';

export async function buildBackup() {
  const d = await dumpAll();
  return { format: BACKUP_FORMAT, version: 1, exportedAt: nowIso(), ...d };
}

export function backupFileName() {
  return `game-shelf-backup-${stamp()}.json`;
}

export function validateBackup(o) {
  if (!o || typeof o !== 'object') throw new Error('El archivo no es un respaldo válido');
  if (o.format !== BACKUP_FORMAT) throw new Error('El archivo no es un respaldo de Game-shelf');
  if (!Array.isArray(o.platforms) || !Array.isArray(o.games) || !Array.isArray(o.covers)) throw new Error('Respaldo incompleto o dañado');
  const pids = new Set(o.platforms.map((p) => p.id));
  for (const g of o.games) {
    if (!g.title || !pids.has(g.platform_id)) throw new Error('Respaldo inconsistente (juegos sin plataforma)');
  }
  return { games: o.games.length, platforms: o.platforms.length, covers: o.covers.length, exportedAt: o.exportedAt };
}

export async function restoreBackup(o) {
  validateBackup(o);
  await replaceAll(o);
}

export function parseBackupText(text) {
  try {
    return typeof text === 'string' ? JSON.parse(text) : text;
  } catch {
    throw new Error('El archivo no es un JSON válido');
  }
}
