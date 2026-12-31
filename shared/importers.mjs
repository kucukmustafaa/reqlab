/**
 * Veridian Importers & Exporters (Browser & Node.js compatible)
 * Supports Postman Collection v2.1, OpenAPI 3.0 / Swagger 2.0 (JSON & YAML),
 * cURL command import, and CSV/JSON data-driven runner files.
 */
import yaml from 'js-yaml';

function uid(prefix = 'req') {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

export function parseCurl(command) {
  if (!command || typeof command !== 'string') {
    throw new Error('Empty cURL command');
  }

  const normalized = command.replace(/\\\r?\n/g, ' ').trim();
  const tokens = tokenizeShell(normalized);
  if (tokens.length === 0) throw new Error('Invalid cURL command');

  let i = tokens[0].toLowerCase() === 'curl' ? 1 : 0;
  let method = null;
  let url = '';
  const headers = [];
  const dataParts = [];
  const formParts = [];
  let basicUser = '';
  let basicPass = '';
  let isGet = false;

  while (i < tokens.length) {
    const t = tokens[i];
    if (t === '-X' || t === '--request') {
      method = (tokens[++i] || 'GET').toUpperCase();
    } else if (t === '-H' || t === '--header') {
      const h = tokens[++i] || '';
      const idx = h.indexOf(':');
      if (idx > 0) {
        headers.push({
          id: uid('hdr'),
          key: h.slice(0, idx).trim(),
          value: h.slice(idx + 1).trim(),
          enabled: true,
        });
      }
    } else if (['-d', '--data', '--data-raw', '--data-binary', '--data-ascii', '--data-urlencode'].includes(t)) {
      dataParts.push(tokens[++i] || '');
    } else if (t === '-F' || t === '--form') {
      const raw = tokens[++i] || '';
      const eq = raw.indexOf('=');
      if (eq > 0) {
        formParts.push({
          id: uid('frm'),
          key: raw.slice(0, eq),
          value: raw.slice(eq + 1),
          type: 'text',
          enabled: true,
        });
      }
    } else if (t === '-u' || t === '--user') {
      const creds = tokens[++i] || '';
      const col = creds.indexOf(':');
      basicUser = col >= 0 ? creds.slice(0, col) : creds;
      basicPass = col >= 0 ? creds.slice(col + 1) : '';
    } else if (t === '-G' || t === '--get') {
      isGet = true;
    } else if (t === '-A' || t === '--user-agent') {
      headers.push({ id: uid('hdr'), key: 'User-Agent', value: tokens[++i] || '', enabled: true });
    } else if (t === '-b' || t === '--cookie') {
      headers.push({ id: uid('hdr'), key: 'Cookie', value: tokens[++i] || '', enabled: true });
    } else if (t === '--url') {
      url = tokens[++i] || '';
    } else if (!t.startsWith('-') && !url) {
      url = t;
    }
    i++;
  }

  if (!url) throw new Error('Could not find URL in cURL command');

  let finalMethod = method;
  if (!finalMethod) {
    finalMethod = !isGet && (dataParts.length > 0 || formParts.length > 0) ? 'POST' : 'GET';
  }

  // Extract query params from URL
  const params = [];
  let cleanUrl = url;
  try {
    const parsed = new URL(url);
    for (const [k, v] of parsed.searchParams.entries()) {
      params.push({ id: uid('prm'), key: k, value: v, enabled: true });
    }
    cleanUrl = `${parsed.origin}${parsed.pathname}`;
  } catch {
    // Keep raw URL if it contains {{variables}}
  }

  // Detect auth from headers or -u
  let auth = { type: 'none' };
  const authHeaderIdx = headers.findIndex((h) => h.key.toLowerCase() === 'authorization');
  if (basicUser) {
    auth = { type: 'basic', basicUsername: basicUser, basicPassword: basicPass };
  } else if (authHeaderIdx >= 0) {
    const val = headers[authHeaderIdx].value;
    if (/^bearer\s+/i.test(val)) {
      auth = { type: 'bearer', bearerToken: val.replace(/^bearer\s+/i, '').trim() };
      headers.splice(authHeaderIdx, 1);
    }
  }

  // Body detection
  let bodyMode = 'none';
  let bodyRaw = '';
  let bodyRawLang = 'json';
  const bodyUrlEncoded = [];

  if (formParts.length > 0) {
    bodyMode = 'form-data';
  } else if (dataParts.length > 0) {
    const joined = dataParts.join('&');
    const ct = headers.find((h) => h.key.toLowerCase() === 'content-type')?.value?.toLowerCase() || '';
    if (ct.includes('x-www-form-urlencoded')) {
      bodyMode = 'urlencoded';
      for (const pair of joined.split('&')) {
        const [k, v = ''] = pair.split('=');
        if (k) {
          bodyUrlEncoded.push({
            id: uid('ue'),
            key: decodeURIComponent(k),
            value: decodeURIComponent(v),
            enabled: true,
          });
        }
      }
    } else {
      bodyMode = 'raw';
      bodyRaw = joined;
      try {
        bodyRaw = JSON.stringify(JSON.parse(joined), null, 2);
        bodyRawLang = 'json';
      } catch {
        bodyRawLang = ct.includes('xml') ? 'xml' : ct.includes('html') ? 'html' : 'text';
      }
    }
  }

  return {
    id: uid('req'),
    kind: 'request',
    protocol: 'http',
    name: `${finalMethod} ${cleanUrl.replace(/^https?:\/\//, '').slice(0, 42)}`,
    method: finalMethod,
    url: cleanUrl,
    params,
    headers,
    auth,
    bodyMode,
    bodyRaw,
    bodyRawLang,
    bodyUrlEncoded,
    bodyFormData: formParts,
    graphqlQuery: '',
    graphqlVariables: '{}',
    preRequestScript: '',
    testScript: '',
    description: 'Imported from cURL command',
  };
}

function tokenizeShell(str) {
  const tokens = [];
  let cur = '';
  let quote = null;
  let escape = false;
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (escape) {
      cur += ch;
      escape = false;
      continue;
    }
    if (ch === '\\' && quote !== "'") {
      escape = true;
      continue;
    }
    if (quote) {
      if (ch === quote) {
        quote = null;
      } else {
        cur += ch;
      }
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      continue;
    }
    if (/\s/.test(ch)) {
      if (cur.length > 0) {
        tokens.push(cur);
        cur = '';
      }
      continue;
    }
    cur += ch;
  }
  if (cur.length > 0) tokens.push(cur);
  return tokens;
}

export function importPostmanV21(input) {
  const doc = typeof input === 'string' ? JSON.parse(input) : input;
  if (!doc || !doc.info || !Array.isArray(doc.item)) {
    throw new Error('Invalid Postman Collection v2.1 JSON (missing info or item array)');
  }

  const convertAuth = (pmAuth) => {
    if (!pmAuth || !pmAuth.type || pmAuth.type === 'noauth') return { type: 'none' };
    const kv = (arr) => {
      const m = {};
      if (Array.isArray(arr)) {
        for (const entry of arr) m[entry.key] = entry.value;
      }
      return m;
    };
    if (pmAuth.type === 'bearer') {
      const m = kv(pmAuth.bearer);
      return { type: 'bearer', bearerToken: m.token || '' };
    }
    if (pmAuth.type === 'basic') {
      const m = kv(pmAuth.basic);
      return { type: 'basic', basicUsername: m.username || '', basicPassword: m.password || '' };
    }
    if (pmAuth.type === 'apikey') {
      const m = kv(pmAuth.apikey);
      return { type: 'apikey', apiKeyName: m.key || 'X-API-Key', apiKeyValue: m.value || '', apiKeyIn: m.in || 'header' };
    }
    if (pmAuth.type === 'oauth2') {
      const m = kv(pmAuth.oauth2);
      return { type: 'oauth2', oauth2Token: m.accessToken || '', oauth2HeaderPrefix: m.headerPrefix || 'Bearer' };
    }
    return { type: 'none' };
  };

  const extractScripts = (events) => {
    let preRequestScript = '';
    let testScript = '';
    if (Array.isArray(events)) {
      for (const ev of events) {
        const exec = Array.isArray(ev?.script?.exec) ? ev.script.exec.join('\n') : '';
        if (ev.listen === 'prerequest') preRequestScript = exec;
        if (ev.listen === 'test') testScript = exec;
      }
    }
    return { preRequestScript, testScript };
  };

  const convertItem = (item) => {
    if (Array.isArray(item.item)) {
      return {
        id: uid('fld'),
        kind: 'folder',
        name: item.name || 'Folder',
        description: typeof item.description === 'string' ? item.description : '',
        items: item.item.map(convertItem),
      };
    }

    const req = item.request || {};
    const urlObj = typeof req.url === 'string' ? { raw: req.url } : (req.url || {});
    const rawUrl = urlObj.raw || '';
    const params = Array.isArray(urlObj.query)
      ? urlObj.query.map((q) => ({ id: uid('prm'), key: q.key || '', value: q.value || '', enabled: !q.disabled }))
      : [];
    const headers = Array.isArray(req.header)
      ? req.header.map((h) => ({ id: uid('hdr'), key: h.key || '', value: h.value || '', enabled: !h.disabled }))
      : [];

    let bodyMode = 'none';
    let bodyRaw = '';
    let bodyRawLang = 'json';
    let bodyUrlEncoded = [];
    let bodyFormData = [];
    let graphqlQuery = '';
    let graphqlVariables = '{}';

    if (req.body) {
      if (req.body.mode === 'raw') {
        bodyMode = 'raw';
        bodyRaw = req.body.raw || '';
        bodyRawLang = req.body.options?.raw?.language || 'json';
      } else if (req.body.mode === 'urlencoded') {
        bodyMode = 'urlencoded';
        bodyUrlEncoded = (req.body.urlencoded || []).map((f) => ({
          id: uid('ue'), key: f.key || '', value: f.value || '', enabled: !f.disabled,
        }));
      } else if (req.body.mode === 'formdata') {
        bodyMode = 'form-data';
        bodyFormData = (req.body.formdata || []).map((f) => ({
          id: uid('frm'), key: f.key || '', value: f.value || '', type: f.type || 'text', enabled: !f.disabled,
        }));
      } else if (req.body.mode === 'graphql') {
        bodyMode = 'graphql';
        graphqlQuery = req.body.graphql?.query || '';
        graphqlVariables = req.body.graphql?.variables || '{}';
      }
    }

    const { preRequestScript, testScript } = extractScripts(item.event);

    // Strip query string from base URL if params are populated
    const baseUrl = params.length > 0 && rawUrl.includes('?') ? rawUrl.split('?')[0] : rawUrl;

    return {
      id: uid('req'),
      kind: 'request',
      protocol: bodyMode === 'graphql' ? 'graphql' : 'http',
      name: item.name || 'Untitled Request',
      method: (req.method || 'GET').toUpperCase(),
      url: baseUrl,
      params,
      headers,
      auth: req.auth ? convertAuth(req.auth) : { type: 'inherit' },
      bodyMode,
      bodyRaw,
      bodyRawLang,
      bodyUrlEncoded,
      bodyFormData,
      graphqlQuery,
      graphqlVariables,
      preRequestScript,
      testScript,
      description: typeof req.description === 'string' ? req.description : '',
    };
  };

  const variables = Array.isArray(doc.variable)
    ? doc.variable.map((v) => ({ id: uid('var'), key: v.key || '', value: String(v.value ?? ''), enabled: !v.disabled, secret: false }))
    : [];

  return {
    name: doc.info.name || 'Imported Collection',
    description: typeof doc.info.description === 'string' ? doc.info.description : '',
    version: '1.0.0',
    items: doc.item.map(convertItem),
    variables,
    auth: convertAuth(doc.auth),
    scripts: extractScripts(doc.event),
  };
}

export function exportPostmanV21(collection) {
  const toPmAuth = (auth) => {
    if (!auth || auth.type === 'none' || auth.type === 'inherit') return undefined;
    if (auth.type === 'bearer') return { type: 'bearer', bearer: [{ key: 'token', value: auth.bearerToken || '', type: 'string' }] };
    if (auth.type === 'basic') {
      return {
        type: 'basic',
        basic: [
          { key: 'username', value: auth.basicUsername || '', type: 'string' },
          { key: 'password', value: auth.basicPassword || '', type: 'string' },
        ],
      };
    }
    if (auth.type === 'apikey') {
      return {
        type: 'apikey',
        apikey: [
          { key: 'key', value: auth.apiKeyName || 'X-API-Key', type: 'string' },
          { key: 'value', value: auth.apiKeyValue || '', type: 'string' },
          { key: 'in', value: auth.apiKeyIn || 'header', type: 'string' },
        ],
      };
    }
    return undefined;
  };

  const toPmItem = (item) => {
    if (item.kind === 'folder' || Array.isArray(item.items)) {
      return {
        name: item.name,
        description: item.description || '',
        item: (item.items || []).map(toPmItem),
      };
    }

    const event = [];
    if (item.preRequestScript?.trim()) {
      event.push({ listen: 'prerequest', script: { type: 'text/javascript', exec: item.preRequestScript.split('\n') } });
    }
    if (item.testScript?.trim()) {
      event.push({ listen: 'test', script: { type: 'text/javascript', exec: item.testScript.split('\n') } });
    }

    let body = undefined;
    if (item.bodyMode === 'raw') {
      body = { mode: 'raw', raw: item.bodyRaw || '', options: { raw: { language: item.bodyRawLang || 'json' } } };
    } else if (item.bodyMode === 'urlencoded') {
      body = {
        mode: 'urlencoded',
        urlencoded: (item.bodyUrlEncoded || []).map((f) => ({ key: f.key, value: f.value, disabled: f.enabled === false })),
      };
    } else if (item.bodyMode === 'form-data') {
      body = {
        mode: 'formdata',
        formdata: (item.bodyFormData || []).map((f) => ({ key: f.key, value: f.value, type: f.type || 'text', disabled: f.enabled === false })),
      };
    } else if (item.bodyMode === 'graphql') {
      body = {
        mode: 'graphql',
        graphql: { query: item.graphqlQuery || '', variables: item.graphqlVariables || '{}' },
      };
    }

    const query = (item.params || []).map((p) => ({ key: p.key, value: p.value, disabled: p.enabled === false }));
    const rawQs = query.filter((q) => !q.disabled && q.key).map((q) => `${q.key}=${q.value}`).join('&');
    const rawUrl = rawQs ? `${item.url}${item.url.includes('?') ? '&' : '?'}${rawQs}` : item.url;

    return {
      name: item.name,
      event,
      request: {
        method: item.method || 'GET',
        header: (item.headers || []).map((h) => ({ key: h.key, value: h.value, disabled: h.enabled === false })),
        auth: toPmAuth(item.auth),
        body,
        url: { raw: rawUrl, query },
        description: item.description || '',
      },
    };
  };

  return {
    info: {
      name: collection.name || 'Veridian Collection',
      description: collection.description || '',
      version: collection.version || '1.0.0',
      schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
    },
    item: (collection.items || []).map(toPmItem),
    variable: (collection.variables || []).map((v) => ({ key: v.key, value: v.value, disabled: v.enabled === false })),
    auth: toPmAuth(collection.auth),
  };
}

export function importOpenApi(specInput) {
  let doc;
  if (typeof specInput === 'string') {
    try {
      doc = JSON.parse(specInput);
    } catch {
      doc = yaml.load(specInput);
    }
  } else {
    doc = specInput;
  }

  if (!doc || (!doc.openapi && !doc.swagger) || !doc.paths) {
    throw new Error('Invalid OpenAPI 3.0 / Swagger 2.0 specification (missing openapi/swagger or paths)');
  }

  const baseUrl = doc.servers?.[0]?.url
    || (doc.host ? `${doc.schemes?.[0] || 'https'}://${doc.host}${doc.basePath || ''}` : 'https://api.example.com');

  const tagFolders = new Map();
  const rootItems = [];

  const sampleFromSchema = (schema, depth = 0) => {
    if (!schema || depth > 4) return {};
    if (schema.example !== undefined) return schema.example;
    if (schema.$ref) {
      const refName = schema.$ref.split('/').pop();
      const target = doc.components?.schemas?.[refName] || doc.definitions?.[refName];
      return target ? sampleFromSchema(target, depth + 1) : {};
    }
    if (schema.type === 'object' || schema.properties) {
      const obj = {};
      for (const [k, prop] of Object.entries(schema.properties || {})) {
        obj[k] = sampleFromSchema(prop, depth + 1);
      }
      return obj;
    }
    if (schema.type === 'array') {
      return [sampleFromSchema(schema.items || { type: 'string' }, depth + 1)];
    }
    if (schema.type === 'integer' || schema.type === 'number') return 0;
    if (schema.type === 'boolean') return true;
    return schema.format === 'email' ? 'user@example.com' : schema.format === 'uuid' ? '{{$guid}}' : 'string';
  };

  const validMethods = ['get', 'post', 'put', 'patch', 'delete', 'head', 'options'];

  for (const [pathKey, pathItem] of Object.entries(doc.paths || {})) {
    for (const m of validMethods) {
      const op = pathItem?.[m];
      if (!op) continue;

      const allParams = [...(pathItem.parameters || []), ...(op.parameters || [])];
      const params = [];
      const headers = [];
      let convertedPath = pathKey.replace(/\{([^}]+)\}/g, ':$1');

      for (const p of allParams) {
        if (p.in === 'query') {
          params.push({ id: uid('prm'), key: p.name, value: String(p.example ?? p.schema?.default ?? ''), enabled: Boolean(p.required) });
        } else if (p.in === 'header') {
          headers.push({ id: uid('hdr'), key: p.name, value: String(p.example ?? ''), enabled: true });
        }
      }

      let bodyMode = 'none';
      let bodyRaw = '';
      const jsonContent = op.requestBody?.content?.['application/json'];
      if (jsonContent?.schema || jsonContent?.example) {
        bodyMode = 'raw';
        const sample = jsonContent.example ?? sampleFromSchema(jsonContent.schema);
        bodyRaw = JSON.stringify(sample, null, 2);
      }

      const reqObj = {
        id: uid('req'),
        kind: 'request',
        protocol: 'http',
        name: op.summary || op.operationId || `${m.toUpperCase()} ${pathKey}`,
        method: m.toUpperCase(),
        url: `{{baseUrl}}${convertedPath}`,
        params,
        headers,
        auth: { type: 'inherit' },
        bodyMode,
        bodyRaw,
        bodyRawLang: 'json',
        bodyUrlEncoded: [],
        bodyFormData: [],
        graphqlQuery: '',
        graphqlVariables: '{}',
        preRequestScript: '',
        testScript: `pm.test("Status code is 2xx", () => {\n  pm.expect(pm.response.code).to.be.at.least(200);\n  pm.expect(pm.response.code).to.be.below(300);\n});`,
        description: op.description || '',
      };

      const tag = op.tags?.[0];
      if (tag) {
        if (!tagFolders.has(tag)) {
          tagFolders.set(tag, { id: uid('fld'), kind: 'folder', name: tag, description: '', items: [] });
        }
        tagFolders.get(tag).items.push(reqObj);
      } else {
        rootItems.push(reqObj);
      }
    }
  }

  return {
    name: doc.info?.title || 'OpenAPI Collection',
    description: doc.info?.description || '',
    version: doc.info?.version || '1.0.0',
    items: [...tagFolders.values(), ...rootItems],
    variables: [{ id: uid('var'), key: 'baseUrl', value: baseUrl, enabled: true, secret: false }],
    auth: { type: 'none' },
    scripts: { preRequestScript: '', testScript: '' },
  };
}

export function exportOpenApi(collection) {
  const paths = {};
  const walk = (items, tag = null) => {
    for (const item of items || []) {
      if (item.kind === 'folder' || Array.isArray(item.items)) {
        walk(item.items, item.name);
        continue;
      }
      let pathPart = (item.url || '/').replace(/\{\{[^}]+\}\}/g, '').replace(/^https?:\/\/[^/]+/, '');
      if (!pathPart.startsWith('/')) pathPart = `/${pathPart}`;
      pathPart = pathPart.split('?')[0].replace(/:([a-zA-Z0-9_]+)/g, '{$1}');
      const method = (item.method || 'GET').toLowerCase();
      if (!paths[pathPart]) paths[pathPart] = {};

      const parameters = (item.params || [])
        .filter((p) => p.key)
        .map((p) => ({ name: p.key, in: 'query', required: p.enabled !== false, schema: { type: 'string', example: p.value } }));

      const operation = {
        summary: item.name,
        description: item.description || '',
        tags: tag ? [tag] : ['Default'],
        parameters,
        responses: {
          '200': { description: 'Successful response' },
        },
      };

      if (item.bodyMode === 'raw' && item.bodyRaw?.trim() && !['get', 'head'].includes(method)) {
        let example = item.bodyRaw;
        try { example = JSON.parse(item.bodyRaw); } catch { /* raw string */ }
        operation.requestBody = {
          content: {
            'application/json': { example },
          },
        };
      }

      paths[pathPart][method] = operation;
    }
  };

  walk(collection.items || []);

  const baseUrlVar = (collection.variables || []).find((v) => v.key === 'baseUrl')?.value || 'https://api.example.com';

  return {
    openapi: '3.0.3',
    info: {
      title: collection.name || 'Veridian API',
      version: collection.version || '1.0.0',
      description: collection.description || 'Exported from Veridian Open-Source API Platform',
    },
    servers: [{ url: baseUrlVar }],
    paths,
  };
}

export function parseDataFile(text) {
  const trimmed = (text || '').trim();
  if (!trimmed) return [];
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    const parsed = JSON.parse(trimmed);
    return Array.isArray(parsed) ? parsed : [parsed];
  }
  const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];
  const headers = lines[0].split(',').map((h) => h.trim().replace(/^"|"$/g, ''));
  return lines.slice(1).map((line) => {
    const vals = line.split(',').map((v) => v.trim().replace(/^"|"$/g, ''));
    const row = {};
    headers.forEach((h, idx) => { row[h] = vals[idx] ?? ''; });
    return row;
  });
}
