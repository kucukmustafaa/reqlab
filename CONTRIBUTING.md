# Contributing to Veridian

We welcome contributions from the open-source community!

## Local Setup

1. Fork the repository and create a branch (`git checkout -b feat/your-feature`).
2. Copy the example config templates if running locally:
   ```bash
   cp firebase-applet-config.example.json firebase-applet-config.json
   cp .firebaserc.example .firebaserc
   ```
3. Install dependencies and run the full verification suite:
   ```bash
   npm install
   npm run typecheck
   npm run test:unit
   npm run test:e2e
   npm run test:chaos
   npm run build
   ```
4. Commit using Conventional Commits (`feat:`, `fix:`, `docs:`, `test:`, `chore:`).
5. Open a Pull Request — `.github/workflows/ci.yml` automatically runs static checks, Unit tests, E2E + CLI JUnit smoke tests, and Chaos tests.
