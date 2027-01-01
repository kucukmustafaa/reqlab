# Contributing to ReqLab

We welcome contributions from the open-source community!

## Local Setup (Zero External Dependencies)

1. Fork the repository and create a branch (`git checkout -b feat/your-feature`).
2. Install dependencies and run the full verification suite:
   ```bash
   npm install
   npm run typecheck
   npm test
   npm run build
   ```
3. Start the local studio (`npm start` or `node bin/reqlab.js start`) — workspace data is saved locally to `~/.reqlab`.
4. Commit using Conventional Commits (`feat:`, `fix:`, `docs:`, `test:`, `chore:`).
5. Open a Pull Request — `.github/workflows/ci.yml` automatically runs static checks, Unit tests, Desktop tests, E2E + CLI JUnit smoke tests, and Chaos tests.
