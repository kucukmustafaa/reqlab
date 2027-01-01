# Security Policy

## Supported Versions

| Version | Supported |
| --- | --- |
| `1.x` | Yes |

## Reporting a Vulnerability

If you discover a security vulnerability in **Veridian**, please **do not** open a public GitHub issue.

Instead, report it privately via GitHub Security Advisories:
- Go to **Security → Advisories → Report a vulnerability** in the repository.

We will acknowledge your report within 48 hours and work with you on a coordinated fix and release.

## Built-In Security Architecture

- **SSRF Protection:** Blocks cloud metadata (`169.254.169.254`, `metadata.google.internal`) and non-HTTP(S) protocols.
- **Zero-Egress Hosted Mode:** Public cloud deployments disable third-party server proxying by default (`ALLOW_EXTERNAL_PROXY` opt-in for self-hosting).
- **Sandboxed Mock Server:** `/mock/:slug/*` enforces `Content-Security-Policy: sandbox; default-src 'none'`, `X-Content-Type-Options: nosniff`, and strips `Set-Cookie`.
- **No Server-Side User `eval`:** Backend monitors run deterministic contract assertions only; `pm.*` JS runs strictly in the user's own browser or local CLI/Desktop runtime.
- **Hardened Electron Desktop:** Runs with `contextIsolation: true`, `nodeIntegration: false`, and `sandbox: true`.
