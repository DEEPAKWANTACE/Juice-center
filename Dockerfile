# syntax=docker/dockerfile:1
# Single image: build once, run migrations + bootstrap + `next start` on boot.
# NOTE: `next/font/google` downloads Geist at BUILD time, so the build needs internet access.

FROM node:22-bookworm-slim AS base
ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /app
# Prisma needs OpenSSL at runtime
RUN apt-get update -y && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*

# ---- install all dependencies (build needs devDependencies like typescript/tailwind)
FROM base AS deps
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci

# ---- build
FROM base AS build
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# The build needs no real secrets or database. These placeholders are passed inline for the build
# command only, so they are not stored as image ENV.
RUN DATABASE_URL="postgresql://build:build@localhost:5432/build" \
    AUTH_SECRET="build-time-placeholder-build-time-placeholder" \
    PUBLIC_BASE_URL="http://localhost:3000" \
    sh -c "npx prisma generate && npm run build"

# ---- production dependencies only (prisma CLI + tsx are regular dependencies: needed at start)
FROM base AS prod-deps
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci --omit=dev && npx prisma generate

# ---- runtime
FROM base AS runtime
ENV NODE_ENV=production \
    PORT=3000 \
    UPLOAD_DIR=/data/uploads
# Run as an unprivileged user; /data is where the persistent volume is mounted
RUN useradd --system --uid 1001 --create-home app && mkdir -p /data/uploads && chown -R app:app /data /app
COPY --from=prod-deps --chown=app:app /app/node_modules ./node_modules
COPY --from=build --chown=app:app /app/.next ./.next
COPY --chown=app:app public ./public
COPY --chown=app:app prisma ./prisma
COPY --chown=app:app scripts ./scripts
COPY --chown=app:app lib ./lib
COPY --chown=app:app package.json next.config.ts tsconfig.json ./
USER app
EXPOSE 3000
VOLUME ["/data"]
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["npm", "run", "start:prod"]
