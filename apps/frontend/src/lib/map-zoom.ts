/**
 * STU `updateScaleBounds`: zooming out stops once the whole map fits the viewport.
 * Null while the viewport has no size yet; callers then keep their fixed lower bound.
 */
export function fitScale(
  view: { width: number; height: number },
  map: { width: number; height: number },
): number | null {
  const scale = Math.min(view.width / map.width, view.height / map.height);
  return Number.isFinite(scale) && scale > 0 ? scale : null;
}
