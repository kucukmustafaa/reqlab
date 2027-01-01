/**
 * ReqLab Core Execution Engine (Browser & Node.js compatible)
 * Handles variable interpolation, dynamic variables, Auth injection,
 * Postman-compatible `pm.*` pre-request / post-response scripting sandbox,
 * collection flattening, and semantic version diffing.
 */

export function generateDynamicValue(token) {
  switch (token) {
    case '$guid':
    case '$randomUUID': {
      if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID();
      }
      return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        const v = c === 'x' ? r : (r & 0x3) | 0x8;
        return v.toString(16);
      });
    }
    case '$timestamp':
      return String(Math.floor(Date.now() / 1000));
    case '$isoTimestamp':
      return new Date().toISOString();
    case '$randomInt':
      return String(Math.floor(Math.random() * 1000));
    case '$randomBoolean':
      return Math.random() > 0.5 ? 'true' : 'false';
    case '$randomEmail':
      return `dev.${Math.floor(Math.random() * 99999)}@reqlab.dev`;
    case '$randomFullName': {
      const first = ['Ada', 'Linus', 'Grace', 'Ken', 'Margaret', 'Alan', 'Barbara'];
      const last = ['Lovelace', 'Torvalds', 'Hopper', 'Thompson', 'Hamilton', 'Turing', 'Liskov'];
      return `${first[Math.floor(Math.random() * first.length)]} ${last[Math.floor(Math.random() * last.length)]}`;
    }
    case '$randomIP':
      return `${Math.floor(Math.random() * 223) + 1}.${Math.floor(Math.random() * 255)}.${Math.floor(Math.random() * 255)}.${Math.floor(Math.random() * 254) + 1}`;
    default:
      return null;
  }
}

export function interpolate(input, vars = {}) {
  if (typeof input !== 'string') return input;
  return input.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (match, rawKey) => {
    const key = rawKey.trim();
    if (key.startsWith('$')) {
      const dyn = generateDynamicValue(key);
      if (dyn !== null) return dyn;
    }
    if (Object.prototype.hasOwnProperty.call(vars, key) && vars[key] !== undefined) {
      return String(vars[key]);
    }
    return match;
  });
}

export function mergeVariables({ globals = [], environment = [], collection = [], iteration = {} } = {}) {
  const merged = {};
  const applyList = (list) => {
    if (!Array.isArray(list)) return;
    for (const v of list) {
      if (v && v.enabled !== false && v.key) {
        merged[v.key] = v.value ?? '';
      }
    }
  };
  applyList(globals);
  applyList(collection);
  applyList(environment);
  if (iteration && typeof iteration === 'object') {
    for (const [k, val] of Object.entries(iteration)) {
      merged[k] = String(val ?? '');
    }
  }
  return merged;
}

function deepEqual(a, b) {
  if (a === b) return true;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  for (const k of keysA) {
    if (!Object.prototype.hasOwnProperty.call(b, k) || !deepEqual(a[k], b[k])) return false;
  }
  return true;
}

function createExpect(actual, negated = false) {
  const assert = (cond, message) => {
    const pass = negated ? !cond : Boolean(cond);
    if (!pass) {
      throw new Error(negated ? `Expected NOT: ${message}` : message);
    }
  };

  const api = {
    get to() { return api; },
    get be() { return api; },
    get been() { return api; },
    get is() { return api; },
    get that() { return api; },
    get which() { return api; },
    get and() { return api; },
    get has() { return api; },
    get have() { return api; },
    get with() { return api; },
    get at() { return api; },
    get of() { return api; },
    get same() { return api; },
    get deep() { return api; },
    get not() { return createExpect(actual, !negated); },

    equal(expected) {
      assert(actual === expected, `Expected ${JSON.stringify(actual)} to equal ${JSON.stringify(expected)}`);
      return api;
    },
    equals(expected) { return api.equal(expected); },
    eq(expected) { return api.equal(expected); },
    eql(expected) {
      assert(deepEqual(actual, expected), `Expected ${JSON.stringify(actual)} to deep equal ${JSON.stringify(expected)}`);
      return api;
    },
    a(typeName) {
      const t = typeName.toLowerCase();
      const matches = t === 'array' ? Array.isArray(actual)
        : t === 'null' ? actual === null
        : typeof actual === t;
      assert(matches, `Expected ${JSON.stringify(actual)} to be a ${typeName}`);
      return api;
    },
    an(typeName) { return api.a(typeName); },
    include(needle) {
      let ok = false;
      if (typeof actual === 'string' || Array.isArray(actual)) {
        ok = actual.includes(needle);
      } else if (actual && typeof actual === 'object') {
        ok = Object.prototype.hasOwnProperty.call(actual, needle);
      }
      assert(ok, `Expected ${JSON.stringify(actual)} to include ${JSON.stringify(needle)}`);
      return api;
    },
    includes(needle) { return api.include(needle); },
    contain(needle) { return api.include(needle); },
    contains(needle) { return api.include(needle); },
    property(key, value) {
      const hasProp = actual !== null && actual !== undefined && Object.prototype.hasOwnProperty.call(Object(actual), key);
      assert(hasProp, `Expected object to have property "${key}"`);
      if (arguments.length >= 2) {
        assert(deepEqual(actual[key], value), `Expected property "${key}" to equal ${JSON.stringify(value)}, got ${JSON.stringify(actual[key])}`);
      }
      return createExpect(actual?.[key], false);
    },
    lengthOf(n) {
      const len = actual?.length;
      assert(len === n, `Expected length ${len} to equal ${n}`);
      return api;
    },
    above(n) {
      assert(typeof actual === 'number' && actual > n, `Expected ${actual} to be above ${n}`);
      return api;
    },
    gt(n) { return api.above(n); },
    below(n) {
      assert(typeof actual === 'number' && actual < n, `Expected ${actual} to be below ${n}`);
      return api;
    },
    lt(n) { return api.below(n); },
    least(n) {
      assert(typeof actual === 'number' && actual >= n, `Expected ${actual} to be at least ${n}`);
      return api;
    },
    most(n) {
      assert(typeof actual === 'number' && actual <= n, `Expected ${actual} to be at most ${n}`);
      return api;
    },
    match(regex) {
      const re = regex instanceof RegExp ? regex : new RegExp(regex);
      assert(typeof actual === 'string' && re.test(actual), `Expected "${actual}" to match ${re}`);
      return api;
    },
    oneOf(list) {
      assert(Array.isArray(list) && list.includes(actual), `Expected ${JSON.stringify(actual)} to be one of ${JSON.stringify(list)}`);
      return api;
    },
    get true() {
      assert(actual === true, `Expected ${JSON.stringify(actual)} to be true`);
      return api;
    },
    get false() {
      assert(actual === false, `Expected ${JSON.stringify(actual)} to be false`);
      return api;
    },
    get null() {
      assert(actual === null, `Expected ${JSON.stringify(actual)} to be null`);
      return api;
    },
    get undefined() {
      assert(actual === undefined, `Expected ${JSON.stringify(actual)} to be undefined`);
      return api;
    },
    get ok() {
      assert(Boolean(actual), `Expected ${JSON.stringify(actual)} to be truthy`);
      return api;
    },
    get exist() {
      assert(actual !== null && actual !== undefined, `Expected value to exist`);
      return api;
    },
    get empty() {
      const isEmpty = actual === '' || (Array.isArray(actual) && actual.length === 0) ||
        (actual && typeof actual === 'object' && Object.keys(actual).length === 0);
      assert(isEmpty, `Expected ${JSON.stringify(actual)} to be empty`);
      return api;
    },
  };
  return api;
}

export function runScript(code, context = {}) {
  const testResults = [];
  const consoleLogs = [];
  const envMutations = {};
  const globalMutations = {};
  const collectionMutations = {};
  const localVars = { ...(context.vars || {}) };

  if (!code || !code.trim()) {
    return { testResults, consoleLogs, envMutations, globalMutations, collectionMutations, error: null };
  }

  const makeStore = (mutationTarget) => ({
    get: (k) => localVars[k],
    set: (k, v) => {
      const str = v === undefined || v === null ? '' : String(v);
      localVars[k] = str;
      mutationTarget[k] = str;
    },
    unset: (k) => {
      delete localVars[k];
      mutationTarget[k] = null;
    },
    has: (k) => Object.prototype.hasOwnProperty.call(localVars, k),
    toObject: () => ({ ...localVars }),
  });

  const resp = context.response || null;
  const respHeadersObj = {};
  if (resp?.headers) {
    for (const [k, v] of Object.entries(resp.headers)) {
      respHeadersObj[k.toLowerCase()] = v;
    }
  }

  const pmResponse = resp ? {
    code: resp.status,
    status: resp.statusText || '',
    responseTime: resp.durationMs || 0,
    responseSize: resp.sizeBytes || 0,
    headers: {
      get: (name) => respHeadersObj[String(name).toLowerCase()],
      has: (name) => Object.prototype.hasOwnProperty.call(respHeadersObj, String(name).toLowerCase()),
      all: () => ({ ...(resp.headers || {}) }),
    },
    text: () => typeof resp.body === 'string' ? resp.body : JSON.stringify(resp.body ?? ''),
    json: () => {
      if (typeof resp.body !== 'string') return resp.body;
      return JSON.parse(resp.body);
    },
    to: {
      have: {
        status(expected) {
          if (resp.status !== expected) {
            throw new Error(`Expected status ${expected}, got ${resp.status}`);
          }
        },
        header(name, expectedVal) {
          const val = respHeadersObj[String(name).toLowerCase()];
          if (val === undefined) throw new Error(`Expected header "${name}" to exist`);
          if (expectedVal !== undefined && !String(val).includes(String(expectedVal))) {
            throw new Error(`Expected header "${name}" to include "${expectedVal}", got "${val}"`);
          }
        },
        jsonBody(path, expected) {
          const data = JSON.parse(typeof resp.body === 'string' ? resp.body : JSON.stringify(resp.body ?? '{}'));
          if (path !== undefined) {
            const parts = String(path).split('.');
            let cur = data;
            for (const p of parts) {
              if (cur === null || cur === undefined || !Object.prototype.hasOwnProperty.call(cur, p)) {
                throw new Error(`Expected JSON body to have path "${path}"`);
              }
              cur = cur[p];
            }
            if (expected !== undefined && !deepEqual(cur, expected)) {
              throw new Error(`Expected JSON path "${path}" to equal ${JSON.stringify(expected)}, got ${JSON.stringify(cur)}`);
            }
          }
        },
      },
    },
  } : null;

  const pm = {
    test(name, fn) {
      const started = Date.now();
      try {
        fn();
        testResults.push({ name: String(name), passed: true, error: null, durationMs: Date.now() - started });
      } catch (err) {
        testResults.push({
          name: String(name),
          passed: false,
          error: err instanceof Error ? err.message : String(err),
          durationMs: Date.now() - started,
        });
      }
    },
    expect: (val) => createExpect(val),
    environment: makeStore(envMutations),
    globals: makeStore(globalMutations),
    collectionVariables: makeStore(collectionMutations),
    variables: {
      get: (k) => localVars[k],
      set: (k, v) => { localVars[k] = String(v); },
      replaceIn: (str) => interpolate(str, localVars),
    },
    iterationData: {
      get: (k) => context.iterationData?.[k],
      has: (k) => Boolean(context.iterationData && Object.prototype.hasOwnProperty.call(context.iterationData, k)),
      toObject: () => ({ ...(context.iterationData || {}) }),
    },
    request: context.request || {},
    response: pmResponse,
  };

  const sandboxConsole = {
    log: (...args) => consoleLogs.push({ level: 'log', message: args.map(formatLogArg).join(' ') }),
    info: (...args) => consoleLogs.push({ level: 'info', message: args.map(formatLogArg).join(' ') }),
    warn: (...args) => consoleLogs.push({ level: 'warn', message: args.map(formatLogArg).join(' ') }),
    error: (...args) => consoleLogs.push({ level: 'error', message: args.map(formatLogArg).join(' ') }),
  };

  let error = null;
  try {
    // Provide Postman legacy `tests` object compatibility too
    const legacyTests = {};
    const runner = new Function('pm', 'console', 'tests', 'responseCode', 'responseBody', 'responseTime', `"use strict";\n${code}`);
    runner(
      pm,
      sandboxConsole,
      legacyTests,
      resp ? { code: resp.status, name: resp.statusText } : undefined,
      resp ? resp.body : undefined,
      resp ? resp.durationMs : undefined
    );
    for (const [k, v] of Object.entries(legacyTests)) {
      testResults.push({
        name: k,
        passed: Boolean(v),
        error: v ? null : `Legacy test "${k}" evaluated to falsy`,
        durationMs: 0,
      });
    }
  } catch (err) {
    error = err instanceof Error ? err.message : String(err);
  }

  return { testResults, consoleLogs, envMutations, globalMutations, collectionMutations, error };
}

function formatLogArg(a) {
  if (typeof a === 'string') return a;
  try {
    return JSON.stringify(a);
  } catch {
    return String(a);
  }
}

export function buildAuthConfig(auth, inheritedAuth, vars = {}) {
  const effective = (!auth || auth.type === 'inherit') ? (inheritedAuth || { type: 'none' }) : auth;
  const headers = {};
  const queryParams = {};

  if (!effective || effective.type === 'none') {
    return { headers, queryParams };
  }

  if (effective.type === 'bearer') {
    const token = interpolate(effective.bearerToken || '', vars);
    if (token) headers['Authorization'] = `Bearer ${token}`;
  } else if (effective.type === 'basic') {
    const user = interpolate(effective.basicUsername || '', vars);
    const pass = interpolate(effective.basicPassword || '', vars);
    const raw = `${user}:${pass}`;
    const b64 = typeof btoa === 'function' ? btoa(raw) : Buffer.from(raw, 'utf8').toString('base64');
    headers['Authorization'] = `Basic ${b64}`;
  } else if (effective.type === 'apikey') {
    const key = interpolate(effective.apiKeyName || 'X-API-Key', vars);
    const val = interpolate(effective.apiKeyValue || '', vars);
    if (key && val) {
      if (effective.apiKeyIn === 'query') {
        queryParams[key] = val;
      } else {
        headers[key] = val;
      }
    }
  } else if (effective.type === 'oauth2') {
    const token = interpolate(effective.oauth2Token || '', vars);
    const prefix = interpolate(effective.oauth2HeaderPrefix || 'Bearer', vars);
    if (token) headers['Authorization'] = `${prefix} ${token}`;
  }

  return { headers, queryParams };
}

export function prepareRequestPayload(req, vars = {}, inheritedAuth = null) {
  let rawUrl = interpolate(req.url || '', vars).trim();

  if (rawUrl && !rawUrl.startsWith('/') && !/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(rawUrl)) {
    const isLocalHostPort = /^(localhost|127\.0\.0\.1|\[::1\]|192\.168\.|10\.)(:\d+)?(\/|\?|$)/i.test(rawUrl);
    const hasExplicitNonHttpScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/i.test(rawUrl) && !/^[a-zA-Z0-9.-]+:\d+(\/|\?|$)/.test(rawUrl);
    if (!hasExplicitNonHttpScheme) {
      rawUrl = `${isLocalHostPort ? 'http' : 'https'}://${rawUrl}`;
    }
  }

  // Replace :pathParam placeholders if pathParams are provided
  if (Array.isArray(req.pathParams)) {
    for (const p of req.pathParams) {
      if (p.enabled !== false && p.key) {
        const val = encodeURIComponent(interpolate(p.value || '', vars));
        rawUrl = rawUrl.replace(new RegExp(`:${escapeRegex(p.key)}(?=/|$|\\?)`, 'g'), val);
      }
    }
  }

  const headers = {};
  if (Array.isArray(req.headers)) {
    for (const h of req.headers) {
      if (h.enabled !== false && h.key?.trim()) {
        headers[interpolate(h.key.trim(), vars)] = interpolate(h.value ?? '', vars);
      }
    }
  }

  const { headers: authHeaders, queryParams: authQuery } = buildAuthConfig(req.auth, inheritedAuth, vars);
  Object.assign(headers, authHeaders);

  // Merge query params safely
  const queryEntries = [];
  if (Array.isArray(req.params)) {
    for (const p of req.params) {
      if (p.enabled !== false && p.key?.trim()) {
        queryEntries.push([interpolate(p.key.trim(), vars), interpolate(p.value ?? '', vars)]);
      }
    }
  }
  for (const [k, v] of Object.entries(authQuery)) {
    queryEntries.push([k, v]);
  }

  if (queryEntries.length > 0 && rawUrl) {
    try {
      const hasProtocol = /^https?:\/\//i.test(rawUrl);
      const baseForParse = hasProtocol ? rawUrl : `http://reqlab.local${rawUrl.startsWith('/') ? '' : '/'}${rawUrl}`;
      const u = new URL(baseForParse);
      for (const [k, v] of queryEntries) {
        u.searchParams.set(k, v);
      }
      rawUrl = hasProtocol ? u.toString() : `${u.pathname}${u.search}${u.hash}`;
    } catch {
      const sep = rawUrl.includes('?') ? '&' : '?';
      const qs = queryEntries.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
      rawUrl = `${rawUrl}${sep}${qs}`;
    }
  }

  const bodyMode = req.bodyMode || 'none';
  let body = undefined;
  const method = (req.method || 'GET').toUpperCase();
  const hasContentType = Object.keys(headers).some((k) => k.toLowerCase() === 'content-type');

  if (!['GET', 'HEAD'].includes(method) && bodyMode !== 'none') {
    if (bodyMode === 'raw') {
      body = interpolate(req.bodyRaw || '', vars);
      if (!hasContentType) {
        const lang = req.bodyRawLang || 'json';
        const map = {
          json: 'application/json',
          xml: 'application/xml',
          html: 'text/html',
          text: 'text/plain',
          javascript: 'application/javascript',
        };
        headers['Content-Type'] = map[lang] || 'text/plain';
      }
    } else if (bodyMode === 'graphql') {
      let parsedVars = {};
      const rawGqlVars = interpolate(req.graphqlVariables || '{}', vars);
      try {
        parsedVars = rawGqlVars.trim() ? JSON.parse(rawGqlVars) : {};
      } catch {
        parsedVars = {};
      }
      body = JSON.stringify({
        query: interpolate(req.graphqlQuery || '', vars),
        variables: parsedVars,
      });
      if (!hasContentType) headers['Content-Type'] = 'application/json';
    } else if (bodyMode === 'urlencoded') {
      const sp = new URLSearchParams();
      for (const f of req.bodyUrlEncoded || []) {
        if (f.enabled !== false && f.key?.trim()) {
          sp.append(interpolate(f.key.trim(), vars), interpolate(f.value ?? '', vars));
        }
      }
      body = sp.toString();
      if (!hasContentType) headers['Content-Type'] = 'application/x-www-form-urlencoded';
    } else if (bodyMode === 'form-data') {
      const fields = (req.bodyFormData || [])
        .filter((f) => f.enabled !== false && f.key?.trim())
        .map((f) => ({
          key: interpolate(f.key.trim(), vars),
          value: interpolate(f.value ?? '', vars),
          type: f.type || 'text',
        }));
      body = { __formData: true, fields };
    }
  }

  return { method, url: rawUrl, headers, body, bodyMode };
}

function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function flattenCollectionItems(items = [], folderPath = []) {
  const flat = [];
  for (const item of items) {
    if (!item) continue;
    if (item.kind === 'folder' || Array.isArray(item.items)) {
      flat.push(...flattenCollectionItems(item.items || [], [...folderPath, item.name || 'Folder']));
    } else {
      flat.push({
        ...item,
        folderPath: folderPath.join(' / '),
      });
    }
  }
  return flat;
}

export function diffCollectionSnapshots(oldItems = [], newItems = []) {
  const oldFlat = flattenCollectionItems(oldItems);
  const newFlat = flattenCollectionItems(newItems);
  const oldMap = new Map(oldFlat.map((r) => [r.id || `${r.folderPath}:${r.name}`, r]));
  const newMap = new Map(newFlat.map((r) => [r.id || `${r.folderPath}:${r.name}`, r]));

  const added = [];
  const removed = [];
  const modified = [];
  const unchanged = [];

  for (const [key, item] of newMap.entries()) {
    if (!oldMap.has(key)) {
      added.push(item);
    } else {
      const prev = oldMap.get(key);
      const changes = [];
      if (prev.name !== item.name) changes.push(`Name: "${prev.name}" → "${item.name}"`);
      if (prev.method !== item.method) changes.push(`Method: ${prev.method} → ${item.method}`);
      if (prev.url !== item.url) changes.push(`URL: ${prev.url} → ${item.url}`);
      if ((prev.bodyRaw || '') !== (item.bodyRaw || '')) changes.push('Request body modified');
      if ((prev.testScript || '') !== (item.testScript || '')) changes.push('Test script modified');
      if ((prev.preRequestScript || '') !== (item.preRequestScript || '')) changes.push('Pre-request script modified');
      if (JSON.stringify(prev.headers || []) !== JSON.stringify(item.headers || [])) changes.push('Headers modified');
      if (JSON.stringify(prev.auth || {}) !== JSON.stringify(item.auth || {})) changes.push('Auth modified');

      if (changes.length > 0) {
        modified.push({ before: prev, after: item, changes });
      } else {
        unchanged.push(item);
      }
    }
  }

  for (const [key, item] of oldMap.entries()) {
    if (!newMap.has(key)) {
      removed.push(item);
    }
  }

  return {
    added,
    removed,
    modified,
    unchanged,
    summary: {
      added: added.length,
      removed: removed.length,
      modified: modified.length,
      unchanged: unchanged.length,
    },
  };
}

export function bumpSemver(version = '1.0.0', releaseType = 'patch') {
  const clean = String(version).replace(/^v/, '');
  const parts = clean.split('.').map((n) => parseInt(n, 10) || 0);
  let [major, minor, patch] = [parts[0] || 1, parts[1] || 0, parts[2] || 0];
  if (releaseType === 'major') {
    major += 1;
    minor = 0;
    patch = 0;
  } else if (releaseType === 'minor') {
    minor += 1;
    patch = 0;
  } else {
    patch += 1;
  }
  return `${major}.${minor}.${patch}`;
}
