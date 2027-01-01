<p align="center">
  <img src="https://raw.githubusercontent.com/kucukmustafaa/reqlab/main/docs/assets/social-preview.jpg" alt="ReqLab — Open-Source API Studio (Desktop, Web, Docker & CLI)" width="100%" style="border-radius: 12px;" />
</p>

<h1 align="center">ReqLab (<code>reqlab</code>)</h1>

<p align="center">
  <strong>Open-Source Desktop, Web, Docker &amp; CLI API Studio — All Pro Features Unlocked, Zero Paywalls.</strong>
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/reqlab"><img src="https://img.shields.io/npm/v/reqlab?color=1ce783&labelColor=0b1113" alt="npm version" /></a>
  <a href="https://github.com/kucukmustafaa/reqlab/actions/workflows/ci.yml"><img src="https://github.com/kucukmustafaa/reqlab/actions/workflows/ci.yml/badge.svg" alt="CI Pipeline" /></a>
  <a href="https://github.com/kucukmustafaa/reqlab/actions/workflows/desktop-release.yml"><img src="https://github.com/kucukmustafaa/reqlab/actions/workflows/desktop-release.yml/badge.svg" alt="Desktop Builds" /></a>
  <a href="https://github.com/kucukmustafaa/reqlab/actions/workflows/docker-publish.yml"><img src="https://github.com/kucukmustafaa/reqlab/actions/workflows/docker-publish.yml/badge.svg" alt="Docker GHCR" /></a>
  <a href="https://github.com/kucukmustafaa/reqlab/releases"><img src="https://img.shields.io/badge/release-v1.3.1-1ce783?labelColor=0b1113" alt="Release v1.3.1" /></a>
  <a href="https://github.com/kucukmustafaa/reqlab/discussions"><img src="https://img.shields.io/badge/Discussions-Open-00d4ff?labelColor=0b1113" alt="GitHub Discussions" /></a>
  <a href="https://github.com/kucukmustafaa/reqlab/blob/main/LICENSE"><img src="https://img.shields.io/badge/License-MIT-00d4ff?labelColor=0b1113" alt="License: MIT" /></a>
</p>

**ReqLab** is a 100% open-source, **local-first** **Desktop (macOS, Windows, Linux)**, **Web**, **Docker**, and **CLI** API studio, live mock server, contract monitor, semantic versioning platform, and CI/CD test runner — **zero cloud lock-in, zero forced accounts, and every Pro feature included for free**.

## Interactive Tour (GIF)

<p align="center">
  <img src="https://raw.githubusercontent.com/kucukmustafaa/reqlab/main/docs/assets/demo.gif" alt="ReqLab Product Tour — Workbench, Live Mock Servers, Semantic Versioning & CI/CD Pipelines" width="100%" style="border-radius: 10px;" />
</p>

## Screenshots

| Workbench & `pm.*` Tests | Live Hosted Mock Servers |
| :---: | :---: |
| ![ReqLab Workbench](https://raw.githubusercontent.com/kucukmustafaa/reqlab/main/docs/screenshots/workbench.png) | ![ReqLab Mock Servers](https://raw.githubusercontent.com/kucukmustafaa/reqlab/main/docs/screenshots/mocks.png) |

| Semantic Versioning & Visual Diff | CI/CD Pipeline & `reqlab` CLI |
| :---: | :---: |
| ![ReqLab Versioning](https://raw.githubusercontent.com/kucukmustafaa/reqlab/main/docs/screenshots/versions.png) | ![ReqLab Pipelines](https://raw.githubusercontent.com/kucukmustafaa/reqlab/main/docs/screenshots/pipelines.png) |

---

## Included Features (All Pro Features Unlocked)

| Module | Capabilities |
| --- | --- |
| **100% Local-First Persistence** | Zero external database or account setup — workspaces, collections, mocks, versions, and history save atomically to `~/.reqlab` (or `/app/data` in Docker) with 1-click JSON backup |
| **Desktop App (macOS, Windows, Linux)** | Native Electron studio (`desktop/`) with embedded local engine, zero CORS limits, offline-ready local proxying, and hardened `contextIsolation` + `sandbox` security |
| **3 Live Studio Themes** | Instant 1-click theme switcher in the header: **Emerald Pulse** (`#1ce783`), **Ember Orange** (`#ff6c37`), and **Midnight Indigo** (`#818cf8`) |
| **Multi-Protocol Client** | HTTP/REST (`GET`, `POST`, `PUT`, `PATCH`, `DELETE`, `HEAD`, `OPTIONS`), **GraphQL** (Query + Variables), **WebSocket** live frame inspector, **SSE (Server-Sent Events)** real-time stream viewer |
| **CORS-Free Proxy & Timing** | Server-side execution proxy (`/api/proxy`) with SSRF protection, TTFB + Transfer timing breakdown, cookie/header capture, and binary preview |
| **Scripting & Assertions** | `pm.*` Pre-request & Post-response sandbox (`pm.test`, `pm.expect` Chai assertions, `pm.response.to.have.*`, `pm.environment/globals`, dynamic `{{$guid}}`, `{{$isoTimestamp}}`, `{{$randomEmail}}`) |
| **Collection Runner** | Sequential multi-iteration runner, request delay, CSV/JSON data-driven testing, `--bail` fail-fast, and exportable JSON reports |
| **Live Local Mock Servers** | Unique slug-keyed `/mock/:slug/*` endpoints supporting `:param` & `*` wildcards, custom status codes, simulated latency, headers, sandboxed CSP, and persistent hit counters |
| **API Contract Monitors** | Built-in contract monitor runner (`/api/monitors/run`) recording pass-rate, latency SLA, and persistent run history |
| **Semantic Versioning & Diffs** | Immutable `vMajor.Minor.Patch` collection snapshots, branch labels, release changelogs, visual endpoint diffs (`+added`, `~modified`, `-removed`), and 1-click rollback |
| **CI/CD Pipelines & `reqlab` CLI** | Headless CLI (`bin/reqlab.js`) with `reqlab start`, `run`, `validate`, `convert`, `cli`/`json`/`junit` XML reporters + visual generator for GitHub Actions, GitLab CI, and Jenkinsfile |
| **Import / Export & Docs** | Import **Collection v2.1**, **OpenAPI 3.0 / Swagger 2.0 (JSON & YAML)**, and **cURL**; export Markdown Docs, OpenAPI 3.0, and 8-language code snippets |

---

## Instant Start via npm (Zero Cloud Setup)

Install globally from [npm](https://www.npmjs.com/package/reqlab) and launch the full API Studio + CLI locally:

```bash
npm install -g reqlab
reqlab start
# Open http://localhost:8080 (workspace saved automatically to ~/.reqlab)
```

Or run headless CI/CD tests & converters:

```bash
# Run a collection with an environment and emit JUnit XML + CLI output
npx reqlab run examples/sample-collection.json -e examples/sample-env.json --reporters cli,junit

# Validate a collection file
npx reqlab validate examples/sample-collection.json

# Convert OpenAPI 3.0 (YAML or JSON) to Collection v2.1 JSON
npx reqlab convert --from openapi --to postman -i openapi.yaml -o collection.json
```

---

## One-Line Docker Self-Host (GHCR)

Multi-arch images (`linux/amd64` + `linux/arm64`) with persistent local volume storage:

```bash
docker run -d --name reqlab -p 8080:8080 -v reqlab_data:/app/data --restart unless-stopped ghcr.io/kucukmustafaa/reqlab:latest
# Open http://localhost:8080
```

Or launch with Docker Compose:

```bash
docker compose up -d
```

---

## Desktop App (macOS, Windows & Linux)

Download pre-built installers directly from [GitHub Releases](https://github.com/kucukmustafaa/reqlab/releases) (`.dmg` for macOS, `.exe` for Windows, `.AppImage` / `.deb` for Linux).

> **macOS first launch (unsigned open-source build):** After dragging **ReqLab** to `/Applications`, clear macOS Gatekeeper quarantine once:
> ```bash
> xattr -cr /Applications/ReqLab.app && open /Applications/ReqLab.app
> ```

Or launch locally from source:

```bash
git clone https://github.com/kucukmustafaa/reqlab.git
cd reqlab
npm install
npm run desktop:install
npm run desktop:dev
```

Build native installers on your machine:

```bash
npm run desktop:build:mac    # macOS (.dmg / .zip — arm64 & x64)
npm run desktop:build:win    # Windows (.exe NSIS installer & portable)
npm run desktop:build:linux  # Linux (.AppImage & .deb)
```

---

## Web & Self-Hosted Server Quick Start (From Source)

```bash
git clone https://github.com/kucukmustafaa/reqlab.git
cd reqlab
npm install
npm run build
npm start
# Open http://localhost:8080
```

Built-in interactive demo endpoints are immediately available at `/api/health`, `/api/demo/items`, `/api/demo/auth-check`, `/api/demo/graphql`, and `/api/demo/sse`.

## Automated Test Suite (Unit + E2E + Chaos + Desktop)

```bash
npm run test:unit     # Interpolation, pm.* sandbox, importers, codegen, semver/diff
npm run test:e2e      # Live server proxy, local-first store, live mocks, monitors, GraphQL, SSE, CLI JUnit
npm run test:chaos    # SSRF blocking, hung-socket timeouts, TCP resets, 40x concurrency burst, zero-egress, security headers
npm run test:desktop  # Electron manifest, preload/main sandbox isolation, embedded server boot
npm test              # Run all 4 test suites together
```

## Semantic Versioning & Releases

```bash
npm run release:patch   # 1.3.0 -> 1.3.1
npm run release:minor   # 1.3.0 -> 1.4.0
npm run release:major   # 1.3.0 -> 2.0.0
```

Pushing a `v*.*.*` tag automatically runs [`.github/workflows/release.yml`](https://github.com/kucukmustafaa/reqlab/blob/main/.github/workflows/release.yml), [`.github/workflows/desktop-release.yml`](https://github.com/kucukmustafaa/reqlab/blob/main/.github/workflows/desktop-release.yml), [`.github/workflows/docker-publish.yml`](https://github.com/kucukmustafaa/reqlab/blob/main/.github/workflows/docker-publish.yml), and [`.github/workflows/npm-publish.yml`](https://github.com/kucukmustafaa/reqlab/blob/main/.github/workflows/npm-publish.yml) to verify all tests, publish the GitHub Release, attach macOS/Windows/Linux desktop installers, push multi-arch Docker images to GHCR, and publish `reqlab` to npm.

---

## License

Released under the [MIT License](https://github.com/kucukmustafaa/reqlab/blob/main/LICENSE).
