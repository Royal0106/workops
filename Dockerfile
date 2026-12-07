# Production image: one NestJS process serves the React build AND the REST API (same origin).
# Browser -> NestJS (React + /api) -> PostgreSQL

# ---- 1. Build the React frontend ------------------------------------------------------
FROM node:22-bookworm-slim AS frontend
ENV SCARF_ANALYTICS=false
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# ---- 2. Build the NestJS backend ------------------------------------------------------
FROM node:22-bookworm-slim AS backend
ENV SCARF_ANALYTICS=false
WORKDIR /app/backend
COPY backend/package.json backend/package-lock.json ./
RUN npm ci
COPY backend/ ./
RUN npx prisma generate && npm run build && npm prune --omit=dev

# ---- 3. Runtime -----------------------------------------------------------------------
FROM node:22-bookworm-slim AS runtime
ENV NODE_ENV=production
RUN apt-get update -y && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=backend --chown=node:node /app/backend/node_modules ./node_modules
COPY --from=backend --chown=node:node /app/backend/dist ./dist
COPY --from=backend --chown=node:node /app/backend/prisma ./prisma
COPY --from=backend --chown=node:node /app/backend/prisma.config.ts /app/backend/package.json ./
COPY --from=frontend --chown=node:node /app/frontend/dist ./public
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
# Apply pending migrations (never resets data), optionally seed demo data, then start.
# On Railway you can instead set the Pre-Deploy Command to `npm run db:migrate:deploy`.
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/prisma/seed.js --if-enabled && node dist/main"]
