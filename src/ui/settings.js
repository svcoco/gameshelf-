import { Capacitor } from '@capacitor/core';
import { Browser } from '@capacitor/browser';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { esc, fmtBytes, fmtDateTime, textColorFor } from '../lib/util.js';
import { getSetting, setSetting, dbStats, platformGameCount, deletePlatform, pendingCovers } from '../lib/db.js';
import { TGDB_KEY_URL } from '../lib/tgdb.js';
import { buildBackup, backupFileName, validateBackup, restoreBackup, parseBackupText } from '../lib/backup.js';
import * as drive from '../lib/gdrive.js';
import { friendlyNetError } from '../lib/net.js';
import { pushLayer, closeLayer, html } from './layers.js';
import { toast, confirmDialog, bottomSheet } from './dialogs.js';
import { openPlatformEditor } from './form.js';
import { startCsvImport, runCoverDownload } from './importCsv.js';
import { icon } from './icons.js';

export const APP_VERSION = '1.1.0';

export async function openExternal(url) {
  if (Capacitor.isNativePlatform()) await Browser.open({ url });
  else window.open(url, '_blank', 'noopener');
}

export async function openSettings({ getPlatformsFn, onDataChanged }) {
  const el = html(`<div class="page settings-page"><header class="pagebar">
      <button class="iconbtn" data-act="back" aria-label="Volver">${icon('back')}</button><h1>Ajustes</h1><span style="width:44px"></span></header>
      <div class="page-body stack gap" data-body></div></div>`);
  const body = el.querySelector('[data-body]');
  const layer = pushLayer(el);
  let busy = false;

  async function paint() {
    const [stats, platforms, tgKey, clientId, clientSecret, connected, lastBackup, pending] = await Promise.all([
      dbStats(),
      getPlatformsFn(),
      getSetting('tgdb_api_key', ''),
      getSetting('gd_client_id', ''),
      getSetting('gd_client_secret', ''),
      drive.isConnected(),
      getSetting('gd_last_backup', ''),
      pendingCovers(),
    ]);
    const counts = await Promise.all(platforms.map((p) => platformGameCount(p.id)));

    body.innerHTML = `
    <section class="card">
      <h2>Mi colección</h2>
      <div class="statrow"><div><b>${stats.total}</b><span>juegos</span></div><div><b>${stats.physical}</b><span>físicos</span></div><div><b>${stats.digital}</b><span>digitales</span></div><div><b>${stats.covers}</b><span>portadas</span></div></div>
      <p class="hint">Todo se guarda en una base SQLite dentro del teléfono y funciona sin internet.</p>
    </section>

    <section class="card">
      <h2>Respaldo en Google Drive</h2>
      ${
        connected
          ? `<p class="okline">${icon('check', 16)} Cuenta conectada <span data-acct></span></p>
             <p class="hint">${lastBackup ? `Último respaldo: ${esc(fmtDateTime(lastBackup))}` : 'Aún no has hecho un respaldo.'} Se guardan en la carpeta “Game-shelf” de tu Drive (se conservan los 10 más recientes).</p>
             <div class="btnrow"><button class="btn primary" data-act="gd-backup">${icon('upload', 18)} Respaldar ahora</button>
             <button class="btn ghost" data-act="gd-restore">${icon('download', 18)} Restaurar…</button></div>
             <button class="btn danger-ghost sm" data-act="gd-disconnect">Desconectar cuenta</button>`
          : `<p class="hint">Conecta tu cuenta para guardar copias de seguridad de la colección (con portadas) en tu propio Google Drive.</p>
             <label class="field"><span>Client ID</span><input data-k="gd_client_id" value="${esc(clientId)}" placeholder="123456-abc.apps.googleusercontent.com" autocapitalize="off" spellcheck="false"></label>
             <label class="field"><span>Client secret</span><input data-k="gd_client_secret" value="${esc(clientSecret)}" placeholder="GOCSPX-…" autocapitalize="off" spellcheck="false"></label>
             <button class="btn primary block" data-act="gd-connect">${icon('cloud', 18)} Conectar con Google</button>
             <details class="how"><summary>¿Cómo obtengo el Client ID? (una sola vez)</summary><ol>
               <li>Entra a <b>console.cloud.google.com</b> y crea un proyecto.</li>
               <li><b>APIs y servicios → Biblioteca</b>: activa <b>Google Drive API</b>.</li>
               <li><b>Pantalla de consentimiento OAuth</b>: tipo Externo, agrega tu correo y <b>publica la app</b> (así la sesión no caduca a los 7 días).</li>
               <li><b>Credenciales → Crear credenciales → ID de cliente OAuth</b>, tipo <b>“Televisores y dispositivos de entrada limitada”</b>.</li>
               <li>Copia el Client ID y el Client secret aquí. La app solo pide el permiso <i>drive.file</i> (únicamente ve los archivos que ella misma crea).</li></ol></details>`
      }
    </section>

    <section class="card">
      <h2>Importar desde CSV</h2>
      <p class="hint">Trae tu inventario desde un archivo .csv (columnas como name, platform, region, genres, developers, publishers, image_url_medium…). Las plataformas nuevas se crean solas.</p>
      <button class="btn primary block" data-act="csv-pick">${icon('download', 18)} Elegir archivo CSV</button>
      ${pending.length ? `<button class="btn ghost block" data-act="csv-covers">${icon('image', 18)} Descargar portadas pendientes (${pending.length})</button>` : ''}
      <input type="file" accept=".csv,text/csv,text/*,application/vnd.ms-excel,application/octet-stream" hidden data-csv>
    </section>

    <section class="card">
      <h2>Respaldo en archivo</h2>
      <p class="hint">Alternativa sin cuenta de Google: guarda o comparte un archivo .json con toda tu colección.</p>
      <div class="btnrow"><button class="btn ghost" data-act="file-export">${icon('upload', 18)} Exportar</button>
      <button class="btn ghost" data-act="file-import">${icon('download', 18)} Importar</button></div>
      <input type="file" accept=".json,application/json" hidden data-import>
    </section>

    <section class="card">
      <h2>TheGamesDB</h2>
      <p class="hint">Para traer portada y datos de un juego. Necesita internet solo al buscar.</p>
      <label class="field"><span>API key</span><input data-k="tgdb_api_key" value="${esc(tgKey)}" placeholder="Pega tu API key" autocapitalize="off" spellcheck="false"></label>
      <div class="btnrow"><button class="btn primary" data-act="save-tgdb">Guardar</button>
      <button class="btn ghost" data-act="tgdb-help">${icon('link', 16)} Obtener key</button></div>
    </section>

    <section class="card">
      <h2>Plataformas</h2>
      <ul class="platlist">${platforms
        .map(
          (p, i) => `<li><span class="dot" style="--c:${esc(p.color)};--fg:${textColorFor(p.color)}">${esc(p.short)}</span>
            <span class="pn">${esc(p.name)}<i>${counts[i]} juego${counts[i] === 1 ? '' : 's'}</i></span>
            <button class="iconbtn sm" data-act="plat-edit" data-id="${p.id}" aria-label="Editar">${icon('edit', 16)}</button>
            <button class="iconbtn sm" data-act="plat-del" data-id="${p.id}" aria-label="Eliminar">${icon('trash', 16)}</button></li>`
        )
        .join('')}</ul>
      <button class="btn ghost block" data-act="plat-add">${icon('plus', 18)} Agregar plataforma</button>
    </section>

    <section class="card"><h2>Acerca de</h2><p class="hint">Game-shelf ${APP_VERSION} · ${esc(stats.engine)}</p></section>`;

    if (connected) {
      drive.accountInfo().then((u) => {
        const s = body.querySelector('[data-acct]');
        if (s && u) s.textContent = `· ${u.emailAddress || u.displayName}`;
      });
    }
  }

  const saveInputs = async () => {
    for (const i of body.querySelectorAll('input[data-k]')) await setSetting(i.dataset.k, i.value.trim());
  };

  async function guard(fn) {
    if (busy) return;
    busy = true;
    try {
      await fn();
    } catch (e) {
      toast(friendlyNetError(e), 'error');
    } finally {
      busy = false;
    }
  }

  async function connectFlow() {
    await saveInputs();
    const flow = await drive.startDeviceFlow();
    const signal = { cancelled: false };
    const sh = bottomSheet({
      title: 'Conectar con Google',
      onClose: () => (signal.cancelled = true),
      body: `<div class="stack center-text">
        <p>1. Abre esta página e inicia sesión con tu cuenta de Google:</p>
        <button class="btn ghost block" data-open>${icon('link', 16)} ${esc(flow.verification_url)}</button>
        <p>2. Escribe este código:</p>
        <div class="usercode" data-code>${esc(flow.user_code)}</div>
        <button class="btn ghost sm" data-copy>${icon('copy', 16)} Copiar código</button>
        <p class="hint"><span class="spin"></span> Esperando la autorización…</p></div>`,
    });
    sh.body.querySelector('[data-open]').onclick = () => openExternal(flow.verification_url);
    sh.body.querySelector('[data-copy]').onclick = async () => {
      try {
        await navigator.clipboard.writeText(flow.user_code);
        toast('Código copiado');
      } catch {
        toast('No se pudo copiar', 'error');
      }
    };
    try {
      const ok = await drive.pollDeviceFlow(flow, signal);
      if (ok) {
        sh.close();
        toast('Cuenta de Google conectada');
        await paint();
      }
    } catch (e) {
      sh.close();
      toast(e.message, 'error');
    }
  }

  async function restoreFromData(obj, label) {
    const info = validateBackup(obj);
    const ok = await confirmDialog({
      title: 'Restaurar respaldo',
      message: `Se <b>reemplazará toda tu colección actual</b> por el respaldo ${esc(label)}: ${info.games} juegos, ${info.platforms} plataformas, ${info.covers} portadas.`,
      confirmText: 'Reemplazar',
      danger: true,
    });
    if (!ok) return;
    await restoreBackup(obj);
    await onDataChanged();
    await paint();
    toast('Colección restaurada');
  }

  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const act = b.dataset.act;
    if (act === 'back') return closeLayer(layer);

    if (act === 'save-tgdb') return guard(async () => { await saveInputs(); toast('API key guardada'); });
    if (act === 'tgdb-help') return openExternal(TGDB_KEY_URL);

    if (act === 'gd-connect') return guard(connectFlow);
    if (act === 'gd-disconnect') {
      if (await confirmDialog({ title: 'Desconectar', message: 'Tus respaldos seguirán en Drive; solo se olvida la sesión en este teléfono.', confirmText: 'Desconectar' })) {
        await drive.disconnect();
        await paint();
      }
      return;
    }
    if (act === 'gd-backup')
      return guard(async () => {
        b.disabled = true;
        toast('Subiendo respaldo…');
        const r = await drive.uploadBackup();
        toast(`Respaldo listo (${r.games} juegos)`);
        await paint();
      });
    if (act === 'gd-restore')
      return guard(async () => {
        const list = await drive.listBackups();
        if (!list.length) return toast('No hay respaldos en tu Drive', 'error');
        const sh = bottomSheet({
          title: 'Elige un respaldo',
          tall: true,
          body: `<div class="results">${list
            .map(
              (f) => `<button class="result" data-id="${esc(f.id)}" data-label="${esc(fmtDateTime(f.createdTime))}"><span class="rtxt"><b>${esc(fmtDateTime(f.createdTime))}</b><i>${esc(f.name)} · ${fmtBytes(f.size)}</i></span></button>`
            )
            .join('')}</div>`,
        });
        sh.body.addEventListener('click', (ev) => {
          const r = ev.target.closest('.result');
          if (!r) return;
          sh.close();
          guard(async () => {
            toast('Descargando respaldo…');
            const obj = await drive.downloadBackup(r.dataset.id);
            await restoreFromData(obj, `del ${r.dataset.label}`);
          });
        });
      });

    if (act === 'file-export')
      return guard(async () => {
        const json = JSON.stringify(await buildBackup());
        const name = backupFileName();
        if (Capacitor.isNativePlatform()) {
          const f = await Filesystem.writeFile({ path: name, data: json, directory: Directory.Cache, encoding: Encoding.UTF8 });
          await Share.share({ title: 'Respaldo Game-shelf', dialogTitle: 'Guardar respaldo', url: f.uri });
        } else {
          const a = document.createElement('a');
          a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
          a.download = name;
          a.click();
        }
      });
    if (act === 'file-import') return body.querySelector('[data-import]').click();
    if (act === 'csv-pick') return body.querySelector('[data-csv]').click();
    if (act === 'csv-covers') return runCoverDownload(csvCtx);

    if (act === 'plat-add') {
      if (await openPlatformEditor()) { await onDataChanged(); await paint(); }
    }
    if (act === 'plat-edit') {
      const p = (await getPlatformsFn()).find((x) => x.id === Number(b.dataset.id));
      if (await openPlatformEditor(p)) { await onDataChanged(); await paint(); }
    }
    if (act === 'plat-del') {
      const id = Number(b.dataset.id);
      const n = await platformGameCount(id);
      if (n) return toast(`Tiene ${n} juego(s). Cambia o elimina esos juegos primero.`, 'error');
      if (await confirmDialog({ title: 'Eliminar plataforma', message: '¿Quitar esta plataforma de la lista?', confirmText: 'Eliminar', danger: true })) {
        await deletePlatform(id);
        await onDataChanged();
        await paint();
      }
    }
  });

  const csvCtx = { getPlatformsFn, onDataChanged: async () => { await onDataChanged(); await paint(); } };

  el.addEventListener('change', (e) => {
    if (e.target.matches('[data-csv]')) {
      const f = e.target.files?.[0];
      e.target.value = '';
      if (f) startCsvImport(f, csvCtx);
      return;
    }
    if (!e.target.matches('[data-import]')) return;
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    guard(async () => {
      const obj = parseBackupText(await file.text());
      await restoreFromData(obj, `“${file.name}”`);
    });
  });

  await paint();
}
