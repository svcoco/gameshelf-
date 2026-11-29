import { Capacitor, CapacitorHttp } from '@capacitor/core';

// HTTP unificado. En Android usa el cliente nativo (sin CORS); en navegador (solo desarrollo) usa fetch.
// Devuelve { status, data, ok }.  data es objeto si la respuesta es JSON; texto en otro caso.
// responseType: 'json' | 'text' | 'blob' (blob => base64 sin prefijo)
export async function http({ method = 'GET', url, headers = {}, params, data, responseType = 'json', timeout = 30000 }) {
  if (Capacitor.isNativePlatform()) {
    const r = await CapacitorHttp.request({
      method,
      url,
      headers,
      params,
      data,
      responseType: responseType === 'blob' ? 'blob' : 'text',
      connectTimeout: timeout,
      readTimeout: timeout * 2,
    });
    let body = r.data;
    if (responseType === 'json' && typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch {
        /* se deja como texto */
      }
    }
    return { status: r.status, data: body, ok: r.status >= 200 && r.status < 300 };
  }

  let u = url;
  if (params) {
    const q = new URLSearchParams(params).toString();
    u += (u.includes('?') ? '&' : '?') + q;
  }
  const h = { ...headers };
  let body = data;
  const ct = Object.entries(h).find(([k]) => k.toLowerCase() === 'content-type')?.[1] || '';
  if (data && typeof data === 'object' && ct.includes('application/x-www-form-urlencoded')) {
    body = new URLSearchParams(data).toString();
  } else if (data && typeof data === 'object') {
    body = JSON.stringify(data);
  }
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeout * 2);
  try {
    const res = await fetch(u, { method, headers: h, body: method === 'GET' ? undefined : body, signal: ctl.signal });
    let out;
    if (responseType === 'blob') {
      const buf = new Uint8Array(await res.arrayBuffer());
      let s = '';
      for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
      out = btoa(s);
    } else {
      const text = await res.text();
      out = text;
      if (responseType === 'json' || (res.headers.get('content-type') || '').includes('json')) {
        try {
          out = JSON.parse(text);
        } catch {
          /* texto */
        }
      }
    }
    return { status: res.status, data: out, ok: res.ok };
  } finally {
    clearTimeout(timer);
  }
}

export class OfflineError extends Error {
  constructor(msg = 'Sin conexión a internet') {
    super(msg);
    this.name = 'OfflineError';
  }
}

export function friendlyNetError(e) {
  const m = String(e?.message || e);
  if (/network|failed to fetch|unable to resolve|timeout|timed out|connect|offline/i.test(m)) return 'Sin conexión a internet';
  return m;
}
