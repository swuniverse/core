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
COPY game-data ./game-data
# Git-Tag oder kurzer Commit-Hash aus deploy.yml; ohne Build-Arg „dev“.
ARG APP_VERSION=dev
ENV APP_VERSION=$APP_VERSION
EXPOSE 3001
CMD ["node", "dist/main.js"]
