import { useCallback, useId, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { t } from '../../../lib/i18n';

export type FloatingPanelPosition = { x: number; y: number };
const DEFAULT_POSITION: FloatingPanelPosition = { x: 64, y: 80 };

export function FloatingPanel({
  title,
  summary,
  initialPosition = DEFAULT_POSITION,
  onClose,
  children,
}: {
  title: string;
  summary: ReactNode;
  initialPosition?: FloatingPanelPosition;
  onClose: () => void;
  children: ReactNode;
}) {
  const titleId = useId();
  const bodyId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ pointerId: number; x: number; y: number } | null>(null);
  const [pos, setPos] = useState({ x: 16, y: 80 });
  const [mobile, setMobile] = useState(() => window.innerWidth < 768);
  const [collapsed, setCollapsed] = useState(false);
  const [mobileHeight, setMobileHeight] = useState(0);

  const clamp = useCallback(
    (x: number, y: number) => ({
      x: Math.max(
        16,
        Math.min(
          x,
          window.innerWidth - (panelRef.current?.offsetWidth ?? 420) - 16,
        ),
      ),
      y: Math.max(
        16,
        Math.min(
          y,
          window.innerHeight - (panelRef.current?.offsetHeight ?? 0) - 16,
        ),
      ),
    }),
    [],
  );

  useLayoutEffect(() => {
    setPos(clamp(initialPosition.x, initialPosition.y));
    const resize = () => {
      setMobile(window.innerWidth < 768);
      setPos((current) => clamp(current.x, current.y));
      setMobileHeight(panelRef.current?.offsetHeight ?? 0);
    };
    resize();
    window.addEventListener('resize', resize);
    const observer =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(resize);
    if (panelRef.current) observer?.observe(panelRef.current);
    return () => {
      window.removeEventListener('resize', resize);
      observer?.disconnect();
    };
  }, [initialPosition, clamp]);

  useLayoutEffect(() => {
    const trigger = document.activeElement;
    const panel = panelRef.current;
    return () => {
      if (
        trigger instanceof HTMLElement &&
        trigger.isConnected &&
        (document.activeElement === document.body ||
          panel?.contains(document.activeElement))
      ) {
        trigger.focus();
      }
    };
  }, []);

  useLayoutEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const dialog =
        event.target instanceof Element
          ? event.target.closest('[role="dialog"]')
          : null;
      if (dialog && dialog !== panelRef.current) return;
      if (event.key === 'Escape' && !event.defaultPrevented) {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <>
      <div
        aria-hidden="true"
        className="md:hidden"
        style={{ height: mobileHeight }}
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="false"
        aria-labelledby={titleId}
        className="fixed z-40 flex max-h-[70dvh] w-full flex-col overflow-hidden border border-swu-accent/50 bg-swu-surface shadow-2xl md:w-[420px] md:max-w-[calc(100vw-32px)] md:rounded-lg"
        style={mobile ? { bottom: 0, left: 0 } : { left: pos.x, top: pos.y }}
      >
        <div className="flex shrink-0 items-center gap-2 border-b border-swu-border px-3 py-2">
          <div className="min-w-0 flex-1">
            <div
              role={mobile ? undefined : 'button'}
              tabIndex={mobile ? undefined : 0}
              aria-label={
                mobile ? undefined : t('{{title}} verschieben (Pfeiltasten)', { title })
              }
              className="touch-none select-none break-words text-sm font-bold text-swu-accent outline-offset-2 md:cursor-grab md:active:cursor-grabbing"
              onPointerDown={(event) => {
                if (mobile || event.button !== 0) return;
                drag.current = {
                  pointerId: event.pointerId,
                  x: event.clientX - pos.x,
                  y: event.clientY - pos.y,
                };
                event.currentTarget.setPointerCapture(event.pointerId);
              }}
              onPointerMove={(event) => {
                if (!drag.current || drag.current.pointerId !== event.pointerId)
                  return;
                setPos(
                  clamp(
                    event.clientX - drag.current.x,
                    event.clientY - drag.current.y,
                  ),
                );
              }}
              onPointerUp={() => {
                drag.current = null;
              }}
              onPointerCancel={() => {
                drag.current = null;
              }}
              onLostPointerCapture={() => {
                drag.current = null;
              }}
              onKeyDown={(event) => {
                if (mobile) return;
                const step = event.shiftKey ? 64 : 16;
                const movements: Record<string, { x: number; y: number }> = {
                  ArrowLeft: { x: -step, y: 0 },
                  ArrowRight: { x: step, y: 0 },
                  ArrowUp: { x: 0, y: -step },
                  ArrowDown: { x: 0, y: step },
                };
                const movement = movements[event.key];
                if (!movement) return;
                event.preventDefault();
                setPos((current) =>
                  clamp(current.x + movement.x, current.y + movement.y),
                );
              }}
            >
              <span id={titleId}>{title}</span>
            </div>
            <div className="mt-0.5 text-xs text-swu-muted">{summary}</div>
          </div>
          {mobile && (
            <button
              type="button"
              aria-expanded={!collapsed}
              aria-controls={bodyId}
              onClick={() => setCollapsed(!collapsed)}
              className="min-h-10 px-2 text-xs text-swu-primary"
            >
              {collapsed ? t('Details öffnen') : t('Einklappen')}
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label={t('Gebäudeauswahl schließen')}
            className="min-h-10 min-w-10 text-lg text-swu-muted hover:text-swu-primary"
          >
            ✕
          </button>
        </div>
        <div
          id={bodyId}
          hidden={mobile && collapsed}
          className="min-h-0 overflow-y-auto p-3"
        >
          {children}
        </div>
      </div>
    </>
  );
}
