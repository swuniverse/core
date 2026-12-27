import { useState } from 'react';
import { Link } from 'react-router-dom';
import ELK, { type ElkNode } from 'elkjs/lib/elk.bundled.js';
import {
  AllianceRelationshipType,
  type AllianceDiplomacyGraphDto,
} from '@swuniverse/shared';
import { api } from '../services/api';
import { PageHeader } from '../components/PageHeader';
import { getErrorMessage } from '../lib/errors';
import { ErrorMessage, relationshipTypeLabel } from './alliances';
import { useLiveEffect } from '../hooks/use-live-effect';
import { t } from '../lib/i18n';

/** STU `AllianceRelationTypeEnum::getColor`. */
const RELATIONSHIP_COLORS: Record<AllianceRelationshipType, string> = {
  [AllianceRelationshipType.WAR]: '#810800',
  [AllianceRelationshipType.TRADE_AGREEMENT]: '#a5a200',
  [AllianceRelationshipType.PEACE]: '#004608',
  [AllianceRelationshipType.ALLIANCE]: '#005183',
  [AllianceRelationshipType.FRIENDSHIP]: '#5cb762',
  [AllianceRelationshipType.VASSALAGE]: '#008392',
};

const NODE_HEIGHT = 32;
const PADDING = 16;

type Point = { x: number; y: number };

interface Layout {
  width: number;
  height: number;
  nodes: Array<{
    alliance: AllianceDiplomacyGraphDto['alliances'][number];
    x: number;
    y: number;
    width: number;
  }>;
  edges: Array<{
    relationship: AllianceDiplomacyGraphDto['relationships'][number];
    points: Point[];
  }>;
}

const elk = new ELK();

async function layoutGraph(graph: AllianceDiplomacyGraphDto): Promise<Layout> {
  // shortcut: width estimated from name length, no text measurement; fine for STU-style box labels.
  const widthOf = (name: string) => Math.max(80, name.length * 8 + 24);
  const input: ElkNode = {
    id: 'root',
    layoutOptions: {
      'elk.algorithm': 'layered',
      'elk.direction': 'RIGHT',
      'elk.edgeRouting': 'POLYLINE',
      'elk.spacing.nodeNode': '32',
      'elk.layered.spacing.nodeNodeBetweenLayers': '80',
      'elk.padding': `[top=${PADDING},left=${PADDING},bottom=${PADDING},right=${PADDING}]`,
    },
    children: graph.alliances.map((alliance) => ({
      id: String(alliance.id),
      width: widthOf(alliance.name),
      height: NODE_HEIGHT,
    })),
    edges: graph.relationships.map((relationship) => ({
      id: String(relationship.id),
      sources: [String(relationship.firstAllianceId)],
      targets: [String(relationship.secondAllianceId)],
    })),
  };
  const laid = await elk.layout(input);
  const byId = new Map(graph.alliances.map((a) => [String(a.id), a]));
  const relationshipsById = new Map(
    graph.relationships.map((r) => [String(r.id), r]),
  );
  return {
    width: laid.width ?? 0,
    height: laid.height ?? 0,
    nodes: (laid.children ?? []).map((node) => ({
      alliance: byId.get(node.id)!,
      x: node.x ?? 0,
      y: node.y ?? 0,
      width: node.width ?? 0,
    })),
    edges: (laid.edges ?? []).flatMap((edge) => {
      const section = edge.sections?.[0];
      if (!section) return [];
      return [
        {
          relationship: relationshipsById.get(edge.id)!,
          points: [
            section.startPoint,
            ...(section.bendPoints ?? []),
            section.endPoint,
          ],
        },
      ];
    }),
  };
}

export function AllianceDiplomacyGraphPage() {
  const [layout, setLayout] = useState<Layout | null>(null);
  const [error, setError] = useState<string | null>(null);

  useLiveEffect(() => {
    let cancelled = false;
    api
      .get<AllianceDiplomacyGraphDto>('/alliances/diplomacy-graph')
      .then(layoutGraph)
      .then((result) => {
        if (!cancelled) setLayout(result);
      })
      .catch((err) => {
        if (!cancelled)
          setError(
            getErrorMessage(
              err,
              t('Diplomatische Beziehungen konnten nicht geladen werden.'),
            ),
          );
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="space-y-4 p-3 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <PageHeader segments={[{ label: t('Allianzen'), to: '/alliances/list' }, { label: t('Diplomatische Beziehungen') }]} />
        <Link
          to="/alliances/list"
          className="border border-swu-border px-3 py-1 text-xs text-swu-muted hover:text-swu-primary"
        >
          {t('Allianzliste')}
        </Link>
      </div>
      <ErrorMessage message={error} />
      {!layout && !error && (
        <p className="text-swu-muted">{t('Beziehungen werden geladen...')}</p>
      )}
      {layout && layout.edges.length === 0 && (
        <p className="text-sm italic text-swu-muted">
          {t('Es bestehen keine diplomatischen Beziehungen.')}
        </p>
      )}
      {layout && layout.edges.length > 0 && (
        <div className="max-w-full overflow-auto bg-[#121220]">
          <svg
            width={layout.width}
            height={layout.height}
            role="img"
            aria-label={t('Diplomatische Beziehungen')}
          >
            {layout.edges.map(({ relationship, points }) => {
              const d = points
                .map((p, i) => `${i ? 'L' : 'M'}${p.x},${p.y}`)
                .join(' ');
              return (
                <g
                  key={relationship.id}
                  data-testid={`diplomacy-edge-${relationship.id}`}
                >
                  <title>{relationshipTypeLabel(relationship.type)}</title>
                  <path
                    d={d}
                    fill="none"
                    stroke={RELATIONSHIP_COLORS[relationship.type]}
                    strokeWidth={2}
                  />
                  {/* Wider invisible stroke so the tooltip is easy to hit. */}
                  <path
                    d={d}
                    fill="none"
                    stroke="transparent"
                    strokeWidth={10}
                  />
                </g>
              );
            })}
            {layout.nodes.map(({ alliance, x, y, width }) => (
              <Link
                key={alliance.id}
                to={`/alliances/${alliance.id}`}
                aria-label={alliance.name}
              >
                <rect
                  x={x}
                  y={y}
                  width={width}
                  height={NODE_HEIGHT}
                  fill="#4b4b4b"
                  stroke={alliance.factionColor ?? alliance.color ?? '#8b8b8b'}
                  strokeWidth={2}
                />
                <text
                  x={x + width / 2}
                  y={y + NODE_HEIGHT / 2}
                  fill="#9d9d9d"
                  fontFamily={'Arial, sans-serif'}
                  fontSize={13}
                  textAnchor="middle"
                  dominantBaseline="central"
                >
                  {alliance.name}
                </text>
              </Link>
            ))}
          </svg>
        </div>
      )}
      <ul
        aria-label={t('Legende')}
        className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-swu-muted"
      >
        {Object.values(AllianceRelationshipType).map((type) => (
          <li key={type} className="flex items-center gap-1.5">
            <span
              aria-hidden
              className="inline-block h-0.5 w-5"
              style={{ backgroundColor: RELATIONSHIP_COLORS[type] }}
            />
            {relationshipTypeLabel(type)}
          </li>
        ))}
      </ul>
    </div>
  );
}
