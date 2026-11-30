import type { SpacecraftDockResultDto } from '@swuniverse/shared';

const STATUS_LABEL = {
  docked: 'angedockt',
  undocked: 'abgedockt',
  skipped: 'übersprungen',
  aborted: 'abgebrochen',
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
