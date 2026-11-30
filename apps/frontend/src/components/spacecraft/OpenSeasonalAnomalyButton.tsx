import { useState } from 'react';
import type { AnomalyViewDto } from '@swuniverse/shared';
import { api } from '../../services/api';
import { useToast } from '../Toast';
export function OpenSeasonalAnomalyButton({
  shipId,
  anomaly,
  onUpdate,
}: {
  shipId: number;
  anomaly: AnomalyViewDto;
  onUpdate: () => void | Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  if (!anomaly.canOpen || !anomaly.id) return null;
  const open = async () => {
    setBusy(true);
    try {
      const result = await api.post<{ message: string }>(
        `/spacecraft/${shipId}/anomaly/${anomaly.id}/open`,
        {},
      );
      toast.info(result.message);
      await onUpdate();
    } catch (e) {
      toast.error(
        e instanceof Error
          ? e.message
          : 'Anomalie konnte nicht geöffnet werden.',
      );
    } finally {
      setBusy(false);
    }
  };
  return (
      <button
        type="button"
        className="ml-2 rounded border border-swu-border px-2 py-1 text-swu-accent"
        disabled={busy}
        aria-label={`${anomaly.name} öffnen`}
        onClick={() => void open()}
      >
        {busy ? 'Öffnen…' : 'Öffnen'}
      </button>
  );
}
