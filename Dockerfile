# syntax=docker/dockerfile:1

# ── Stage 1: Build Vite Frontend ──────────────────────────────────────────────
FROM node:22-alpine AS builder

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY index.html vite.config.ts tsconfig.json ./
COPY public ./public
COPY shared ./shared
COPY src ./src
COPY firebase-applet-config.example.json ./firebase-applet-config.json

RUN npm run build

# ── Stage 2: Minimal Production Runtime ───────────────────────────────────────
FROM node:22-alpine AS runtime

LABEL org.opencontainers.image.title="ReqLab" \
      org.opencontainers.image.description="Open-source Desktop, Web & CLI API studio, live mock server, semantic versioning, and CI/CD test runner." \
      org.opencontainers.image.url="https://github.com/kucukmustafaa/reqlab" \
      org.opencontainers.image.source="https://github.com/kucukmustafaa/reqlab" \
      org.opencontainers.image.licenses="MIT"

WORKDIR /app

ENV NODE_ENV=production \
    PORT=8080 \
    HOST=0.0.0.0

RUN chown node:node /app
USER node

COPY --chown=node:node package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY --chown=node:node server.js firebase-applet-config.example.json ./
COPY --chown=node:node bin ./bin
COPY --chown=node:node shared ./shared
COPY --chown=node:node --from=builder /app/dist ./dist

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 8080) + '/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server.js"]
