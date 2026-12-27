import type { SpacecraftDockResultDto } from '@swuniverse/shared';
import { t } from '../../lib/i18n';

const STATUS_LABEL = {
  get docked() { return t('angedockt'); },
  get undocked() { return t('abgedockt'); },
  get skipped() { return t('übersprungen'); },
  get aborted() { return t('abgebrochen'); },
} as const;

/** Dock/undock outcome as toast text, with STU's per-ship lines for fleet actions. */
export function dockResultText(result: SpacecraftDockResultDto): string {
  return [
    result.message,
    ...(result.ships ?? []).map(
      (entry) =>
        `${entry.name}: ${STATUS_LABEL[entry.status]}${entry.reason ? ` – ${entry.reason}` : ''}`,
    ),
  ].join('\n');
}
