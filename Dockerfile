FROM node:22-bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    chromium \
    fonts-liberation \
    fonts-noto-color-emoji \
    git \
    ca-certificates \
    curl \
  && rm -rf /var/lib/apt/lists/*

# Optional Treg CLI fallback (app also calls https://treg.to directly over HTTP)
RUN curl -fsSL https://treg.to/install.sh | sh || true

# yt-dlp standalone : la section Clipping télécharge les sources YouTube sans Python
RUN curl -fsSL https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux \
    -o /usr/local/bin/yt-dlp \
  && chmod +x /usr/local/bin/yt-dlp \
  && /usr/local/bin/yt-dlp --version
ENV PATH="/root/.local/bin:${PATH}"

WORKDIR /app

COPY package.json package-lock.json* ./
RUN if [ -f package-lock.json ]; then npm ci --no-audit --no-fund; else npm install --no-audit --no-fund; fi

COPY . .
RUN npm run build

ENV NODE_ENV=production \
    PORT=3000 \
    STORAGE_DIR=/app/storage \
    ALWAYS_ON_SERVER=true \
    CHROME_EXE=/usr/bin/chromium

RUN mkdir -p /app/storage/social /app/storage/renders /app/storage/projects

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD curl -fsS "http://127.0.0.1:${PORT:-3000}/api/health" || exit 1

CMD ["npm", "run", "start"]
