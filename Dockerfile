# =============================================================================
# BugScoutWeb — Unified Production Dockerfile untuk Server MSS (Port 5001)
# Mendukung Playwright Chromium + Auto-Deploy 1-Klik (/api/mss-deploy)
# =============================================================================

FROM mcr.microsoft.com/playwright:v1.51.1-jammy
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=5001
ENV USE_REDIS_QUEUE=false
ENV STORAGE_DIR=/app/storage
ENV BOT_HEADLESS=true

# Pastikan git tersedia untuk fitur 1-klik auto-deploy (/api/mss-deploy)
RUN apt-get update && apt-get install -y --no-install-recommends git && rm -rf /var/lib/apt/lists/*

# Install dependensi backend, worker, dan frontend (agar /api/mss-deploy bisa rebuild React)
COPY backend/package*.json ./backend/
RUN cd backend && npm ci --omit=dev

COPY worker/package*.json ./worker/
RUN cd worker && npm ci --omit=dev

COPY frontend/package*.json ./frontend/
RUN cd frontend && npm ci

# Salin seluruh source code & build React SPA
COPY . .
RUN cd frontend && VITE_API_BASE_URL=/api npm run build

RUN mkdir -p /app/storage/screenshots

EXPOSE 5001

CMD ["node", "backend/src/index.js"]
