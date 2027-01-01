# syntax=docker/dockerfile:1

# ── Stage 1: Build Vite Frontend ──────────────────────────────────────────────
FROM node:26-alpine AS builder

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY index.html vite.config.ts tsconfig.json ./
COPY public ./public
COPY shared ./shared
COPY src ./src

RUN npm run build

# ── Stage 2: Minimal Production Runtime (Zero Cloud Lock-In) ──────────────────
FROM node:26-alpine AS runtime

LABEL org.opencontainers.image.title="ReqLab" \
      org.opencontainers.image.description="Local-first open-source Desktop, Web, Docker & CLI Postman alternative with live mock servers, semantic versioning, and CI/CD test runner." \
      org.opencontainers.image.url="https://github.com/kucukmustafaa/reqlab" \
      org.opencontainers.image.source="https://github.com/kucukmustafaa/reqlab" \
      org.opencontainers.image.licenses="MIT"

WORKDIR /app

ENV NODE_ENV=production \
    PORT=8080 \
    HOST=0.0.0.0 \
    REQLAB_DATA_DIR=/app/data

RUN mkdir -p /app/data && chown -R node:node /app
USER node

COPY --chown=node:node package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY --chown=node:node server.js ./
COPY --chown=node:node bin ./bin
COPY --chown=node:node shared ./shared
COPY --chown=node:node --from=builder /app/dist ./dist

VOLUME ["/app/data"]
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 8080) + '/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server.js"]
