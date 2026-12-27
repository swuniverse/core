import type { DatabaseCrewmanDetailsDto } from '@swuniverse/shared';
import { localeTag, t } from '../../lib/i18n';

type Profile = DatabaseCrewmanDetailsDto['profile'];
type Point = { x: number; y: number };

const SIZE = 420;
const CENTER = SIZE / 2;
const RADIUS = 132;

const fmt = (points: Point[]) => points.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ');

/** Two lines for multi-word labels, like STU. */
const labelLines = (label: string) => {
  const words = label.split(' ');
  if (words.length < 2) return words;
  const half = Math.ceil(words.length / 2);
  return [words.slice(0, half).join(' '), words.slice(half).join(' ')];
};

/**
 * STU "Fähigkeitsprofil" (spacecraft.js `initializeCrewSkillRadar`): one axis per officer position,
 * one evenly spaced ring per rank, values interpolated linearly between the rank thresholds.
 */
export function CrewSkillRadar({ profile }: { profile: Profile }) {
  const { axes } = profile;
  const ranks = [{ label: '', expertise: 0 }, ...[...profile.rings].sort((a, b) => a.expertise - b.expertise)];
  const steps = ranks.length - 1;

  const point = (distance: number, index: number): Point => {
    const angle = -Math.PI / 2 + (index * 2 * Math.PI) / axes.length;
    return { x: CENTER + Math.cos(angle) * distance, y: CENTER + Math.sin(angle) * distance };
  };
  const ring = (distance: number) => fmt(axes.map((_, index) => point(distance, index)));
  const progress = (expertise: number) => {
    if (steps < 1 || expertise >= ranks[steps].expertise) return 1;
    for (let i = 1; i <= steps; i++) {
      const lower = ranks[i - 1].expertise;
      const upper = ranks[i].expertise;
      if (expertise <= upper) return (i - 1 + (upper === lower ? 0 : (expertise - lower) / (upper - lower))) / steps;
    }
    return 0;
  };
  const rankName = (expertise: number) => ranks.filter((rank) => expertise >= rank.expertise).at(-1)?.label || '–';

  const active = axes.flatMap((axis, index) =>
    axis.expertise > 0 ? [{ index, point: point(RADIUS * progress(axis.expertise), index) }] : [],
  );
  // STU widens one or two points into a visible area with base points between the axes.
  const baseRadius = (p: Point) => Math.min(Math.hypot(p.x - CENTER, p.y - CENTER) * 0.6, RADIUS * 0.36);
  let area = active.map((entry) => entry.point);
  if (active.length === 1) {
    const [{ index, point: tip }] = active;
    const base = baseRadius(tip);
    area = [point(base, index - 0.5), tip, point(base, index + 0.5)];
  } else if (active.length === 2) {
    const base = Math.min(baseRadius(active[0].point), baseRadius(active[1].point));
    area.push(point(base, (active[0].index + active[1].index) / 2));
  }

  const summary = axes.map((axis) => `${axis.label} ${axis.expertise.toLocaleString(localeTag())} XP`).join(', ');

  return (
    <svg viewBox={`0 0 ${SIZE} ${SIZE}`} role="img" aria-label={t('Fähigkeitsprofil: {{summary}}', { summary })} className="block h-auto w-full max-w-[360px]">
      <title>{axes.map((axis) => `${axis.label}: ${axis.expertise} XP (${rankName(axis.expertise)})`).join(', ')}</title>
      {ranks.slice(1).map((rank, i) => (
        <polygon
          key={rank.label}
          data-testid="radar-ring"
          points={ring((RADIUS * (i + 1)) / steps)}
          fill="none"
          className="stroke-swu-primary"
          strokeOpacity={i + 1 === steps ? 1 : 0.45}
          strokeWidth={i + 1 === steps ? 2 : 1}
        />
      ))}
      {axes.map((axis, index) => {
        const end = point(RADIUS, index);
        return <line key={axis.position} x1={CENTER} y1={CENTER} x2={end.x} y2={end.y} className="stroke-swu-muted" strokeOpacity={0.65} />;
      })}
      {area.length >= 3 && (
        <polygon
          data-testid="radar-value"
          points={fmt(area)}
          className="fill-swu-primary stroke-swu-primary"
          fillOpacity={0.28}
          strokeWidth={4}
          strokeLinejoin="round"
        />
      )}
      {active.map(({ index, point: p }) => (
        <circle key={index} data-testid="radar-marker" cx={p.x} cy={p.y} r={3} className="fill-swu-primary stroke-swu-surface" strokeWidth={2} />
      ))}
      {axes.map((axis, index) => {
        const at = point(RADIUS + 35, index);
        const lines = labelLines(axis.label);
        const anchor = at.x < CENTER - 10 ? 'end' : at.x > CENTER + 10 ? 'start' : 'middle';
        return (
          <text key={axis.position} x={at.x} y={at.y - (lines.length - 1) * 6} textAnchor={anchor} fontSize={12} fontWeight="bold" className="fill-swu-muted">
            {lines.map((line, i) => (
              <tspan key={line} x={at.x} dy={i === 0 ? 0 : 13}>
                {line}
              </tspan>
            ))}
          </text>
        );
      })}
    </svg>
  );
}
