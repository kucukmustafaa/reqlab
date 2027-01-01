# Changelog

All notable changes to **Veridian** (`veridian`) will be documented in this file.
This project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.1.0] - 2027-01-01

### Added
- **Veridian Desktop (Electron)** for **macOS (`.dmg`/`.zip`)**, **Windows (`.exe`/portable)**, and **Linux (`.AppImage`/`.deb`)** with an embedded local engine (`ALLOW_EXTERNAL_PROXY=true`) and hardened sandboxed window (`contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`).
- Automated 3-OS **Desktop Release Pipeline** (`.github/workflows/desktop-release.yml`) building and attaching native installers to GitHub Releases.
- Desktop verification test suite (`tests/desktop.test.mjs`) integrated into CI.
- Open-source community & security standards (`SECURITY.md`, `CODE_OF_CONDUCT.md`, GitHub Issue & PR templates, and 1280×640 Social Preview banner).

### Security
- Removed server-side arbitrary JS evaluation in `/api/monitors/run` in favor of deterministic HTTP/latency/JSON contract assertions.
- Sandboxed `/mock/:slug/*` responses (`Content-Security-Policy: sandbox; default-src 'none'`, `X-Content-Type-Options: nosniff`, stripped `Set-Cookie`) and enforced global HTTP security headers.

## [1.0.0] - 2026-12-31

### Added
- **Multi-Protocol API Studio** with an observability-grade obsidian black, emerald green (`#1ce783`), and telemetry cyan (`#00d4ff`) UI supporting HTTP/REST, GraphQL, WebSocket, and Server-Sent Events (SSE).
- **CORS-Free Server Proxy** (`/api/proxy`) with TTFB/transfer timing breakdown and SSRF/metadata protection.
- **Scripting & Assertions Engine** supporting `pm.*` Pre-request and Post-response scripts (`pm.test`, `pm.expect`, dynamic variables).
- **Data-Driven Collection Runner** with multi-iteration execution, delays, CSV/JSON datasets, `--bail`, and JSON reports.
- **Live Hosted Mock Servers** (`/mock/:slug/*`) with unique slug ownership, `:param` & `*` routing, simulated latency, and hit counters.
- **Server-Side API Monitors** with uptime status, latency metrics, and persistent execution logs.
- **Semantic Collection Versioning** (`vMajor.Minor.Patch`) with branches, changelogs, visual endpoint diffs, and 1-click rollback.
- **Headless `veridian` CLI** with `cli`, `json`, and `junit` XML reporters + OpenAPI/Collection v2.1 conversion.
- **CI/CD Pipelines & Full Test Matrix**: Unit tests, E2E tests, and Chaos & Resilience tests integrated into GitHub Actions CI & Semantic Release workflows.
- **Interactive 2-Column API Documentation** generator with Markdown & OpenAPI 3.0 export and 8-language code snippets.
