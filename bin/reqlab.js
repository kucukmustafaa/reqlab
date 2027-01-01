#!/usr/bin/env node
/**
 * ReqLab CLI — Open-Source Headless Collection Runner & Converter (Newman alternative)
 *
 * Usage:
 *   reqlab run <collection.json> [-e env.json] [-d data.json|csv] [--iteration-count N] [--delay-request ms] [--reporters cli,json,junit] [--reporter-junit-export junit.xml] [--bail]
 *   reqlab validate <collection.json>
 *   reqlab convert --from openapi|postman --to postman|openapi -i <in> -o <out>
 *   reqlab version
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  mergeVariables,
  prepareRequestPayload,
  runScript,
  flattenCollectionItems,
} from '../shared/engine.mjs';
import {
  importPostmanV21,
  exportPostmanV21,
  importOpenApi,
  exportOpenApi,
  parseDataFile,
} from '../shared/importers.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith('-')) {
        args[key] = true;
      } else {
        args[key] = next;
        i++;
      }
    } else if (a.startsWith('-') && a.length === 2) {
      const key = a.slice(1);
      const next = argv[i + 1];
      if (!next || next.startsWith('-')) {
        args[key] = true;
      } else {
        args[key] = next;
        i++;
      }
    } else {
      args._.push(a);
    }
  }
  return args;
}

function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function buildJunitXml(collectionName, executions) {
  let totalTests = 0;
  let totalFailures = 0;
  const cases = [];

  for (const ex of executions) {
    if (ex.tests.length === 0) {
      totalTests++;
      if (ex.error) totalFailures++;
      cases.push(
        `    <testcase classname="${escapeXml(collectionName)}" name="${escapeXml(`${ex.method} ${ex.name}`)}" time="${(ex.durationMs / 1000).toFixed(3)}">${
          ex.error ? `\n      <failure message="${escapeXml(ex.error)}"/>\n    ` : ''
        }</testcase>`
      );
    } else {
      for (const t of ex.tests) {
        totalTests++;
        if (!t.passed) totalFailures++;
        cases.push(
          `    <testcase classname="${escapeXml(ex.name)}" name="${escapeXml(t.name)}" time="${(t.durationMs / 1000).toFixed(3)}">${
            !t.passed ? `\n      <failure message="${escapeXml(t.error || 'Assertion failed')}"/>\n    ` : ''
          }</testcase>`
        );
      }
    }
  }

  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<testsuites name="ReqLab" tests="${totalTests}" failures="${totalFailures}">`,
    `  <testsuite name="${escapeXml(collectionName)}" tests="${totalTests}" failures="${totalFailures}">`,
    ...cases,
    `  </testsuite>`,
    `</testsuites>`,
  ].join('\n');
}

async function executeRun(args) {
  const collectionPath = args._[1];
  if (!collectionPath) {
    console.error('Error: Missing collection file path.\nUsage: reqlab run <collection.json> [-e env.json]');
    process.exit(1);
  }

  const rawCol = JSON.parse(fs.readFileSync(collectionPath, 'utf8'));
  const collection = rawCol.info && rawCol.item ? importPostmanV21(rawCol) : rawCol;

  let envVariables = [];
  const envPath = args.e || args.environment;
  if (envPath) {
    const rawEnv = JSON.parse(fs.readFileSync(envPath, 'utf8'));
    envVariables = Array.isArray(rawEnv.values) ? rawEnv.values : Array.isArray(rawEnv.variables) ? rawEnv.variables : [];
  }

  let dataRows = [{}];
  const dataPath = args.d || args['iteration-data'];
  if (dataPath) {
    dataRows = parseDataFile(fs.readFileSync(dataPath, 'utf8'));
    if (dataRows.length === 0) dataRows = [{}];
  }

  const iterationCount = Math.max(1, parseInt(args['iteration-count'] || String(dataRows.length), 10) || 1);
  const delayMs = Math.max(0, parseInt(args['delay-request'] || '0', 10) || 0);
  const bail = Boolean(args.bail);
  const reporters = String(args.reporters || 'cli').split(',').map((s) => s.trim());

  const flatRequests = flattenCollectionItems(collection.items || []);
  const executions = [];
  let passedTests = 0;
  let failedTests = 0;
  let totalErrors = 0;

  if (reporters.includes('cli')) {
    console.log(`\n🚀 ReqLab CLI v${pkg.version}`);
    console.log(`   Collection : ${collection.name} (${flatRequests.length} requests)`);
    console.log(`   Iterations : ${iterationCount}\n`);
  }

  const envMap = new Map(envVariables.map((v) => [v.key, { ...v }]));

  for (let iter = 0; iter < iterationCount; iter++) {
    const iterationData = dataRows[iter % dataRows.length] || {};
    if (reporters.includes('cli') && iterationCount > 1) {
      console.log(`── Iteration ${iter + 1}/${iterationCount} ──`);
    }

    for (const req of flatRequests) {
      const mergedVars = mergeVariables({
        collection: collection.variables || [],
        environment: [...envMap.values()],
        iteration: iterationData,
      });

      const preResult = runScript(req.preRequestScript, { request: req, vars: mergedVars, iterationData });
      for (const [k, v] of Object.entries(preResult.envMutations)) {
        if (v === null) envMap.delete(k);
        else envMap.set(k, { key: k, value: v, enabled: true });
      }

      const updatedVars = mergeVariables({
        collection: collection.variables || [],
        environment: [...envMap.values()],
        iteration: iterationData,
      });

      const payload = prepareRequestPayload(req, updatedVars, collection.auth);
      const started = Date.now();
      let status = 0;
      let statusText = '';
      let respHeaders = {};
      let respBody = '';
      let sizeBytes = 0;
      let reqError = null;

      try {
        let fetchBody = payload.body;
        if (payload.body?.__formData) {
          const fd = new FormData();
          for (const f of payload.body.fields) fd.append(f.key, f.value);
          fetchBody = fd;
        }
        const res = await fetch(payload.url, {
          method: payload.method,
          headers: payload.headers,
          body: ['GET', 'HEAD'].includes(payload.method) ? undefined : fetchBody,
        });
        status = res.status;
        statusText = res.statusText;
        respHeaders = Object.fromEntries(res.headers.entries());
        respBody = await res.text();
        sizeBytes = Buffer.byteLength(respBody, 'utf8');
      } catch (err) {
        reqError = err instanceof Error ? err.message : String(err);
        totalErrors++;
      }

      const durationMs = Date.now() - started;
      const postResult = reqError
        ? { testResults: [], consoleLogs: [], envMutations: {}, error: reqError }
        : runScript(req.testScript, {
            request: payload,
            response: { status, statusText, headers: respHeaders, body: respBody, durationMs, sizeBytes },
            vars: updatedVars,
            iterationData,
          });

      for (const [k, v] of Object.entries(postResult.envMutations)) {
        if (v === null) envMap.delete(k);
        else envMap.set(k, { key: k, value: v, enabled: true });
      }

      for (const t of postResult.testResults) {
        if (t.passed) passedTests++;
        else failedTests++;
      }

      const execRecord = {
        iteration: iter + 1,
        name: req.name,
        method: payload.method,
        url: payload.url,
        status,
        durationMs,
        sizeBytes,
        error: reqError || postResult.error,
        tests: postResult.testResults,
      };
      executions.push(execRecord);

      if (reporters.includes('cli')) {
        const icon = execRecord.error || execRecord.tests.some((t) => !t.passed) ? '✗' : '✓';
        console.log(`  ${icon} [${payload.method}] ${req.name} → ${status || 'ERR'} (${durationMs}ms)`);
        if (execRecord.error) console.log(`      Error: ${execRecord.error}`);
        for (const t of execRecord.tests) {
          console.log(`      ${t.passed ? '✔' : '✖'} ${t.name}${t.error ? ` — ${t.error}` : ''}`);
        }
      }

      if (bail && (execRecord.error || execRecord.tests.some((t) => !t.passed))) {
        break;
      }
      if (delayMs > 0) {
        await new Promise((r) => setTimeout(r, delayMs));
      }
    }
  }

  if (reporters.includes('junit')) {
    const outPath = args['reporter-junit-export'] || 'junit-report.xml';
    fs.writeFileSync(outPath, buildJunitXml(collection.name, executions), 'utf8');
    console.log(`\n📄 JUnit report written to ${outPath}`);
  }

  if (reporters.includes('json')) {
    const outPath = args['reporter-json-export'] || 'reqlab-report.json';
    fs.writeFileSync(outPath, JSON.stringify({ collection: collection.name, passedTests, failedTests, totalErrors, executions }, null, 2), 'utf8');
    console.log(`📄 JSON report written to ${outPath}`);
  }

  if (reporters.includes('cli')) {
    console.log(`\nSummary: ${executions.length} requests | ${passedTests} passed | ${failedTests} failed | ${totalErrors} errors\n`);
  }

  if (failedTests > 0 || totalErrors > 0) {
    process.exit(1);
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const cmd = args._[0];

  if (!cmd || cmd === 'help' || args.h || args.help) {
    console.log(`ReqLab CLI v${pkg.version} — Open-Source API Studio, Runner & Pipeline Tool\n
Commands:
  reqlab start [--port 8080] [--host 127.0.0.1] [--data-dir ~/.reqlab]   Launch local ReqLab Web Studio
  reqlab run <collection.json> [-e env.json] [-d data.json|csv] [--iteration-count N] [--delay-request ms] [--reporters cli,json,junit] [--bail]
  reqlab validate <collection.json>
  reqlab convert --from openapi|postman --to postman|openapi -i <input> -o <output>
  reqlab version`);
    process.exit(0);
  }

  if (cmd === 'start' || cmd === 'ui') {
    const port = Number(args.port || args.p || process.env.PORT) || 8080;
    const host = String(args.host || process.env.HOST || '127.0.0.1');
    const dataDir = args['data-dir'] || process.env.REQLAB_DATA_DIR || undefined;
    const { createApp } = await import('../server.js');
    const app = createApp({ dataDir });
    app.listen(port, host, () => {
      console.log(`ReqLab v${pkg.version} running at http://${host === '0.0.0.0' ? 'localhost' : host}:${port}`);
      console.log(`Local workspace storage: ${dataDir || '~/.reqlab'}`);
    });
    return;
  }

  if (cmd === 'version' || args.v) {
    console.log(`reqlab v${pkg.version}`);
    process.exit(0);
  }

  if (cmd === 'validate') {
    const filePath = args._[1];
    if (!filePath) {
      console.error('Error: Provide a collection path to validate.');
      process.exit(1);
    }
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    const col = raw.info && raw.item ? importPostmanV21(raw) : raw;
    const flat = flattenCollectionItems(col.items || []);
    console.log(`✔ Valid collection "${col.name}" (${flat.length} requests)`);
    process.exit(0);
  }

  if (cmd === 'convert') {
    const from = args.from || 'openapi';
    const to = args.to || 'postman';
    const inputPath = args.i || args.input;
    const outputPath = args.o || args.output;
    if (!inputPath || !outputPath) {
      console.error('Error: --input (-i) and --output (-o) are required.');
      process.exit(1);
    }
    const text = fs.readFileSync(inputPath, 'utf8');
    const col = from === 'openapi' ? importOpenApi(text) : importPostmanV21(text);
    const out = to === 'openapi' ? exportOpenApi(col) : exportPostmanV21(col);
    fs.writeFileSync(outputPath, JSON.stringify(out, null, 2), 'utf8');
    console.log(`✔ Converted ${from} → ${to}: ${outputPath}`);
    process.exit(0);
  }

  if (cmd === 'run') {
    await executeRun(args);
    return;
  }

  console.error(`Unknown command: ${cmd}`);
  process.exit(1);
}

main().catch((err) => {
  console.error('Fatal error:', err instanceof Error ? err.message : err);
  process.exit(1);
});
