import { auth } from '../firebase';
import type { ProxyResponse } from '../types';

export interface PreparedHttpPayload {
  method: string;
  url: string;
  headers: Record<string, string>;
  body: unknown;
}

/**
 * Executes an HTTP request via Veridian's server proxy when permitted (self-hosted or demo/mock endpoints).
 * When running on the hosted public demo where external server proxying is disabled (403 DEMO_DIRECT_ONLY),
 * transparently falls back to direct browser fetch() so third-party traffic originates solely from the user's browser.
 */
export async function executeViaProxyOrBrowser(payload: PreparedHttpPayload): Promise<ProxyResponse> {
  const proxyHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
  if (auth.currentUser) {
    const idToken = await auth.currentUser.getIdToken().catch(() => null);
    if (idToken) proxyHeaders['Authorization'] = `Bearer ${idToken}`;
  }

  const proxyRes = await fetch('/api/proxy', {
    method: 'POST',
    headers: proxyHeaders,
    body: JSON.stringify({
      method: payload.method,
      url: payload.url,
      headers: payload.headers,
      body: payload.body,
    }),
  });

  const data = await proxyRes.json().catch(() => ({}));

  // Hosted demo disables third-party server proxying -> run directly from user's own browser
  if (proxyRes.status === 403 && data?.code === 'DEMO_DIRECT_ONLY') {
    return executeDirectBrowserFetch(payload);
  }

  if (!proxyRes.ok) {
    return {
      status: 0,
      statusText: 'Proxy Error',
      headers: {},
      cookies: [],
      body: '',
      sizeBytes: 0,
      durationMs: Number(data?.durationMs || 0),
      error: data?.error || `HTTP ${proxyRes.status}`,
    };
  }

  return data as ProxyResponse;
}

async function executeDirectBrowserFetch(payload: PreparedHttpPayload): Promise<ProxyResponse> {
  const startedAt = performance.now();
  const upperMethod = String(payload.method || 'GET').toUpperCase();
  const cleanHeaders: Record<string, string> = {};
  for (const [k, v] of Object.entries(payload.headers || {})) {
    const lk = k.toLowerCase();
    if (!['host', 'content-length', 'connection', 'user-agent', 'origin', 'referer'].includes(lk)) {
      cleanHeaders[k] = String(v);
    }
  }

  let fetchBody: BodyInit | undefined = undefined;
  if (!['GET', 'HEAD'].includes(upperMethod) && payload.body !== undefined && payload.body !== null) {
    const maybeForm = payload.body as { __formData?: boolean; fields?: Array<{ key: string; value: string }> };
    if (typeof payload.body === 'object' && maybeForm.__formData && Array.isArray(maybeForm.fields)) {
      const fd = new FormData();
      for (const f of maybeForm.fields) fd.append(f.key, f.value ?? '');
      fetchBody = fd;
      for (const k of Object.keys(cleanHeaders)) {
        if (k.toLowerCase() === 'content-type') delete cleanHeaders[k];
      }
    } else {
      fetchBody = typeof payload.body === 'string' ? payload.body : JSON.stringify(payload.body);
    }
  }

  try {
    const res = await fetch(payload.url, {
      method: upperMethod,
      headers: cleanHeaders,
      body: fetchBody,
      mode: 'cors',
    });
    const ttfbMs = Math.round(performance.now() - startedAt);
    const bodyText = await res.text();
    const totalMs = Math.round(performance.now() - startedAt);
    const respHeaders: Record<string, string> = { 'x-veridian-transport': 'browser-direct' };
    res.headers.forEach((v, k) => {
      respHeaders[k] = v;
    });

    return {
      status: res.status,
      statusText: res.statusText,
      headers: respHeaders,
      cookies: [],
      body: bodyText,
      isBinary: false,
      contentType: respHeaders['content-type'] || '',
      sizeBytes: new TextEncoder().encode(bodyText).byteLength,
      durationMs: totalMs,
      timing: { ttfbMs, downloadMs: Math.max(0, totalMs - ttfbMs), totalMs },
      finalUrl: res.url,
    };
  } catch (err) {
    const totalMs = Math.round(performance.now() - startedAt);
    const rawMsg = err instanceof Error ? err.message : String(err);
    return {
      status: 0,
      statusText: 'Direct Browser Fetch Blocked',
      headers: {},
      cookies: [],
      body: '',
      sizeBytes: 0,
      durationMs: totalMs,
      error: `${rawMsg}. Hosted demo sends external URLs directly from your browser (zero server egress). If the target API blocks browser CORS, try a CORS-enabled API (e.g. https://api.github.com/users/octocat) or self-host Veridian locally with "npm start" for CORS-free proxying.`,
    };
  }
}
