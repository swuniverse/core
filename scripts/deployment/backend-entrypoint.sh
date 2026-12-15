#!/bin/sh
set -eu
export TS_NODE_PROJECT=apps/backend/tsconfig.app.json
export TS_NODE_TRANSPILE_ONLY=true
export TS_NODE_COMPILER_OPTIONS='{"module":"commonjs","moduleResolution":"node10","customConditions":null}'
node --require ts-node/register --require tsconfig-paths/register apps/backend/src/database/deployment-cli.ts check
exec node dist/main.js
