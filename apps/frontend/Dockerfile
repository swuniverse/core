FROM node:24-alpine AS base
WORKDIR /app

FROM base AS deps
COPY package.json package-lock.json ./
COPY apps/frontend/package.json ./apps/frontend/
COPY packages/shared/package.json ./packages/shared/
RUN npm ci --ignore-scripts

FROM base AS build
COPY --from=deps /app/node_modules ./node_modules
COPY package.json package-lock.json nx.json tsconfig.base.json tsconfig.json ./
COPY apps/frontend ./apps/frontend
COPY packages ./packages
COPY assets ./assets
COPY game-data ./game-data
RUN npx nx sync && npx nx build frontend

FROM caddy:2-alpine AS production
ARG RELEASE_ID=dev
LABEL org.opencontainers.image.revision=$RELEASE_ID
COPY --from=build /app/apps/frontend/dist /srv
COPY --link assets /srv/assets
RUN printf '%s' "$RELEASE_ID" > /srv/release-id && cd /srv && find assets -type f ! -path '*/.git/*' -print0 | sort -z | xargs -0 sha256sum > assets.sha256
COPY --from=build /app/apps/frontend/Caddyfile /etc/caddy/Caddyfile
EXPOSE 5173
