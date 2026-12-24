# =============================================================================
# BugScoutWeb — Unified Production Dockerfile untuk Server MSS (Port 5001)
# Stage 1: Build React Frontend (Vite + Tailwind + Three.js + Face-API models)
# Stage 2: Runtime Node.js + Playwright Chromium + Backend API + SPA Static
# =============================================================================

FROM node:20-slim AS frontend-builder
WORKDIR /build/frontend

COPY frontend/package*.json ./
RUN npm ci

COPY frontend/ ./
# Gunakan same-origin /api agar mulus di balik Cloudflare Tunnel (https://bugscout.xie.my.id)
ENV VITE_API_BASE_URL=/api
RUN npm run build

# -----------------------------------------------------------------------------
# Production Runtime (sudah termasuk Playwright Chromium + system libraries)
# -----------------------------------------------------------------------------
FROM mcr.microsoft.com/playwright:v1.51.1-jammy
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=5001
ENV USE_REDIS_QUEUE=false
ENV STORAGE_DIR=/app/storage
ENV BOT_HEADLESS=true

# Install dependensi produksi backend & worker
COPY backend/package*.json ./backend/
RUN cd backend && npm ci --omit=dev

COPY worker/package*.json ./worker/
RUN cd worker && npm ci --omit=dev

# Salin source code backend, worker, database migrations, dan hasil build React
COPY backend/src ./backend/src
COPY worker/src ./worker/src
COPY database ./database
COPY --from=frontend-builder /build/frontend/dist ./frontend/dist

RUN mkdir -p /app/storage/screenshots

EXPOSE 5001

CMD ["node", "backend/src/index.js"]
