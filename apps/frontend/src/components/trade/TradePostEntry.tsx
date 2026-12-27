import { useEffect, useState } from 'react';
import type { TradePostAtSpacecraftDto } from '@swuniverse/shared';
import { api } from '../../services/api';
import { HoverIcon } from '../HoverIcon';
import { TradeMenuDialog } from './TradeMenuDialog';
import { t } from '../../lib/i18n';

/** STU control_mid "Angedockt": trade menu button of the post the ship is docked at. */
export function TradePostEntry({
  shipId,
  onTransfer,
}: {
  shipId: number;
  onTransfer?: () => void;
}) {
  const [post, setPost] = useState<TradePostAtSpacecraftDto | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api
      .get<TradePostAtSpacecraftDto | null>(`/trade/spacecraft/${shipId}/post`)
      .then((next) => {
        if (!cancelled) setPost(next);
      })
      .catch(() => {
        if (!cancelled) setPost(null);
      });
    return () => {
      cancelled = true;
    };
  }, [shipId]);

  if (!post) return null;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title={t('Handel')}
        className="group inline-flex items-center gap-1 text-swu-muted hover:text-swu-accent"
      >
        <HoverIcon
          src="/assets/buttons/menu_trade0.png"
          hoverSrc="/assets/buttons/menu_trade1.png"
        />
        {t('Handelstransferfenster öffnen')}
      </button>
      {open && (
        <TradeMenuDialog
          shipId={shipId}
          tradePostId={post.tradePostId}
          onClose={() => setOpen(false)}
          onTransfer={() => onTransfer?.()}
        />
      )}
    </>
  );
}
