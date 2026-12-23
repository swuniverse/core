FROM node:24-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/admin-mcp/package.json apps/admin-mcp/
RUN npm ci -w @org/admin-mcp --omit=dev --ignore-scripts --no-audit --no-fund && npm cache clean --force
WORKDIR /app/apps/admin-mcp
COPY apps/admin-mcp/analysis.mjs apps/admin-mcp/tools.mjs apps/admin-mcp/http.mjs apps/admin-mcp/remote.mjs apps/admin-mcp/map.sql ./
USER node
CMD ["node", "remote.mjs"]
