import { useEffect, useState, useCallback, useRef, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  Handle,
  MarkerType,
  type Node,
  type Edge,
  type NodeTypes,
  type EdgeTypes,
  type EdgeProps,
  getBezierPath,
  BaseEdge,
  Position,
} from '@xyflow/react';
import ELK, { type ElkNode } from 'elkjs/lib/elk.bundled.js';
import '@xyflow/react/dist/style.css';
import { api } from '../services/api';
import { TechDetailModal, type TechState } from './research';
import { useSocket } from '../hooks/use-socket';
import { PageHeader } from '../components/PageHeader';
import { useLiveEffect } from '../hooks/use-live-effect';
import { t } from '../lib/i18n';

type ResearchTreeNodeData = {
  tech: TechState;
  isHighlighted: boolean;
  onOpenDetails: () => void;
};
type ResearchDependencyType = 'REQUIRE' | 'REQUIRE_SOME' | 'EXCLUDE';
type ResearchTreeEdgeData = {
  points?: Array<{ x: number; y: number }>;
  dependencyType: ResearchDependencyType;
};

const NODE_WIDTH = 208;
const NODE_HEIGHT = 64;

const elk = new ELK();

const EDGE_STYLES: Record<
  ResearchDependencyType,
  { stroke: string; strokeWidth: number; strokeDasharray?: string }
> = {
  REQUIRE: { stroke: '#38bdf8', strokeWidth: 1.5 },
  REQUIRE_SOME: { stroke: '#a78bfa', strokeWidth: 1.5, strokeDasharray: '6 4' },
  EXCLUDE: { stroke: '#ef4444', strokeWidth: 1.75, strokeDasharray: '2 4' },
};
const HIGHLIGHT_EDGE_STYLE = { strokeWidth: 2.75 };
const HIGHLIGHT_NODE_RING = '0 0 0 2px #f59e0b';

function collectHighlightedPathIds(
  techs: TechState[],
  targetTechId: number,
): { nodeIds: Set<number>; edgeIds: Set<string> } {
  const techById = new Map(techs.map((tech) => [tech.id, tech]));
  const nodeIds = new Set<number>([targetTechId]);
  const edgeIds = new Set<string>();
  const visited = new Set<number>();

  const traverse = (currentId: number) => {
    if (visited.has(currentId)) return;
    visited.add(currentId);

    const tech = techById.get(currentId);
    if (!tech) return;

    for (const dependency of tech.dependencies) {
      if (dependency.type === 'EXCLUDE') continue;

      const candidateIds =
        dependency.type === 'REQUIRE'
          ? dependency.techIds
          : (() => {
              const preferred = dependency.techIds.find((depId) => {
                const depTech = techById.get(depId);
                return (
                  depTech &&
                  ['COMPLETED', 'IN_PROGRESS', 'QUEUED', 'AVAILABLE'].includes(
                    depTech.status,
                  )
                );
              });
              if (preferred !== undefined) return [preferred];

              const fallback = dependency.techIds.find((depId) => {
                const depTech = techById.get(depId);
                return depTech && depTech.status !== 'EXCLUDED';
              });
              return fallback !== undefined ? [fallback] : [];
            })();

      for (const depId of candidateIds) {
        if (!techById.has(depId)) continue;
        nodeIds.add(depId);
        edgeIds.add(`e-${depId}-${currentId}`);
        traverse(depId);
      }
    }
  };

  traverse(targetTechId);

  return { nodeIds, edgeIds };
}

async function getLayoutedElements(
  techs: TechState[],
  focusedTechId: number | null,
  openTechDetail: (techId: number) => void,
): Promise<{
  nodes: Node<ResearchTreeNodeData>[];
  edges: Edge<ResearchTreeEdgeData>[];
}> {
  const techMap = new Map<number, TechState>();
  for (const tech of techs) {
    if (!techMap.has(tech.id)) techMap.set(tech.id, tech);
  }

  const dedupedTechs = [...techMap.values()];

  const edgeSet = new Set<string>();
  const edges: Edge<ResearchTreeEdgeData>[] = [];
  for (const tech of dedupedTechs) {
    for (const dep of tech.dependencies) {
      for (const depId of dep.techIds) {
        if (!techMap.has(depId)) continue;
        const edgeId =
          dep.type === 'EXCLUDE'
            ? `ex-${tech.id}-${depId}`
            : `e-${depId}-${tech.id}`;
        if (edgeSet.has(edgeId)) continue;
        edgeSet.add(edgeId);
        edges.push({
          id: edgeId,
          source: String(dep.type === 'EXCLUDE' ? tech.id : depId),
          target: String(dep.type === 'EXCLUDE' ? depId : tech.id),
          type: 'routed',
          data: { dependencyType: dep.type },
          style: EDGE_STYLES[dep.type],
          markerEnd: {
            type: MarkerType.ArrowClosed,
            color: EDGE_STYLES[dep.type].stroke,
            width: 12,
            height: 12,
          },
        });
      }
    }
  }

  const { nodeIds: highlightedNodeIds, edgeIds: highlightedEdgeIds } =
    focusedTechId
      ? collectHighlightedPathIds(dedupedTechs, focusedTechId)
      : { nodeIds: new Set<number>(), edgeIds: new Set<string>() };

  const elkGraph: ElkNode = {
    id: 'root',
    layoutOptions: {
      'elk.algorithm': 'layered',
      'elk.direction': 'DOWN',
      'elk.edgeRouting': 'ORTHOGONAL',
      'elk.layered.nodePlacement.strategy': 'NETWORK_SIMPLEX',
      'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
      'elk.portConstraints': 'FIXED_SIDE',
      'elk.spacing.nodeNode': '72',
      'elk.layered.spacing.nodeNodeBetweenLayers': '140',
      'elk.layered.spacing.edgeNodeBetweenLayers': '50',
      'elk.layered.spacing.edgeEdgeBetweenLayers': '32',
      'elk.layered.crossingMinimization.strategy': 'LAYER_SWEEP',
    },
    children: dedupedTechs
      .slice()
      .sort((a, b) => {
        const sortDelta = (a.sort ?? 0) - (b.sort ?? 0);
        if (sortDelta !== 0) return sortDelta;
        return a.id - b.id;
      })
      .map((tech) => ({
        id: String(tech.id),
        width: NODE_WIDTH,
        height: NODE_HEIGHT,
      })),
    edges: edges
      .filter((edge) => edge.data?.dependencyType !== 'EXCLUDE')
      .map((e) => ({
        id: e.id,
        sources: [e.source],
        targets: [e.target],
      })),
  };

  const laid = await elk.layout(elkGraph);
  const routePointsByEdgeId = new Map(
    (
      (laid.edges ?? []) as Array<{
        id: string;
        sections?: Array<{
          startPoint?: { x: number; y: number };
          bendPoints?: Array<{ x: number; y: number }>;
          endPoint?: { x: number; y: number };
        }>;
      }>
    ).flatMap((edge) => {
      const section = edge.sections?.[0];
      if (!section?.startPoint || !section.endPoint) return [];
      const points: Array<{ x: number; y: number }> = [
        section.startPoint,
        ...(section.bendPoints ?? []),
        section.endPoint,
      ];
      return [[edge.id, points] as const];
    }),
  );

  const nodes: Node<ResearchTreeNodeData>[] = (laid.children ?? []).map(
    (elkNode: ElkNode) => {
      const tech = techMap.get(Number(elkNode.id));
      if (!tech) {
        throw new Error(t('Missing tech for node {{id}}', { id: elkNode.id }));
      }
      return {
        id: elkNode.id,
        position: { x: elkNode.x!, y: elkNode.y! },
        data: {
          tech,
          isHighlighted: highlightedNodeIds.has(tech.id),
          onOpenDetails: () => openTechDetail(tech.id),
        },
        type: 'techNode',
        sourcePosition: Position.Bottom,
        targetPosition: Position.Top,
      };
    },
  );

  const styledEdges = edges.map((edge) => {
    const dependencyType = edge.data!.dependencyType;
    const isHighlighted =
      dependencyType !== 'EXCLUDE' && highlightedEdgeIds.has(edge.id);
    const baseStyle = EDGE_STYLES[dependencyType];
    return {
      ...edge,
      data: {
        dependencyType,
        points:
          dependencyType === 'EXCLUDE'
            ? undefined
            : routePointsByEdgeId.get(edge.id),
      },
      style: isHighlighted
        ? { ...baseStyle, ...HIGHLIGHT_EDGE_STYLE }
        : baseStyle,
      animated: isHighlighted,
      markerEnd: {
        type: MarkerType.ArrowClosed,
        color: baseStyle.stroke,
        width: 12,
        height: 12,
      },
    };
  });

  return { nodes, edges: styledEdges };
}

const STATUS_COLORS: Record<
  string,
  { bg: string; border: string; text: string }
> = {
  COMPLETED: { bg: '#4fc3f7', border: '#4fc3f7', text: '#0d121c' },
  IN_PROGRESS: { bg: '#c2b942', border: '#c2b942', text: '#0d121c' },
  QUEUED: { bg: '#c2b942', border: '#c2b94280', text: '#0d121c' },
  AVAILABLE: { bg: '#8897cf', border: '#8897cf', text: '#0d121c' },
  LOCKED: { bg: '#1a1a2e', border: '#0f3460', text: '#aaaaaa' },
  EXCLUDED: { bg: '#351c24', border: '#ef4444', text: '#fecaca' },
};

function TechNodeComponent({ data }: { data: ResearchTreeNodeData }) {
  const { tech } = data;
  const colors = STATUS_COLORS[tech.status] ?? STATUS_COLORS.LOCKED;

  return (
    <div
      style={{
        width: NODE_WIDTH,
        height: NODE_HEIGHT,
        background: colors.bg + (data.isHighlighted ? '35' : '20'),
        border: `1px solid ${colors.border}`,
        borderRadius: 8,
        padding: '8px 10px',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        overflow: 'hidden',
        boxShadow: data.isHighlighted ? HIGHLIGHT_NODE_RING : undefined,
      }}
    >
      <Handle
        type="target"
        position={Position.Top}
        style={{ visibility: 'hidden' }}
      />
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 6,
        }}
      >
        <div
          style={{
            fontSize: 11,
            fontWeight: 700,
            color: colors.text === '#0d121c' ? colors.border : colors.text,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            flex: 1,
          }}
        >
          {tech.name}
        </div>
        <button
          type="button"
          data-no-tree-focus="true"
          title={t('{{name}} Details anzeigen', { name: tech.name })}
          aria-label={t('{{name}} Details anzeigen', { name: tech.name })}
          style={{
            width: 18,
            height: 18,
            minWidth: 18,
            border: 'none',
            background: 'transparent',
            color: colors.text === '#0d121c' ? colors.border : colors.text,
            fontSize: 13,
            fontWeight: 400,
            lineHeight: 1,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
            padding: 0,
            opacity: 0.85,
          }}
          onClick={(event) => {
            event.stopPropagation();
            data.onOpenDetails();
          }}
        >
          ⓘ
        </button>
      </div>
      <div style={{ fontSize: 10, color: '#aaaaaa', marginTop: 2 }}>
        {tech.status === 'EXCLUDED'
          ? t('AUSGESCHLOSSEN')
          : tech.status === 'COMPLETED'
            ? '✓'
            : `${tech.pointsRequired} FP`}
      </div>
      <Handle
        type="source"
        position={Position.Bottom}
        style={{ visibility: 'hidden' }}
      />
    </div>
  );
}

function RoutedEdgeComponent({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  markerEnd,
  style,
  data,
}: EdgeProps<Edge<ResearchTreeEdgeData>>) {
  const points = data?.points;
  const path =
    points && points.length >= 2
      ? points
          .map(
            (point, index) =>
              `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`,
          )
          .join(' ')
      : getBezierPath({
          sourceX,
          sourceY,
          sourcePosition,
          targetX,
          targetY,
          targetPosition,
        })[0];

  return <BaseEdge id={id} path={path} markerEnd={markerEnd} style={style} />;
}

const nodeTypes: NodeTypes = { techNode: TechNodeComponent };
const edgeTypes: EdgeTypes = { routed: RoutedEdgeComponent };

/** Tech tree with path highlighting and details; read-only without the callbacks. */
export function ResearchTreeView({
  techs,
  header,
  onStart,
  onQueueTarget,
}: {
  techs: TechState[];
  /** Shown above the tree once it is laid out. */
  header?: ReactNode;
  onStart?: (techId: number) => Promise<void>;
  onQueueTarget?: (techId: number) => Promise<void>;
}) {
  const [searchParams, setSearchParams] = useSearchParams();
  const [loading, setLoading] = useState(true);
  const [nodes, setNodes] = useState<Node<ResearchTreeNodeData>[]>([]);
  const [edges, setEdges] = useState<Edge[]>([]);
  const [selectedTech, setSelectedTech] = useState<TechState | null>(null);
  const focusTechId =
    Number(searchParams.get('focus')) ||
    Number(searchParams.get('highlight')) ||
    null;

  const highlightTech = useCallback(
    (techId: number) => {
      setSearchParams({ highlight: String(techId) });
    },
    [setSearchParams],
  );

  const openTechDetail = useCallback(
    (techId: number) => {
      setSearchParams({ highlight: String(techId), focus: String(techId) });
    },
    [setSearchParams],
  );

  const closeTechDetail = useCallback(() => {
    setSearchParams({});
  }, [setSearchParams]);

  const clearHighlight = useCallback(() => {
    setSearchParams({});
  }, [setSearchParams]);

  useEffect(() => {
    if (techs.length === 0) return;
    let cancelled = false;
    getLayoutedElements(techs, focusTechId, openTechDetail).then((result) => {
      if (!cancelled) {
        setNodes(result.nodes);
        setEdges(result.edges);
        setLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [techs, focusTechId, openTechDetail]);

  useEffect(() => {
    const focusedModalTechId = Number(searchParams.get('focus')) || null;
    if (!focusedModalTechId) {
      setSelectedTech(null);
      return;
    }
    if (techs.length === 0) return;
    const tech = techs.find((entry) => entry.id === focusedModalTechId) ?? null;
    setSelectedTech(tech);
  }, [searchParams, techs]);

  if (loading) {
    return (
      <div className="p-4 text-swu-muted text-xs">
        {t('Tech-Tree wird geladen...')}
      </div>
    );
  }

  return (
    <>
      {header}
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodeClick={(_, node) => highlightTech(Number(node.id))}
        onPaneClick={clearHighlight}
        fitView
        minZoom={0.1}
        maxZoom={2}
        proOptions={{ hideAttribution: true }}
      >
        <div
          aria-label={t('Forschungsbaum-Legende')}
          style={{
            position: 'absolute',
            zIndex: 5,
            top: 12,
            left: 12,
            display: 'grid',
            gap: 6,
            padding: '8px 10px',
            borderRadius: 6,
            background: '#1a1a2e',
            border: '1px solid #0f3460',
            color: '#eeeeee',
            fontSize: 10,
          }}
        >
          {(['REQUIRE', 'REQUIRE_SOME', 'EXCLUDE'] as const).map((type) => (
            <div
              key={type}
              style={{ display: 'flex', alignItems: 'center', gap: 8 }}
            >
              <span
                aria-hidden="true"
                style={{
                  width: 24,
                  borderTop: `${EDGE_STYLES[type].strokeWidth}px ${type === 'REQUIRE' ? 'solid' : 'dashed'} ${EDGE_STYLES[type].stroke}`,
                }}
              />
              <span>{type}</span>
              {type === 'REQUIRE_SOME' && <span>{t('(one of)')}</span>}
              {type === 'EXCLUDE' && <span>{t('(excluded)')}</span>}
            </div>
          ))}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span
              aria-hidden="true"
              style={{ width: 24, height: 2, background: '#ef4444' }}
            />
            <span>{t('AUSGESCHLOSSEN')}</span>
          </div>
        </div>
        <Background color="#0f3460" gap={20} size={1} />
        <Controls
          position="bottom-right"
          style={{ background: '#1a1a2e', border: '1px solid #0f3460' }}
        />
        <MiniMap
          className="max-md:hidden"
          nodeColor={(node) => {
            const data = node.data;
            if (data && typeof data === 'object' && 'tech' in data) {
              const tech = data.tech;
              if (tech && typeof tech === 'object' && 'status' in tech) {
                return STATUS_COLORS[String(tech.status)]?.border ?? '#0f3460';
              }
            }
            return '#0f3460';
          }}
          style={{ background: '#0d121c', border: '1px solid #0f3460' }}
        />
      </ReactFlow>
      {selectedTech && (
        <TechDetailModal
          tech={selectedTech}
          techs={techs}
          activeResearch={
            techs.find((tech) => tech.status === 'IN_PROGRESS') ?? null
          }
          queuedCount={techs.filter((tech) => tech.status === 'QUEUED').length}
          onStart={onStart && (() => void onStart(selectedTech.id).then(closeTechDetail))}
          onQueueTarget={
            onQueueTarget &&
            (() => void onQueueTarget(selectedTech.id).then(closeTechDetail))
          }
          onSelect={(tech) => openTechDetail(tech.id)}
          onClose={closeTechDetail}
        />
      )}
    </>
  );
}

export function ResearchTreePage() {
  const [techs, setTechs] = useState<TechState[]>([]);
  const loadSequence = useRef(0);
  const navigate = useNavigate();

  const loadTechs = useCallback(async () => {
    const sequence = ++loadSequence.current;
    const data = await api.get<TechState[]>('/research/tree');
    if (sequence !== loadSequence.current) return;
    setTechs(data);
  }, []);

  useLiveEffect(() => {
    void loadTechs();
  }, [loadTechs]);

  useSocket('TICK', () => {
    void loadTechs();
  });

  useSocket('COLONY_UPDATED', () => {
    void loadTechs();
  });

  const startResearch = async (techId: number) => {
    await api.post('/research/start', { techId });
    void loadTechs();
  };

  const queueTarget = async (targetTechId: number) => {
    await api.post('/research/queue-target', { targetTechId });
    void loadTechs();
  };

  return (
    <div className="h-[calc(100vh-64px)] w-full">
      <ResearchTreeView
        techs={techs}
        header={
          <div className="flex items-center justify-between gap-2 max-md:flex-wrap px-4 py-2 border-b border-swu-border">
            <div className="flex items-center gap-2">
              <PageHeader segments={[{ label: t('Forschung'), to: '/research' }, { label: t('Forschungsbaum') }]} />
              <span className="text-[10px] text-swu-muted font-mono">
                {t('{{total}} Technologien', { total: techs.length })}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="whitespace-nowrap text-[10px] text-swu-muted md:hidden">{t('Am Handy besser:')}</span>
              <button
                onClick={() => navigate('/research')}
                className="px-2 py-1 text-[10px] font-bold border border-swu-border text-swu-muted rounded hover:text-swu-text transition-colors"
              >
                {t('Listenansicht')}
              </button>
            </div>
          </div>
        }
        onStart={startResearch}
        onQueueTarget={queueTarget}
      />
    </div>
  );
}
