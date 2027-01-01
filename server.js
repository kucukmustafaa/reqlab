/**
 * ReqLab Backend Server (Node.js + Express + Firebase Admin SDK)
 *
 * Features:
 *  - CORS-free server-side HTTP/GraphQL proxy (/api/proxy) with SSRF protection & timing breakdown
 *  - Real-time Server-Sent Events proxy (/api/sse-proxy)
 *  - Live Hosted Mock Server engine (/mock/:slug/*) backed by Firestore
 *  - Authenticated API Monitor runner (/api/monitors/run) writing server-owned monitor_runs to Firestore
 *  - Built-in interactive Demo API (/api/demo/*) for instant out-of-the-box testing
 *  - Static SPA hosting from ./dist
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { initializeApp as initAdminApp, getApps as getAdminApps } from 'firebase-admin/app';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';
import { getFirestore as getAdminFirestore, FieldValue } from 'firebase-admin/firestore';
import {
  mergeVariables,
  prepareRequestPayload,
  flattenCollectionItems,
} from './shared/engine.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8'));

let firebaseConfig = {};
try {
  firebaseConfig = JSON.parse(fs.readFileSync(path.join(__dirname, 'firebase-applet-config.json'), 'utf8'));
} catch {
  firebaseConfig = {};
}

// Initialize Firebase Admin SDK cleanly for server-side ID token verification and Firestore access
let adminApp = null;
let adminAuth = null;
let adminDb = null;

if (firebaseConfig.projectId) {
  try {
    adminApp = getAdminApps().length > 0
      ? getAdminApps()[0]
      : initAdminApp({ projectId: firebaseConfig.projectId });
    adminAuth = getAdminAuth(adminApp);
    adminDb = firebaseConfig.firestoreDatabaseId
      ? getAdminFirestore(adminApp, firebaseConfig.firestoreDatabaseId)
      : getAdminFirestore(adminApp);
  } catch (err) {
    console.warn('[ReqLab] Admin SDK initialization deferred:', err instanceof Error ? err.message : err);
  }
}

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');
    if (process.env.K_SERVICE) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });
  app.use(express.json({ limit: '5mb' }));
  app.use(express.text({ limit: '5mb', type: ['text/*', 'application/xml'] }));
  app.use(express.urlencoded({ extended: true, limit: '5mb' }));

  // SSRF Guard: block cloud metadata & private link-local endpoints while allowing public URLs & self-hosted /api/demo or /mock
  function validateTargetUrl(rawUrl, selfOrigin) {
    let resolved = rawUrl;
    if (resolved.startsWith('/')) {
      resolved = `${selfOrigin}${resolved}`;
    }
    let parsed;
    try {
      parsed = new URL(resolved);
    } catch {
      throw new Error('Invalid target URL');
    }
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      throw new Error(`Unsupported protocol: ${parsed.protocol}`);
    }
    const host = parsed.hostname.toLowerCase();
    const blockedHosts = new Set([
      'metadata.google.internal',
      'metadata',
      '169.254.169.254',
      'fd00:ec2::254',
      '0.0.0.0',
    ]);
    if (blockedHosts.has(host) || host.startsWith('169.254.')) {
      throw new Error('Access to cloud metadata or link-local addresses is blocked');
    }
    return parsed.toString();
  }

  function logSecurityEvent(securityType, req, details = {}) {
    if (process.env.NODE_ENV === 'test') return;
    const ip = String(req?.headers?.['x-forwarded-for'] || req?.ip || 'unknown').split(',')[0].trim();
    const severity = securityType === 'DEMO_EGRESS_BLOCKED' ? 'NOTICE' : 'WARNING';
    console.log(
      JSON.stringify({
        severity,
        event: 'SECURITY_EVENT',
        securityType,
        service: 'reqlab',
        ip,
        method: req?.method || '',
        path: req?.path || '',
        userAgent: String(req?.headers?.['user-agent'] || '').slice(0, 160),
        ...details,
        timestamp: new Date().toISOString(),
      })
    );
  }

  // Verify Firebase ID Token middleware for authenticated backend routes
  async function requireAuth(req, res, next) {
    if (!adminAuth) {
      return res.status(503).json({ error: 'Authentication service not configured on server' });
    }
    const header = req.headers.authorization || '';
    const match = header.match(/^Bearer\s+(.+)$/i);
    if (!match) {
      logSecurityEvent('AUTH_TOKEN_MISSING', req, { reason: 'Missing Authorization Bearer header' });
      return res.status(401).json({ error: 'Missing Authorization Bearer token' });
    }
    try {
      const decoded = await adminAuth.verifyIdToken(match[1]);
      req.uid = decoded.uid;
      req.userEmail = decoded.email || null;
      return next();
    } catch {
      logSecurityEvent('AUTH_TOKEN_REJECTED', req, { reason: 'Invalid or expired Firebase ID token' });
      return res.status(401).json({ error: 'Invalid or expired authentication token' });
    }
  }

  // Hosted Cloud Run demo runs with zero third-party egress unless ALLOW_EXTERNAL_PROXY=true is explicitly set by self-hosters
  function isHostedDemoMode() {
    return Boolean((process.env.K_SERVICE && process.env.ALLOW_EXTERNAL_PROXY !== 'true') || process.env.DEMO_PROXY_SELF_ONLY === 'true');
  }

  // 1. Health & version endpoint
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      name: 'ReqLab',
      version: pkg.version,
      demoMode: isHostedDemoMode(),
      timestamp: new Date().toISOString(),
    });
  });

  // Simple per-IP rate limiter for /api/proxy (active on Cloud Run or when RATE_LIMIT_MAX is set)
  const proxyBuckets = new Map();
  function checkProxyRateLimit(req) {
    const limit = Number(process.env.RATE_LIMIT_MAX || (process.env.K_SERVICE ? 60 : 0));
    if (!limit || limit <= 0) return true;
    const ip = String(req.headers['x-forwarded-for'] || req.ip || 'unknown').split(',')[0].trim();
    const now = Date.now();
    const windowMs = 60_000;
    const entry = proxyBuckets.get(ip) || { count: 0, resetAt: now + windowMs };
    if (now > entry.resetAt) {
      entry.count = 0;
      entry.resetAt = now + windowMs;
    }
    entry.count += 1;
    proxyBuckets.set(ip, entry);
    if (proxyBuckets.size > 5000) proxyBuckets.clear();
    return entry.count <= limit;
  }

  function isSelfHostedDemoOrMock(targetUrl, req) {
    try {
      const parsed = new URL(targetUrl);
      const reqHost = String(req?.headers?.['x-forwarded-host'] || req?.headers?.host || '').split(':')[0].toLowerCase();
      const targetHost = parsed.hostname.toLowerCase();
      const isSelfHost =
        targetHost === '127.0.0.1' ||
        targetHost === 'localhost' ||
        (reqHost && targetHost === reqHost);
      return isSelfHost && (parsed.pathname.startsWith('/api/demo/') || parsed.pathname === '/api/health' || parsed.pathname.startsWith('/mock/'));
    } catch {
      return false;
    }
  }

  // 2. Real Server-Side HTTP/GraphQL Proxy (SSRF protection, rate-limiting & zero-egress demo mode)
  app.post('/api/proxy', async (req, res) => {
    if (!checkProxyRateLimit(req)) {
      logSecurityEvent('RATE_LIMIT_EXCEEDED', req, { reason: 'Exceeded 60 proxy requests/min' });
      return res.status(429).json({ error: 'Rate limit exceeded (max 60 proxy requests/min). Please retry shortly.' });
    }

    const {
      method = 'GET',
      url,
      headers = {},
      body,
      timeoutMs = 30000,
      followRedirects = true,
    } = req.body || {};

    if (!url || typeof url !== 'string') {
      return res.status(400).json({ error: 'Target URL is required' });
    }

    const port = process.env.PORT || 8080;
    const selfOrigin = `http://127.0.0.1:${port}`;
    let targetUrl;
    try {
      targetUrl = validateTargetUrl(url, selfOrigin);
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Invalid URL';
      logSecurityEvent('SSRF_BLOCKED', req, { targetUrl: String(url).slice(0, 200), reason });
      return res.status(400).json({ error: reason });
    }

    // Zero-egress hosted demo mode: never proxy external third-party URLs from the shared demo server.
    // Client automatically falls back to direct browser fetch (user's own IP); self-hosted users get full proxy.
    if (isHostedDemoMode() && !isSelfHostedDemoOrMock(targetUrl, req)) {
      logSecurityEvent('DEMO_EGRESS_BLOCKED', req, { targetUrl: targetUrl.slice(0, 200) });
      return res.status(403).json({
        code: 'DEMO_DIRECT_ONLY',
        error: 'External server proxying is disabled on the public hosted demo. Requests to external hosts execute directly from your browser, or self-host ReqLab (`npm start`) for full CORS-free proxying.',
      });
    }

    const cleanHeaders = {};
    for (const [k, v] of Object.entries(headers || {})) {
      const lk = k.toLowerCase();
      if (!['host', 'content-length', 'connection'].includes(lk)) {
        cleanHeaders[k] = String(v);
      }
    }
    if (!Object.keys(cleanHeaders).some((k) => k.toLowerCase() === 'user-agent')) {
      cleanHeaders['User-Agent'] = `ReqLab/${pkg.version}`;
    }

    let fetchBody = undefined;
    const upperMethod = String(method).toUpperCase();
    if (!['GET', 'HEAD'].includes(upperMethod) && body !== undefined && body !== null) {
      if (typeof body === 'object' && body.__formData && Array.isArray(body.fields)) {
        const fd = new FormData();
        for (const f of body.fields) {
          fd.append(String(f.key), String(f.value ?? ''));
        }
        fetchBody = fd;
        for (const k of Object.keys(cleanHeaders)) {
          if (k.toLowerCase() === 'content-type') delete cleanHeaders[k];
        }
      } else {
        fetchBody = typeof body === 'string' ? body : JSON.stringify(body);
      }
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.min(Math.max(Number(timeoutMs) || 30000, 500), 60000));
    const startedAt = performance.now();

    try {
      const upstream = await fetch(targetUrl, {
        method: upperMethod,
        headers: cleanHeaders,
        body: fetchBody,
        redirect: followRedirects ? 'follow' : 'manual',
        signal: controller.signal,
      });

      const ttfbMs = Math.round(performance.now() - startedAt);
      const buffer = Buffer.from(await upstream.arrayBuffer());
      const totalMs = Math.round(performance.now() - startedAt);
      clearTimeout(timer);

      const respHeaders = {};
      upstream.headers.forEach((value, key) => {
        respHeaders[key] = value;
      });
      const setCookies = typeof upstream.headers.getSetCookie === 'function'
        ? upstream.headers.getSetCookie()
        : (respHeaders['set-cookie'] ? [respHeaders['set-cookie']] : []);

      const contentType = respHeaders['content-type'] || '';
      const isBinary = /^(image|audio|video|application\/octet-stream|application\/pdf)/i.test(contentType);

      return res.json({
        status: upstream.status,
        statusText: upstream.statusText,
        headers: respHeaders,
        cookies: setCookies,
        body: isBinary ? buffer.toString('base64') : buffer.toString('utf8'),
        isBinary,
        contentType,
        sizeBytes: buffer.byteLength,
        durationMs: totalMs,
        timing: {
          ttfbMs,
          downloadMs: Math.max(0, totalMs - ttfbMs),
          totalMs,
        },
        finalUrl: upstream.url,
      });
    } catch (err) {
      clearTimeout(timer);
      const totalMs = Math.round(performance.now() - startedAt);
      const message = err?.name === 'AbortError'
        ? `Request timed out after ${timeoutMs}ms`
        : (err instanceof Error ? err.message : String(err));
      return res.status(502).json({
        error: message,
        durationMs: totalMs,
      });
    }
  });

  // 3. Server-Sent Events (SSE) Stream Proxy
  app.get('/api/sse-proxy', async (req, res) => {
    const rawUrl = String(req.query.url || '');
    const port = process.env.PORT || 8080;
    let targetUrl;
    try {
      targetUrl = validateTargetUrl(rawUrl, `http://127.0.0.1:${port}`);
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Invalid SSE URL';
      logSecurityEvent('SSRF_BLOCKED', req, { targetUrl: rawUrl.slice(0, 200), reason });
      return res.status(400).json({ error: reason });
    }

    if (isHostedDemoMode() && !isSelfHostedDemoOrMock(targetUrl, req)) {
      logSecurityEvent('DEMO_EGRESS_BLOCKED', req, { targetUrl: targetUrl.slice(0, 200) });
      return res.status(403).json({
        code: 'DEMO_DIRECT_ONLY',
        error: 'External SSE proxying is disabled on the public hosted demo.',
      });
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const controller = new AbortController();
    req.on('close', () => controller.abort());

    try {
      const upstream = await fetch(targetUrl, {
        headers: { Accept: 'text/event-stream' },
        signal: controller.signal,
      });
      if (!upstream.ok || !upstream.body) {
        res.write(`event: error\ndata: ${JSON.stringify({ status: upstream.status, message: 'SSE upstream error' })}\n\n`);
        return res.end();
      }
      const reader = upstream.body.getReader();
      const decoder = new TextDecoder();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        res.write(decoder.decode(value, { stream: true }));
      }
      res.end();
    } catch {
      res.end();
    }
  });

  // 4. Live Hosted Mock Server Engine (/mock/:slug and /mock/:slug/*)
  async function handleMockRequest(req, res) {
    if (!adminDb) {
      return res.status(503).json({ error: 'Mock server storage unavailable' });
    }
    const slug = String(req.params.slug || '').toLowerCase();
    const restPath = '/' + (req.params[0] || '').replace(/^\/+/, '');

    try {
      const docRef = adminDb.collection('mock_servers').doc(slug);
      const doc = await docRef.get();

      if (!doc.exists) {
        return res.status(404).json({
          error: `Mock server "${slug}" not found`,
          hint: 'Create and activate a mock server with this slug in ReqLab.',
        });
      }

      const mock = doc.data();

      if (!mock.isActive) {
        return res.status(503).json({ error: `Mock server "${slug}" is paused` });
      }

      // If private mock server, verify caller is the owner
      if (!mock.isPublic) {
        const authHdr = req.headers.authorization || '';
        const tokenMatch = authHdr.match(/^Bearer\s+(.+)$/i);
        if (!tokenMatch || !adminAuth) {
          logSecurityEvent('AUTH_TOKEN_MISSING', req, { slug, reason: 'Private mock missing Bearer token' });
          return res.status(401).json({ error: 'This mock server is private. Supply a valid owner Bearer token.' });
        }
        try {
          const decoded = await adminAuth.verifyIdToken(tokenMatch[1]);
          if (decoded.uid !== mock.ownerId) {
            logSecurityEvent('PRIVATE_MOCK_FORBIDDEN', req, { slug, callerUid: decoded.uid });
            return res.status(403).json({ error: 'Forbidden: you do not own this private mock server.' });
          }
        } catch {
          logSecurityEvent('AUTH_TOKEN_REJECTED', req, { slug, reason: 'Invalid Bearer token on private mock' });
          return res.status(401).json({ error: 'Invalid Bearer token for private mock server.' });
        }
      }

      let routes = [];
      try {
        routes = JSON.parse(mock.routesJson || '[]');
      } catch {
        routes = [];
      }

      const reqMethod = req.method.toUpperCase();
      const matched = routes.find((r) => {
        if (r.enabled === false) return false;
        const m = String(r.method || 'GET').toUpperCase();
        if (m !== 'ANY' && m !== reqMethod) return false;
        return matchRoutePattern(r.path || '/', restPath);
      });

      if (!matched) {
        return res.status(404).json({
          error: `No mock route matched ${reqMethod} ${restPath}`,
          availableRoutes: routes.filter((r) => r.enabled !== false).map((r) => `${r.method} ${r.path}`),
        });
      }

      // Increment hit count asynchronously (non-blocking)
      doc.ref.update({ hitCount: FieldValue.increment(1) }).catch(() => {});

      const delay = Math.min(Math.max(Number(matched.delayMs) || 0, 0), 10000);
      if (delay > 0) {
        await new Promise((r) => setTimeout(r, delay));
      }

      res.setHeader('X-ReqLab-Mock', slug);
      res.setHeader('Content-Security-Policy', "sandbox; default-src 'none'");
      res.setHeader('X-Content-Type-Options', 'nosniff');
      const blockedMockHeaders = new Set([
        'set-cookie',
        'content-security-policy',
        'content-security-policy-report-only',
        'access-control-allow-credentials',
        'x-frame-options',
        'strict-transport-security',
      ]);
      let hasCt = false;
      for (const h of matched.headers || []) {
        if (h.enabled !== false && h.key) {
          const lk = String(h.key).toLowerCase();
          if (blockedMockHeaders.has(lk)) continue;
          if (lk === 'content-type') hasCt = true;
          res.setHeader(h.key, h.value ?? '');
        }
      }
      if (!hasCt) {
        res.setHeader('Content-Type', 'application/json');
      }

      return res.status(Number(matched.status) || 200).send(matched.body ?? '');
    } catch (err) {
      return res.status(500).json({ error: err instanceof Error ? err.message : 'Mock server error' });
    }
  }

  app.all('/mock/:slug', handleMockRequest);
  app.all('/mock/:slug/*', handleMockRequest);

  // 5. Authenticated API Monitor Execution Engine (writes server-owned `monitor_runs`)
  app.post('/api/monitors/run', requireAuth, async (req, res) => {
    if (!adminDb) {
      return res.status(503).json({ error: 'Firestore database unavailable' });
    }
    const { monitorId } = req.body || {};
    if (!monitorId || typeof monitorId !== 'string') {
      return res.status(400).json({ error: 'monitorId is required' });
    }

    try {
      const monitorRef = adminDb.collection('monitors').doc(monitorId);
      const monitorSnap = await monitorRef.get();
      if (!monitorSnap.exists) {
        return res.status(404).json({ error: 'Monitor not found' });
      }
      const monitor = monitorSnap.data();
      if (monitor.ownerId !== req.uid) {
        return res.status(403).json({ error: 'Forbidden' });
      }

      const colSnap = await adminDb.collection('collections').doc(monitor.collectionId).get();
      if (!colSnap.exists || colSnap.data().ownerId !== req.uid) {
        return res.status(404).json({ error: 'Linked collection not found' });
      }
      const col = colSnap.data();
      const items = JSON.parse(col.itemsJson || '[]');
      const colVars = JSON.parse(col.variablesJson || '[]');
      const colAuth = JSON.parse(col.authJson || '{"type":"none"}');

      let envVars = [];
      if (monitor.environmentId) {
        const envSnap = await adminDb.collection('environments').doc(monitor.environmentId).get();
        if (envSnap.exists && envSnap.data().ownerId === req.uid) {
          envVars = JSON.parse(envSnap.data().variablesJson || '[]');
        }
      }

      const port = process.env.PORT || 8080;
      const selfOrigin = `http://127.0.0.1:${port}`;
      const flat = flattenCollectionItems(items).slice(0, 30);
      const envMap = new Map(envVars.map((v) => [v.key, { ...v }]));

      const results = [];
      let passedTests = 0;
      let failedTests = 0;
      let totalLatency = 0;

      for (const item of flat) {
        // Security: never execute untrusted user JS via new Function() inside the backend server process.
        // Client-side browser workbench and local CLI run full pm.* scripts safely in the user's own environment;
        // server-side monitors run deterministic built-in contract checks (2xx status, latency SLA, valid JSON).
        const vars = mergeVariables({ collection: colVars, environment: [...envMap.values()] });
        const payload = prepareRequestPayload(item, vars, colAuth);

        const started = performance.now();
        let status = 0;
        let respHeaders = {};
        let respBody = '';
        let reqErr = null;

        try {
          const target = validateTargetUrl(payload.url, selfOrigin);
          if (isHostedDemoMode() && !isSelfHostedDemoOrMock(target, req)) {
            throw new Error('External monitor targets are disabled on the public hosted demo. Self-host ReqLab to monitor third-party URLs.');
          }
          const upstream = await fetch(target, {
            method: payload.method,
            headers: payload.headers,
            body: ['GET', 'HEAD'].includes(payload.method) ? undefined : (typeof payload.body === 'string' ? payload.body : undefined),
          });
          status = upstream.status;
          upstream.headers.forEach((v, k) => { respHeaders[k] = v; });
          respBody = await upstream.text();
        } catch (e) {
          reqErr = e instanceof Error ? e.message : String(e);
        }

        const durationMs = Math.round(performance.now() - started);
        totalLatency += durationMs;

        const testResults = [];
        if (!reqErr) {
          const is2xx = status >= 200 && status < 300;
          testResults.push({
            name: 'HTTP status is 2xx',
            passed: is2xx,
            error: is2xx ? null : `Expected 2xx status, received ${status}`,
            durationMs: 0,
          });
          const fastEnough = durationMs < 5000;
          testResults.push({
            name: 'Latency under 5000ms SLA',
            passed: fastEnough,
            error: fastEnough ? null : `Latency ${durationMs}ms exceeded 5000ms SLA`,
            durationMs: 0,
          });
          if (String(respHeaders['content-type'] || '').includes('application/json')) {
            let validJson = true;
            try { JSON.parse(respBody); } catch { validJson = false; }
            testResults.push({
              name: 'Valid JSON response body',
              passed: validJson,
              error: validJson ? null : 'Response body is not valid JSON',
              durationMs: 0,
            });
          }
        }

        for (const t of testResults) {
          if (t.passed) passedTests++;
          else failedTests++;
        }

        results.push({
          name: item.name,
          method: payload.method,
          url: payload.url,
          status,
          durationMs,
          error: reqErr,
          tests: testResults,
        });
      }

      const avgLatencyMs = results.length > 0 ? Math.round(totalLatency / results.length) : 0;
      const totalTests = passedTests + failedTests;
      const hasErrors = results.some((r) => Boolean(r.error));
      const runStatus = failedTests === 0 && !hasErrors ? 'passed' : 'failed';
      const passRate = totalTests > 0 ? Math.round((passedTests / totalTests) * 100) : (hasErrors ? 0 : 100);
      const executedAt = Date.now();

      const runDoc = {
        ownerId: req.uid,
        monitorId,
        status: runStatus,
        totalRequests: results.length,
        passedTests,
        failedTests,
        avgLatencyMs,
        resultsJson: JSON.stringify(results).slice(0, 145000),
        executedAt,
      };

      const savedRun = await adminDb.collection('monitor_runs').add(runDoc);
      await monitorRef.update({
        lastStatus: runStatus === 'passed' ? 'healthy' : (passRate > 0 ? 'degraded' : 'failing'),
        lastLatencyMs: avgLatencyMs,
        lastPassRate: passRate,
        lastRunAt: executedAt,
        updatedAt: executedAt,
      });

      return res.json({ id: savedRun.id, ...runDoc, results });
    } catch (err) {
      return res.status(500).json({ error: err instanceof Error ? err.message : 'Monitor run failed' });
    }
  });

  // 6. Built-in Interactive Demo API (/api/demo/*) for instant testing
  const demoItems = [
    { id: '1', title: 'OAuth 2.0 Token Refresh', status: 'active', latencyMs: 42 },
    { id: '2', title: 'GraphQL Inventory Query', status: 'active', latencyMs: 68 },
    { id: '3', title: 'Webhook Signature Verification', status: 'beta', latencyMs: 24 },
  ];

  app.get('/api/demo/items', (_req, res) => {
    res.json({ count: demoItems.length, items: demoItems, serverTime: new Date().toISOString() });
  });

  app.post('/api/demo/items', (req, res) => {
    const item = {
      id: String(Date.now()).slice(-6),
      title: req.body?.title || 'New API Endpoint',
      status: req.body?.status || 'active',
      latencyMs: Math.floor(Math.random() * 80) + 15,
    };
    res.status(201).json({ created: true, item });
  });

  app.all('/api/demo/echo', (req, res) => {
    res.json({
      method: req.method,
      path: req.path,
      query: req.query,
      headers: req.headers,
      body: req.body,
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/demo/auth-check', (req, res) => {
    const auth = req.headers.authorization || '';
    if (!auth) {
      return res.status(401).json({ authenticated: false, error: 'Missing Authorization header' });
    }
    res.json({ authenticated: true, scheme: auth.split(' ')[0], tokenPreview: `${auth.slice(0, 18)}...` });
  });

  app.get('/api/demo/status/:code', (req, res) => {
    const code = Math.min(Math.max(parseInt(req.params.code, 10) || 200, 100), 599);
    res.status(code).json({ status: code, message: `Simulated HTTP ${code} response` });
  });

  app.post('/api/demo/graphql', (req, res) => {
    const { query = '', variables = {} } = req.body || {};
    res.json({
      data: {
        viewer: { name: 'ReqLab Explorer', plan: 'Open Source Pro', version: pkg.version },
        endpoints: demoItems,
        echoVariables: variables,
        queryReceived: query.slice(0, 200),
      },
    });
  });

  app.get('/api/demo/sse', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    let count = 0;
    const sendTick = () => {
      count++;
      const payload = { tick: count, latencyMs: Math.floor(Math.random() * 45) + 12, status: 'healthy', ts: new Date().toISOString() };
      res.write(`event: metric\ndata: ${JSON.stringify(payload)}\n\n`);
      if (count >= 8) {
        clearInterval(iv);
        res.write(`event: complete\ndata: ${JSON.stringify({ done: true, totalEvents: count })}\n\n`);
        res.end();
      }
    };
    sendTick();
    const iv = setInterval(sendTick, 900);
    req.on('close', () => clearInterval(iv));
  });

  // 7. Serve built Vite SPA
  const distDir = path.join(__dirname, 'dist');
  if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/mock/')) return next();
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  return app;
}

function matchRoutePattern(pattern, targetPath) {
  const normPattern = ('/' + String(pattern).replace(/^\/+/, '')).replace(/\/+$/, '') || '/';
  const normTarget = ('/' + String(targetPath).replace(/^\/+/, '')).replace(/\/+$/, '') || '/';
  if (normPattern === normTarget || normPattern === '/*') return true;
  const pParts = normPattern.split('/');
  const tParts = normTarget.split('/');
  if (pParts.length !== tParts.length && !pParts.includes('*')) return false;
  for (let i = 0; i < pParts.length; i++) {
    if (pParts[i] === '*') return true;
    if (pParts[i].startsWith(':')) continue;
    if (pParts[i] !== tParts[i]) return false;
  }
  return true;
}

// Start server when run directly (not imported by tests)
const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  const port = Number(process.env.PORT) || 8080;
  const host = process.env.HOST || (process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1');
  const app = createApp();
  app.listen(port, host, () => {
    console.log(`ReqLab v${pkg.version} listening on http://${host === '0.0.0.0' ? 'localhost' : host}:${port}`);
  });
}
