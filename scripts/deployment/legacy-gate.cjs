'use strict';
// Compatibility fence for the first rollback to an image built before 02g10.
// Mounted read-only into that image; it never changes stored game data.
const fs = require('node:fs');
const directory = process.env.DEPLOYMENT_STATE_DIR;
if (!directory) throw new Error('Legacy deployment state directory required');
function paused() {
  try {
    return fs.readdirSync(directory).includes('maintenance');
  } catch { return true; }
}
const bootstrapNames = new Set([
  'NpcAccountService', 'AdminBootstrapService', 'NpcFleetService', 'ResearchRetirementService',
  'BasicTradeService', 'TradePostSeedService', 'DatabaseCompletionService',
  'CrewPositionStaffingService', 'ShipGiftService', 'BuildingRetirementService',
]);
const bootstrapQueue = [];
let bootstrapTimer;
let bootstrapDraining = false;
function deferBootstrap(work) {
  bootstrapQueue.push(work);
  if (bootstrapTimer) return;
  bootstrapTimer = setInterval(async () => {
    if (bootstrapDraining || paused()) return;
    bootstrapDraining = true;
    try {
      while (bootstrapQueue.length && !paused()) {
        const job = bootstrapQueue.shift();
        try { await job(); }
        catch { console.error('Deferred legacy initialization failed'); }
      }
    } finally {
      bootstrapDraining = false;
      if (!bootstrapQueue.length) { clearInterval(bootstrapTimer); bootstrapTimer = undefined; }
    }
  }, 1000);
  bootstrapTimer.unref();
}
const { SchedulerOrchestrator } = require('@nestjs/schedule/dist/scheduler.orchestrator');
for (const key of ['addCron', 'addInterval', 'addTimeout']) {
  const original = SchedulerOrchestrator.prototype[key];
  if (typeof original !== 'function') throw new Error('Unsupported legacy scheduler');
  SchedulerOrchestrator.prototype[key] = function (callback, ...arguments_) {
    return original.call(this, function (...values) {
      if (!paused()) return callback.apply(this, values);
    }, ...arguments_);
  };
}
const { NestFactory } = require('@nestjs/core');
const create = NestFactory.create;
NestFactory.create = async function (...arguments_) {
  const app = await create.apply(this, arguments_);
  if (typeof app.container?.getModules !== 'function') throw new Error('Unsupported legacy Nest container');
  const seen = new WeakSet();
  for (const module of app.container.getModules().values()) {
    for (const provider of module.providers.values()) {
      const instance = provider.instance;
      if (!instance || !bootstrapNames.has(instance.constructor.name) || seen.has(instance)) continue;
      seen.add(instance);
      for (const hook of ['onModuleInit', 'onApplicationBootstrap']) {
        const original = instance[hook];
        if (typeof original !== 'function') continue;
        instance[hook] = function (...values) {
          if (!paused()) return original.apply(this, values);
          deferBootstrap(() => original.apply(this, values));
          return Promise.resolve();
        };
      }
    }
  }
  app.use((request, response, next) => {
    if (request.method === 'GET' && request.path === '/api/factions') return next();
    if (!paused()) return next();
    response.setHeader('Retry-After', '60');
    response.status(503).json({ code: 'DEPLOYMENT_MAINTENANCE' });
  });
  return app;
};
const { Server } = require('socket.io');
const of = Server.prototype.of;
Server.prototype.of = function (...arguments_) {
  const namespace = of.apply(this, arguments_);
  namespace.use((_client, next) => next(paused() ? new Error('DEPLOYMENT_MAINTENANCE') : undefined));
  return namespace;
};
