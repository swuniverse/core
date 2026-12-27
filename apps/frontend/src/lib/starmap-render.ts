import { isStarObject, type StarmapSystemGridDto, type StarmapSystemListItemDto } from '@swuniverse/shared';
import { t } from './i18n';
export { buildStarTileLayers, calculateFallbackBinaryStarCenters, calculateRenderedStarAreaSize, getStarTileIdAt, isStarObject, type StarTileLayer } from '@swuniverse/shared';

export const STARMAP_CELL_SIZE = 30;
export type InlineSystemPlacement = {
  fieldPixelSize: number;
  frame: { x: number; y: number; width: number; height: number };
  grid: { x: number; y: number; width: number; height: number };
};
export const canLoadInlineSystem = (system: { isMapOnly?: boolean }) => !system.isMapOnly;
export function getInlineSystemPlacement(systemGrid: Pick<StarmapSystemGridDto, 'system'>, anchor: Pick<StarmapSystemListItemDto, 'cx' | 'cy'>): InlineSystemPlacement {
  const { maxX, maxY } = systemGrid.system;
  const fieldPixelSize = STARMAP_CELL_SIZE / (Math.max(maxX, maxY) + 2);
  const width = maxX * fieldPixelSize;
  const height = maxY * fieldPixelSize;
  const x = (anchor.cx - 1) * STARMAP_CELL_SIZE;
  const y = (anchor.cy - 1) * STARMAP_CELL_SIZE;
  return { fieldPixelSize, frame: { x, y, width: STARMAP_CELL_SIZE, height: STARMAP_CELL_SIZE }, grid: { x: x + (STARMAP_CELL_SIZE - width) / 2, y: y + (STARMAP_CELL_SIZE - height) / 2, width, height } };
}

export const OBJECT_TYPE_ICONS: Record<number, string> = { 1: '🪐', 2: '🌙', 3: '☄️' };
export const OBJECT_TYPE_NAMES: Record<number, string> = { get 1() { return t('Planet'); }, get 2() { return t('Mond'); }, get 3() { return t('Asteroid'); } };
export const SYSTEM_FIELD_STYLES: Record<string, string> = { EMPTY_SPACE: 'bg-slate-950/80 border-slate-800 text-slate-500', STAR_CORE: 'bg-amber-500/60 border-amber-300 text-amber-100', PLANET_ORBIT: 'bg-sky-900/70 border-sky-500 text-sky-100', MOON_ORBIT: 'bg-indigo-900/70 border-indigo-400 text-indigo-100', ASTEROID_CLUSTER: 'bg-stone-800/70 border-stone-500 text-stone-100', NEBULA: 'bg-fuchsia-900/60 border-fuchsia-500 text-fuchsia-100' };
export const SECTOR_OVERLAY_STYLES: Record<string, string> = { EMPTY_SPACE: 'bg-slate-950/20', DEEP_SPACE: 'bg-slate-950/60', NEBULA: 'bg-fuchsia-900/35 shadow-[0_0_12px_rgba(217,70,239,0.25)]', ASTEROID_FIELD: 'bg-stone-800/35', ASTEROID_CLUSTER: 'bg-stone-800/35', STAR_SYSTEM: 'bg-amber-500/10' };
export function getObjectTypeName(objectType: number, classId?: number | null): string { if (classId === 9001) return t('Stern A'); if (classId === 9002) return t('Stern B'); if (isStarObject(classId)) return t('Stern'); return OBJECT_TYPE_NAMES[objectType] ?? t('Objekt'); }
export const getSystemFieldClasses = (key: string | undefined) => SYSTEM_FIELD_STYLES[key ?? ''] || 'bg-swu-bg border-swu-border/40 text-swu-muted';
export const getSectorFieldClasses = (isActive: boolean) => ['relative h-7 w-7 border-0 text-[10px] flex items-center justify-center transition-all bg-center overflow-hidden', isActive ? 'ring-2 ring-swu-accent z-10' : ''].join(' ');
