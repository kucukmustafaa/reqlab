# Changelog

All notable changes to **Veridian** (`veridian-api`) will be documented in this file.
This project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] - 2026-12-31

### Added
- **Multi-Protocol API Studio** with New Relic-inspired obsidian black, emerald green (`#1ce783`), and telemetry cyan (`#00d4ff`) UI supporting HTTP/REST, GraphQL, WebSocket, and Server-Sent Events (SSE).
- **CORS-Free Server Proxy** (`/api/proxy`) with TTFB/transfer timing breakdown and SSRF/metadata protection.
- **Scripting & Assertions Engine** supporting `pm.*` Pre-request and Post-response scripts (`pm.test`, `pm.expect`, dynamic variables).
- **Data-Driven Collection Runner** with multi-iteration execution, delays, CSV/JSON datasets, `--bail`, and JSON reports.
- **Live Hosted Mock Servers** (`/mock/:slug/*`) with unique slug ownership, `:param` & `*` routing, simulated latency, and hit counters.
- **Server-Side API Monitors** with uptime status, latency metrics, and persistent execution logs.
- **Semantic Collection Versioning** (`vMajor.Minor.Patch`) with branches, changelogs, visual endpoint diffs, and 1-click rollback.
- **Headless `veridian` CLI** with `cli`, `json`, and `junit` XML reporters + OpenAPI/Collection v2.1 conversion.
- **CI/CD Pipelines & Full Test Matrix**: Unit tests, E2E tests, and Chaos & Resilience tests integrated into GitHub Actions CI & Semantic Release workflows.
- **Interactive 2-Column API Documentation** generator with Markdown & OpenAPI 3.0 export and 8-language code snippets.
