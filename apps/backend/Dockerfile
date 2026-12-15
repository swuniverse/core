FROM node:24-alpine AS base
WORKDIR /app

FROM base AS deps
COPY package.json package-lock.json ./
COPY apps/backend/package.json ./apps/backend/
COPY apps/frontend/package.json ./apps/frontend/
COPY packages/shared/package.json ./packages/shared/
RUN npm ci --ignore-scripts

FROM base AS build
COPY --from=deps /app/node_modules ./node_modules
COPY package.json package-lock.json nx.json tsconfig.base.json tsconfig.json ./
COPY apps/backend ./apps/backend
COPY packages ./packages
RUN npx nx sync && npx nx build backend

FROM base AS production
COPY --from=deps /app/node_modules ./node_modules
COPY --from=build /app/apps/backend/dist ./dist
COPY --from=build /app/apps/backend/src ./apps/backend/src
COPY --from=build /app/apps/backend/tsconfig*.json ./apps/backend/
COPY --from=build /app/packages ./packages
COPY --from=build /app/tsconfig.base.json /app/tsconfig.json /app/package.json ./
COPY scripts/deployment/backend-entrypoint.sh ./backend-entrypoint.sh
COPY game-data ./game-data
RUN DATABASE_URL=postgresql://unused:unused@127.0.0.1:5432/unused TS_NODE_PROJECT=apps/backend/tsconfig.app.json TS_NODE_TRANSPILE_ONLY=true TS_NODE_COMPILER_OPTIONS='{"module":"commonjs","moduleResolution":"node10","customConditions":null}' node --require ts-node/register --require tsconfig-paths/register apps/backend/src/database/migration-manifest.ts
# Git-Tag oder kurzer Commit-Hash aus deploy.yml; ohne Build-Arg „dev“.
ARG APP_VERSION=dev
ARG RELEASE_ID=dev
ENV APP_VERSION=$APP_VERSION
ENV RELEASE_ID=$RELEASE_ID
LABEL org.opencontainers.image.revision=$RELEASE_ID
EXPOSE 3001
CMD ["sh", "backend-entrypoint.sh"]
