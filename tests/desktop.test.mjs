import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createApp } from '../server.js';

const desktopDir = path.resolve(process.cwd(), 'desktop');

test('Desktop: Electron package manifest & electron-builder targets are valid', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(desktopDir, 'package.json'), 'utf8'));
  assert.equal(pkg.name, 'reqlab-desktop');
  assert.equal(pkg.main, 'main.cjs');
  assert.ok(pkg.homepage, 'desktop/package.json must set homepage for Linux .deb packaging');
  assert.match(String(pkg.author || ''), /@/, 'desktop/package.json must include author email for Linux .deb');
  assert.equal(pkg.build.appId, 'dev.reqlab.studio');
  assert.equal(pkg.build.productName, 'ReqLab');
  assert.ok(pkg.build.mac?.target?.length >= 1);
  assert.ok(pkg.build.win?.target?.length >= 1);
  assert.ok(pkg.build.linux?.target?.length >= 1);
  assert.ok(!(pkg.build.files || []).some((f) => String(f).startsWith('..')), 'files must not use ../ paths');
  const resTargets = (pkg.build.extraResources || []).map((r) => r.to);
  assert.ok(resTargets.includes('backend/server.js'), 'extraResources must include backend/server.js');
  assert.ok(resTargets.includes('backend/dist'), 'extraResources must include backend/dist');
  assert.ok(resTargets.includes('backend/node_modules'), 'extraResources must include backend/node_modules');
  assert.ok(fs.existsSync(path.join(desktopDir, 'icon.png')), 'desktop/icon.png must exist');
});

test('Desktop: Electron main & preload scripts pass Node syntax check and enforce security isolation', () => {
  const mainPath = path.join(desktopDir, 'main.cjs');
  const preloadPath = path.join(desktopDir, 'preload.cjs');

  execFileSync(process.execPath, ['--check', mainPath]);
  execFileSync(process.execPath, ['--check', preloadPath]);

  const mainSrc = fs.readFileSync(mainPath, 'utf8');
  assert.match(mainSrc, /contextIsolation:\s*true/);
  assert.match(mainSrc, /nodeIntegration:\s*false/);
  assert.match(mainSrc, /sandbox:\s*true/);
  assert.match(mainSrc, /ALLOW_EXTERNAL_PROXY\s*=\s*'true'/);
  assert.match(mainSrc, /process\.resourcesPath/);
});

test('Desktop: Embedded Express server boots cleanly with full local proxy enabled', async () => {
  const prevAllow = process.env.ALLOW_EXTERNAL_PROXY;
  process.env.ALLOW_EXTERNAL_PROXY = 'true';
  const app = createApp();
  let srv;
  try {
    const port = await new Promise((resolve) => {
      srv = app.listen(0, '127.0.0.1', () => resolve(srv.address().port));
    });
    const res = await fetch(`http://127.0.0.1:${port}/api/health`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.name, 'ReqLab');
    assert.equal(data.demoMode, false);
  } finally {
    if (srv) await new Promise((resolve) => srv.close(resolve));
    if (prevAllow === undefined) delete process.env.ALLOW_EXTERNAL_PROXY;
    else process.env.ALLOW_EXTERNAL_PROXY = prevAllow;
  }
});
