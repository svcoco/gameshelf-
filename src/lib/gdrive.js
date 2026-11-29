import { http } from './net.js';
import { getSetting, setSetting } from './db.js';
import { buildBackup, backupFileName, parseBackupText } from './backup.js';

// Autorización "dispositivos de entrada limitada" (OAuth device flow): no necesita SHA-1, redirecciones
// ni plugins nativos; el usuario escribe un código en google.com/device.
const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const DEVICE_URL = 'https://oauth2.googleapis.com/device/code';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const DRIVE = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
const FOLDER_NAME = 'Game-shelf';
const KEEP = 10;

const form = { 'Content-Type': 'application/x-www-form-urlencoded' };

export async function getCredentials() {
  return {
    clientId: (await getSetting('gd_client_id', '')).trim(),
    clientSecret: (await getSetting('gd_client_secret', '')).trim(),
  };
}
export async function isConnected() {
  return !!(await getSetting('gd_refresh_token', ''));
}

export async function startDeviceFlow() {
  const { clientId } = await getCredentials();
  if (!clientId) throw new Error('Falta el Client ID de Google (Ajustes → Respaldo en Google Drive)');
  const r = await http({ method: 'POST', url: DEVICE_URL, headers: form, data: { client_id: clientId, scope: SCOPE } });
  if (!r.ok) throw new Error(googleError(r, 'No se pudo iniciar la autorización'));
  return r.data; // { device_code, user_code, verification_url, expires_in, interval }
}

// Espera a que el usuario apruebe. `signal.cancelled = true` cancela el sondeo.
export async function pollDeviceFlow(flow, signal = {}) {
  const { clientId, clientSecret } = await getCredentials();
  let interval = Math.max(3, flow.interval || 5);
  const deadline = Date.now() + (flow.expires_in || 600) * 1000;
  while (Date.now() < deadline && !signal.cancelled) {
    await new Promise((r) => setTimeout(r, interval * 1000));
    if (signal.cancelled) break;
    const r = await http({
      method: 'POST',
      url: TOKEN_URL,
      headers: form,
      data: {
        client_id: clientId,
        client_secret: clientSecret,
        device_code: flow.device_code,
        grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
      },
    });
    const d = r.data || {};
    if (r.ok && d.access_token) {
      await saveTokens(d);
      return true;
    }
    if (d.error === 'authorization_pending') continue;
    if (d.error === 'slow_down') {
      interval += 5;
      continue;
    }
    if (d.error === 'access_denied') throw new Error('Autorización rechazada');
    if (d.error === 'expired_token') throw new Error('El código expiró, intenta de nuevo');
    throw new Error(googleError(r, 'Error de autorización'));
  }
  if (signal.cancelled) return false;
  throw new Error('El código expiró, intenta de nuevo');
}

async function saveTokens(d) {
  if (d.refresh_token) await setSetting('gd_refresh_token', d.refresh_token);
  await setSetting('gd_access_token', d.access_token);
  await setSetting('gd_expiry', String(Date.now() + (d.expires_in || 3600) * 1000));
}

async function accessToken() {
  const refresh = await getSetting('gd_refresh_token', '');
  if (!refresh) throw new Error('Google Drive no está conectado');
  const exp = Number(await getSetting('gd_expiry', '0'));
  const cur = await getSetting('gd_access_token', '');
  if (cur && Date.now() < exp - 60000) return cur;
  const { clientId, clientSecret } = await getCredentials();
  const r = await http({
    method: 'POST',
    url: TOKEN_URL,
    headers: form,
    data: { client_id: clientId, client_secret: clientSecret, refresh_token: refresh, grant_type: 'refresh_token' },
  });
  if (!r.ok || !r.data?.access_token) {
    if (r.data?.error === 'invalid_grant') {
      await disconnect();
      throw new Error('La sesión de Google expiró. Vuelve a conectar la cuenta.');
    }
    throw new Error(googleError(r, 'No se pudo renovar la sesión de Google'));
  }
  await saveTokens(r.data);
  return r.data.access_token;
}

export async function disconnect() {
  for (const k of ['gd_refresh_token', 'gd_access_token', 'gd_expiry', 'gd_folder_id']) await setSetting(k, '');
}

function googleError(r, fallback) {
  const d = r?.data;
  const msg = (typeof d === 'object' && (d?.error_description || d?.error?.message || (typeof d?.error === 'string' && d.error))) || '';
  return msg ? `${fallback}: ${msg}` : `${fallback} (${r?.status ?? '?'})`;
}

async function api(method, url, { params, data, headers = {}, responseType = 'json' } = {}) {
  const token = await accessToken();
  const r = await http({ method, url, params, data, responseType, timeout: 60000, headers: { Authorization: `Bearer ${token}`, ...headers } });
  if (r.status === 401) {
    await setSetting('gd_expiry', '0');
  }
  return r;
}

async function ensureFolder() {
  const cached = await getSetting('gd_folder_id', '');
  if (cached) {
    const r = await api('GET', `${DRIVE}/files/${cached}`, { params: { fields: 'id,trashed' } });
    if (r.ok && !r.data?.trashed) return cached;
  }
  const q = `name = '${FOLDER_NAME}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`;
  const f = await api('GET', `${DRIVE}/files`, { params: { q, fields: 'files(id,name)', pageSize: '1' } });
  if (!f.ok) throw new Error(googleError(f, 'No se pudo consultar Google Drive'));
  let id = f.data?.files?.[0]?.id;
  if (!id) {
    const c = await api('POST', `${DRIVE}/files`, {
      params: { fields: 'id' },
      headers: { 'Content-Type': 'application/json' },
      data: { name: FOLDER_NAME, mimeType: 'application/vnd.google-apps.folder' },
    });
    if (!c.ok) throw new Error(googleError(c, 'No se pudo crear la carpeta en Google Drive'));
    id = c.data.id;
  }
  await setSetting('gd_folder_id', id);
  return id;
}

export async function accountInfo() {
  try {
    const r = await api('GET', `${DRIVE}/about`, { params: { fields: 'user(emailAddress,displayName)' } });
    return r.ok ? r.data?.user || null : null;
  } catch {
    return null;
  }
}

export async function listBackups() {
  const folder = await ensureFolder();
  const r = await api('GET', `${DRIVE}/files`, {
    params: {
      q: `'${folder}' in parents and trashed = false and name contains 'game-shelf-backup'`,
      orderBy: 'createdTime desc',
      fields: 'files(id,name,createdTime,size)',
      pageSize: '30',
    },
  });
  if (!r.ok) throw new Error(googleError(r, 'No se pudieron listar los respaldos'));
  return r.data?.files || [];
}

export async function uploadBackup() {
  const backup = await buildBackup();
  const body = JSON.stringify(backup);
  const folder = await ensureFolder();
  const boundary = 'gs' + Math.random().toString(36).slice(2) + Date.now();
  const meta = JSON.stringify({ name: backupFileName(), parents: [folder], mimeType: 'application/json' });
  const multipart =
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n` +
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${body}\r\n--${boundary}--`;
  const r = await api('POST', UPLOAD, {
    params: { uploadType: 'multipart', fields: 'id,name,createdTime,size' },
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    data: multipart,
  });
  if (!r.ok) throw new Error(googleError(r, 'No se pudo subir el respaldo'));
  await setSetting('gd_last_backup', new Date().toISOString());
  // Conserva solo los últimos KEEP respaldos.
  try {
    const all = await listBackups();
    for (const old of all.slice(KEEP)) await api('DELETE', `${DRIVE}/files/${old.id}`);
  } catch {
    /* la limpieza es opcional */
  }
  return { ...r.data, games: backup.games.length };
}

export async function downloadBackup(fileId) {
  const r = await api('GET', `${DRIVE}/files/${fileId}`, { params: { alt: 'media' }, responseType: 'text' });
  if (!r.ok) throw new Error(googleError(r, 'No se pudo descargar el respaldo'));
  return parseBackupText(r.data);
}
