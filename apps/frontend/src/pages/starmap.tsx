import { useSearchParams } from 'react-router-dom';
import { PageHeader } from '../components/PageHeader';
import { StarmapView, type StarmapTarget } from '../components/starmap/StarmapView';
import { t } from '../lib/i18n';

function parseStarmapUrlTarget(searchParams: URLSearchParams): StarmapTarget | null {
  const layerId = Number(searchParams.get('layer'));
  const x = Number(searchParams.get('x'));
  const y = Number(searchParams.get('y'));
  return [layerId, x, y].every(Number.isSafeInteger) && layerId > 0 && x > 0 && y > 0
    ? { layerId, x, y }
    : null;
}

export function StarmapPage() {
  const [searchParams] = useSearchParams();
  return (
    <div className="flex flex-col p-4 gap-3 max-lg:px-0 lg:h-[calc(100svh-60px)]">
      <div className="shrink-0">
        <PageHeader segments={[{ label: t('Karte') }]} />
      </div>
      <StarmapView
        target={parseStarmapUrlTarget(searchParams)}
        openFront={searchParams.get('front') === '1'}
      />
    </div>
  );
}
