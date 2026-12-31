#!/usr/bin/env node
/**
 * Veridian Semantic Versioning Release Script
 * Usage: node scripts/release.mjs <patch|minor|major> [--tag]
 */
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { bumpSemver } from '../shared/engine.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.join(__dirname, '..');
const bumpType = process.argv[2] || 'patch';
const shouldTag = process.argv.includes('--tag');

if (!['patch', 'minor', 'major'].includes(bumpType)) {
  console.error('Usage: node scripts/release.mjs <patch|minor|major> [--tag]');
  process.exit(1);
}

const pkgPath = path.join(rootDir, 'package.json');
const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
const prevVersion = pkg.version;
const nextVersion = bumpSemver(prevVersion, bumpType);

pkg.version = nextVersion;
fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n', 'utf8');

const changelogPath = path.join(rootDir, 'CHANGELOG.md');
const today = new Date().toISOString().slice(0, 10);
const entry = `\n## [${nextVersion}] - ${today}\n\n### Changed\n- Automated ${bumpType} release bumping version from ${prevVersion} to ${nextVersion}.\n`;

if (fs.existsSync(changelogPath)) {
  const existing = fs.readFileSync(changelogPath, 'utf8');
  const idx = existing.indexOf('\n## ');
  const updated = idx >= 0
    ? existing.slice(0, idx) + entry + existing.slice(idx)
    : existing + entry;
  fs.writeFileSync(changelogPath, updated, 'utf8');
}

console.log(`✔ Bumped Veridian version: v${prevVersion} → v${nextVersion}`);

if (shouldTag) {
  execSync(`git add package.json CHANGELOG.md`, { cwd: rootDir, stdio: 'inherit' });
  execSync(`git commit -m "chore(release): v${nextVersion}"`, { cwd: rootDir, stdio: 'inherit' });
  execSync(`git tag -a v${nextVersion} -m "Veridian v${nextVersion}"`, { cwd: rootDir, stdio: 'inherit' });
  console.log(`✔ Created git tag v${nextVersion}`);
}
