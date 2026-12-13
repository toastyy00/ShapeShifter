# syntax=docker/dockerfile:1

# ---------- build ----------
FROM node:22-alpine AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
RUN apk add --no-cache libc6-compat python3 make g++
# tsconfig.base.json is required by every workspace tsconfig.
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages ./packages
RUN npm ci --include=dev
RUN npm run build:core
RUN npm run build --workspace @autoreshape/bot
RUN npm run build --workspace @autoreshape/dashboard

# Next standalone does not include static assets.
RUN cp -r packages/dashboard/.next/static \
      packages/dashboard/.next/standalone/packages/dashboard/.next/static

# Drop dev deps, build caches, and everything only the dashboard uses from the
# shared node_modules (standalone carries its own traced copy).
RUN npm prune --omit=dev \
 && npm cache clean --force \
 && rm -rf \
      node_modules/next node_modules/@next node_modules/react node_modules/react-dom \
      node_modules/@img node_modules/sharp node_modules/caniuse-lite node_modules/styled-jsx \
      node_modules/client-only node_modules/@swc node_modules/@emnapi node_modules/typescript \
      packages/dashboard/.next/standalone/node_modules/typescript \
      packages/dashboard/.next/standalone/node_modules/@img \
      packages/dashboard/.next/standalone/node_modules/sharp \
      packages/dashboard/.next/standalone/node_modules/@emnapi \
      packages/dashboard/.next/cache \
      node_modules/.cache \
 && find node_modules packages/dashboard/.next/standalone/node_modules \
      packages/core/dist packages/bot/dist \
      -type f \( -name '*.map' -o -name '*.md' -o -name '*.d.ts' \) -delete \
 && find node_modules packages/dashboard/.next/standalone/node_modules \
      -type d \( -name test -o -name tests -o -name __tests__ -o -name docs -o -name examples \) \
      -prune -exec rm -rf {} +

FROM node:22-alpine AS runtime
WORKDIR /app
RUN apk add --no-cache libc6-compat \
 && rm -rf /var/cache/apk/* /usr/local/include/node /usr/local/lib/node_modules \
      /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack \
      /usr/local/bin/yarn /usr/local/bin/pnpm /opt/yarn*
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1

# Dashboard: Next standalone server + static files.
COPY --from=build /app/packages/dashboard/.next/standalone/. /app/
# Bot/core compiled output (must exist before node_modules workspace symlinks).
COPY --from=build /app/packages/bot/package.json /app/packages/bot/package.json
COPY --from=build /app/packages/bot/dist /app/packages/bot/dist
COPY --from=build /app/packages/core/package.json /app/packages/core/package.json
COPY --from=build /app/packages/core/dist /app/packages/core/dist
COPY --from=build /app/packages/dashboard/package.json /app/packages/dashboard/package.json
# Bot/core production deps.
COPY --from=build /app/node_modules/. /app/node_modules/

CMD ["node", "-e", "console.log('start bot/dashboard via docker compose')"]
