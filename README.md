<p align="center">
  <img src="docs/assets/veridian-logo.jpg" alt="Veridian Logo" width="128" style="border-radius: 24px;" />
</p>

<h1 align="center">Veridian (<code>veridian</code>)</h1>

<p align="center">
  <a href="https://github.com/kucukmustafaa/veridian/actions/workflows/ci.yml"><img src="https://github.com/kucukmustafaa/veridian/actions/workflows/ci.yml/badge.svg" alt="CI Pipeline" /></a>
  <a href="CHANGELOG.md"><img src="https://img.shields.io/badge/version-1.0.0-1ce783?labelColor=0b1113" alt="Release" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-00d4ff?labelColor=0b1113" alt="License: MIT" /></a>
</p>

**Veridian** is a 100% open-source, self-hostable API studio, mock server, contract monitor, semantic versioning platform, and headless CI/CD test runner — designed with an observability-grade obsidian & emerald interface and **every Pro feature included for free**.

## Live Demo

- **Hosted Live App:** https://postforge-1085399820614.europe-west2.run.app
- **Interactive Built-in Demo Endpoints:** `/api/health`, `/api/demo/items`, `/api/demo/auth-check`, `/api/demo/graphql`, `/api/demo/sse`

## Screenshots

### Multi-Protocol API Workbench & `pm.*` Test Scripting
![Veridian Workbench](docs/screenshots/workbench.png)

### CI/CD Pipeline & Headless CLI Generator
![Veridian CI/CD Pipelines](docs/screenshots/pipelines.png)

---

## Included Features (All Pro Features Unlocked)

| Module | Capabilities |
| --- | --- |
| **Multi-Protocol Client** | HTTP/REST (`GET`, `POST`, `PUT`, `PATCH`, `DELETE`, `HEAD`, `OPTIONS`), **GraphQL** (Query + Variables), **WebSocket** live frame inspector, **SSE (Server-Sent Events)** real-time stream viewer |
| **CORS-Free Proxy & Timing** | Server-side execution proxy (`/api/proxy`) with SSRF protection, TTFB + Transfer timing breakdown, cookie/header capture, and binary preview |
| **Scripting & Assertions** | Postman-compatible `pm.*` Pre-request & Post-response sandbox (`pm.test`, `pm.expect` Chai assertions, `pm.response.to.have.*`, `pm.environment/globals`, dynamic `{{$guid}}`, `{{$isoTimestamp}}`, `{{$randomEmail}}`) |
| **Collection Runner** | Sequential multi-iteration runner, request delay, CSV/JSON data-driven testing, `--bail` fail-fast, and exportable JSON reports |
| **Live Hosted Mock Servers** | Unique slug-keyed `/mock/:slug/*` endpoints supporting `:param` & `*` wildcards, custom status codes, simulated latency, headers, public/private toggle, and hit counters |
| **API Contract Monitors** | Authenticated server-side monitor runner (`/api/monitors/run`) recording pass-rate, latency, and persistent run logs |
| **Semantic Versioning & Diffs** | Immutable `vMajor.Minor.Patch` collection snapshots, branch labels, release changelogs, visual endpoint diffs (`+added`, `~modified`, `-removed`), and 1-click rollback |
| **CI/CD Pipelines & `veridian` CLI** | Headless CLI (`bin/veridian.js`) with `cli`, `json`, and `junit` XML reporters + visual generator for GitHub Actions, GitLab CI, and Jenkinsfile |
| **Import / Export & Docs** | Import **Postman Collection v2.1**, **OpenAPI 3.0 / Swagger 2.0 (JSON & YAML)**, and **cURL**; export Markdown Docs, OpenAPI 3.0, and 8-language code snippets |

---

## Quick Start

```bash
git clone https://github.com/kucukmustafaa/veridian.git
cd veridian
cp firebase-applet-config.example.json firebase-applet-config.json
npm install
npm run build
npm start
# Open http://localhost:8080
```

## Headless CLI (`veridian`)

```bash
# Run a collection with an environment and emit JUnit XML + CLI output
npx veridian run examples/sample-collection.json -e examples/sample-env.json --reporters cli,junit

# Validate a collection file
npx veridian validate examples/sample-collection.json

# Convert OpenAPI 3.0 (YAML or JSON) to Collection v2.1 JSON
npx veridian convert --from openapi --to postman -i openapi.yaml -o collection.json
```

## Automated Test Suite (Unit + E2E + Chaos)

```bash
npm run test:unit    # Interpolation, pm.* sandbox, importers, codegen, semver/diff
npm run test:e2e     # Live server proxy, Auth, GraphQL, SSE, and headless CLI JUnit tests
npm run test:chaos   # SSRF blocking, hung-socket timeouts, TCP resets, 40x concurrency burst, fuzzing
npm test             # Run all 3 test tiers together
```

## Semantic Versioning & Releases

```bash
npm run release:patch   # 1.0.0 -> 1.0.1
npm run release:minor   # 1.0.0 -> 1.1.0
npm run release:major   # 1.0.0 -> 2.0.0
```

Pushing a `v*.*.*` tag automatically runs [`.github/workflows/release.yml`](.github/workflows/release.yml) (typecheck, Unit, E2E, Chaos tests, build) and publishes a GitHub Release.

---

## License & Trademark Notice

Released under the [MIT License](LICENSE).

> *Postman is a registered trademark of Postman, Inc. New Relic is a registered trademark of New Relic, Inc. Veridian is an independent open-source project and is not affiliated with, endorsed by, or sponsored by Postman, Inc. or New Relic, Inc.*
