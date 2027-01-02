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
  assert.match(mainSrc, /127\.0\.0\.1/);
  assert.match(mainSrc, /trafficLightPosition:\s*\{\s*x:\s*\d+,\s*y:\s*\d+\s*\}/);

  const preloadSrc = fs.readFileSync(preloadPath, 'utf8');
  assert.match(preloadSrc, /exposeInMainWorld\(\s*'reqlabDesktop'/);
  assert.match(preloadSrc, /platform:\s*process\.platform/);
});

test('Desktop: App icon & brand assets are valid high-resolution PNG, SVG, and JPEG files', () => {
  const iconBuf = fs.readFileSync(path.join(desktopDir, 'icon.png'));
  const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  assert.ok(iconBuf.subarray(0, 8).equals(pngSig), 'desktop/icon.png must have a valid PNG signature');
  const width = iconBuf.readUInt32BE(16);
  const height = iconBuf.readUInt32BE(20);
  assert.equal(width, height, 'desktop/icon.png must be square');
  assert.ok(width >= 512, `desktop/icon.png must be at least 512x512, got ${width}x${height}`);

  const svgSrc = fs.readFileSync(path.resolve(process.cwd(), 'public/favicon.svg'), 'utf8');
  assert.match(svgSrc, /<svg[\s>]/);
  assert.match(svgSrc, /<\/svg>/);

  for (const relPath of ['public/reqlab-logo.jpg', 'docs/assets/reqlab-logo.jpg']) {
    const jpgBuf = fs.readFileSync(path.resolve(process.cwd(), relPath));
    assert.equal(jpgBuf[0], 0xff, `${relPath} must start with JPEG SOI marker`);
    assert.equal(jpgBuf[1], 0xd8, `${relPath} must start with JPEG SOI marker`);
    assert.ok(jpgBuf.length > 1000, `${relPath} must be a non-empty JPEG`);
  }
});

test('Desktop: Draggable titlebar, macOS traffic light clearance, and all 4 studio themes are wired properly', () => {
  const cssSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/index.css'), 'utf8');
  assert.match(cssSrc, /\.desktop-drag-region\s*\{[\s\S]*?-webkit-app-region:\s*drag;/);
  assert.match(cssSrc, /\.desktop-no-drag[\s\S]*?-webkit-app-region:\s*no-drag;/);

  for (const theme of ['emerald', 'ember', 'indigo', 'daylight']) {
    assert.match(cssSrc, new RegExp(`data-theme="${theme}"`), `src/index.css must define ${theme} theme`);
  }

  // Ensure Daylight Lab contrast overrides remain unlayered (not inside @layer base)
  const layerBaseIdx = cssSrc.indexOf('@layer base');
  const daylightOverrideIdx = cssSrc.indexOf('html[data-theme="daylight"] .text-white');
  assert.ok(daylightOverrideIdx > 0, 'Daylight Lab contrast overrides must exist');
  if (layerBaseIdx !== -1) {
    assert.ok(daylightOverrideIdx > layerBaseIdx, 'Daylight Lab contrast overrides must be outside @layer base');
  }

  const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');
  assert.match(appSrc, /isMacDesktop/);
  assert.match(appSrc, /reqlabDesktop\?\.platform\s*===\s*'darwin'/);
  assert.match(appSrc, /desktop-drag-region/);
  assert.match(appSrc, /desktop-no-drag/);
  assert.match(appSrc, /pl-\[84px\]/);
  assert.match(appSrc, /id:\s*'daylight'/);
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
