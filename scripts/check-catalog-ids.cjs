const fs = require('node:fs');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const snapshot = JSON.parse(fs.readFileSync('game-data/snapshots/catalog-v1.json', 'utf8'));
const manifest = require('../apps/backend/src/database/migrations/support/swu-catalog-ids.json');
assert.equal(snapshot.formatVersion, 1);
const d = snapshot.domains;
const sets = Object.fromEntries(Object.entries(manifest).filter(([, value]) => value.map).map(([key, value]) => [key, new Set(Object.values(value.map))]));
const ranges = [], seen = new Set();
for (const [domain, value] of Object.entries(manifest)) {
  if (!value.map) continue;
  assert(ranges.every(([lo, hi]) => value.end < lo || value.start > hi), domain);
  ranges.push([value.start, value.end]);
  for (const id of Object.values(value.map)) {
    assert(Number.isInteger(id) && id >= value.start && id <= value.end && !seen.has(id), domain+'/'+id);
    seen.add(id);
  }
}
for (const [domain, rows, field] of [
  ['commodity',d.commodities.commodities,'id'], ['building',d.buildings.buildings,'id'],
  ['buildingFunction',d.buildings.functions,'id'], ['torpedo',d.trade_torpedoes.torpedoes,'id'],
  ['fieldRule',d.field_rules.rules,'id'], ['upgrade',d.upgrades.upgrades,'id'],
  ['technology',d.research.technologies,'id'], ['colonyClass',d.colonies.classes,'classId'],
  ['surface',d.field_rules.surfaceTypes,'id'],
]) assert.deepEqual(new Set(rows.map(row => row[field])), sets[domain], domain);
assert.deepEqual(new Set(d.upgrades.terraforming.filter(row => /^\d+$/.test(row.id)).map(row => Number(row.id))), sets.terraforming, 'terraforming');
const terrain = new Set(d.surfaces.tiles.map(row => row.key));
const classes = new Set(d.ship_building.shipClasses.map(row => row.key));
const modules = new Set(Object.values(d.fabrication.modules).flat().map(row => row.name));
const scalar = {commodityId:'commodity',outputCommodityId:'commodity',hangarCommodityId:'commodity',mappedCommodityId:'commodity',lifeStandardCommodityId:'commodity',primaryEffectCommodityId:'commodity',secondaryEffectCommodityId:'commodity',buildingId:'building',fromBuildingId:'building',toBuildingId:'building',alternateBuildingId:'building',researchId:'technology',unlockTechId:'technology',techId:'technology',airfieldFunctionId:'buildingFunction',surfaceTypeId:'surface',numericId:'surface',fieldtype:'surface',defaultClassId:'colonyClass'};
const arrays = {buildingFunctionIds:'buildingFunction',allowedBuildingFunctionIds:'buildingFunction',functions:'buildingFunction',techIds:'technology',workerBuildingIds:'building',housingBuildingIds:'building',colonizeableFields:'surface',specialModuleCommodityIds:'commodity',defaultModuleCommodityIds:'commodity'};
let checked = 0;
function reference(domain,value,path) { if(value===null || value===undefined) return; assert(sets[domain].has(value),`${path}: unknown ${domain} ${value}`); checked++; }
function walk(value,path='domains') {
  if(Array.isArray(value)) {value.forEach((row,index)=>walk(row,path+'['+index+']'));return;}
  if(!value || typeof value!=='object') return;
  for(const [key,child] of Object.entries(value)) {
    const p=path+'.'+key;
    assert(!key.startsWith('stuSource') && !['stuName','stuRawName','stuModuleId','rawName','costSource','durationSource','source','crewFromClass','classCrewMin','classCrewMax'].includes(key),p+': provenance');
    if(scalar[key]) reference(scalar[key],child,p);
    if(arrays[key] && Array.isArray(child)) child.filter(id=>typeof id==='number').forEach(id=>reference(arrays[key],id,p));
    if(['fromFieldType','toFieldType'].includes(key)) assert(terrain.has(child),p+': terrain '+child);
    if(key==='allowedFieldTypes' && Array.isArray(child)) child.filter(id=>typeof id==='number').forEach(id=>reference('surface',id,p));
    if(key==='shipClassKey') assert(classes.has(child),p+': class '+child);
    if(key==='classId' && /surfaces|colonies/.test(path)) reference('colonyClass',child,p);
    if(key==='unlocks' && child) {
      for(const id of child.buildings??[])reference('building',id,p);
      for(const id of child.colonyTypes??[])reference('colonyClass',id,p);
      for(const name of child.shipClasses??[])assert(classes.has(name),p+': '+name);
      for(const name of child.modules??[])assert(modules.has(name),p+': '+name);
    }
    walk(child,p);
  }
}
walk(d);
for(const [id,functions] of Object.entries(d.buildings.buildingFunctions)){reference('building',Number(id),'building functions');for(const fn of functions)reference('buildingFunction',fn,'building functions');}
for(const row of d.field_rules.rules)reference('surface',row.type,'field rule');
for(const key of Object.keys(d.field_rules.tiles))assert(terrain.has(key),'category terrain '+key);
for(const row of d.surfaces.tiles) if(row.numericId!==null) assert.equal(row.key,String(row.numericId));
for(const id of d.trade_torpedoes.trade.networks) reference('tradeNetwork',id,'basic trade');
const assets = JSON.parse(fs.readFileSync('assets/generated/swu-db-catalog-v1/manifest.json','utf8'));
for(const row of assets.files) {
  const hash = file => crypto.createHash('sha256').update(fs.readFileSync('assets/'+file)).digest('hex');
  assert.equal(hash(row.source),row.sha256,row.source);assert.equal(hash(row.target),row.sha256,row.target);
}
console.log(`${seen.size} distinct SWU IDs, ${checked} catalog references and ${assets.files.length} asset variants checked from JSON/DB snapshot`);
console.log(`Historical missing artwork: ${assets.missingHistoricalSources.length} research images, ${assets.missingHistoricalTerrainSources.length} terrain image`);
