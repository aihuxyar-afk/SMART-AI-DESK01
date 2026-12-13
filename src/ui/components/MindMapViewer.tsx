import { useMemo, useRef, useState } from 'react';
import {
  Download,
  FileCode2,
  Image as ImageIcon,
  Maximize2,
  Network,
  Sparkles,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  MindMapNode,
  MindMapTreeResult,
  SourceReference,
} from '../../types/smartDesk';
import { CitationBadge } from './CitationBadge';

export interface MindMapViewerProps {
  mindMap: MindMapTreeResult | null;
  topicInput: string;
  selectedDocTitle: string | null;
  busy: boolean;
  darkMode?: boolean;
  onChangeTopic: (val: string) => void;
  onGenerate: () => Promise<void>;
  onExportHtml: () => void;
  onJumpToReference: (ref: SourceReference) => void;
}

interface PositionedNode {
  node: MindMapNode;
  depth: number;
  x: number;
  y: number;
  width: number;
  height: number;
  branchIndex: number;
}

interface TreeEdge {
  id: string;
  from: PositionedNode;
  to: PositionedNode;
  branchIndex: number;
}

const NODE_WIDTH = 196;
const NODE_HEIGHT = 56;
const LEVEL_GAP_X = 256;
const LEAF_GAP_Y = 76;
const CANVAS_PAD = 48;

const BRANCH_COLORS = [
  '#1565a8',
  '#0f766e',
  '#4338ca',
  '#b45309',
  '#be123c',
  '#1d4ed8',
];

function wrapLabelLines(text: string, maxCharsPerLine = 22): [string, string?] {
  const clean = text.trim();
  if (clean.length <= maxCharsPerLine) return [clean];
  const words = clean.split(/\s+/);
  let line1 = '';
  let line2 = '';
  for (const w of words) {
    if (!line1) {
      line1 = w.slice(0, maxCharsPerLine);
    } else if ((`${line1} ${w}`).length <= maxCharsPerLine) {
      line1 = `${line1} ${w}`;
    } else if (!line2) {
      line2 = w;
    } else {
      line2 = `${line2} ${w}`;
    }
  }
  if (!line2) {
    line1 = clean.slice(0, maxCharsPerLine);
    line2 = clean.slice(maxCharsPerLine);
  }
  if (line2.length > maxCharsPerLine) {
    line2 = `${line2.slice(0, maxCharsPerLine - 1)}…`;
  }
  return [line1, line2];
}

function computeRtlTreeLayout(root: MindMapNode): {
  nodes: PositionedNode[];
  edges: TreeEdge[];
  width: number;
  height: number;
} {
  let maxDepth = 0;
  const findMaxDepth = (n: MindMapNode, d: number): void => {
    if (d > maxDepth) maxDepth = d;
    for (const c of n.children) findMaxDepth(c, d + 1);
  };
  findMaxDepth(root, 0);

  const nodes: PositionedNode[] = [];
  const edges: TreeEdge[] = [];
  let leafCursor = 0;

  const place = (
    node: MindMapNode,
    depth: number,
    branchIndex: number,
  ): PositionedNode => {
    // RTL: depth 0 (root) sits on the rightmost column, deeper levels flow leftwards
    const x = CANVAS_PAD + (maxDepth - depth) * LEVEL_GAP_X;
    let y: number;
    const childPlaced: PositionedNode[] = [];

    if (node.children.length === 0) {
      y = CANVAS_PAD + leafCursor * LEAF_GAP_Y;
      leafCursor += 1;
    } else {
      node.children.forEach((child, idx) => {
        const childBranch = depth === 0 ? idx : branchIndex;
        childPlaced.push(place(child, depth + 1, childBranch));
      });
      const firstY = childPlaced[0].y;
      const lastY = childPlaced[childPlaced.length - 1].y;
      y = (firstY + lastY) / 2;
    }

    const placed: PositionedNode = {
      node,
      depth,
      x,
      y,
      width: NODE_WIDTH,
      height: NODE_HEIGHT,
      branchIndex,
    };
    nodes.push(placed);

    for (const child of childPlaced) {
      edges.push({
        id: `${node.id}->${child.node.id}`,
        from: placed,
        to: child,
        branchIndex: child.branchIndex,
      });
    }

    return placed;
  };

  place(root, 0, 0);

  const width = CANVAS_PAD * 2 + maxDepth * LEVEL_GAP_X + NODE_WIDTH;
  const height = Math.max(
    320,
    CANVAS_PAD * 2 + Math.max(1, leafCursor - 1) * LEAF_GAP_Y + NODE_HEIGHT,
  );

  return { nodes, edges, width, height };
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Pure Offline Interactive RTL SVG Mind Map Visualizer:
 * - Zero external CDN scripts
 * - Zoomable (buttons + wheel) and pannable (pointer drag) pure SVG canvas
 * - Click any node to inspect summary & jump directly to its `[مەنبە X]` chunk
 * - Local offline SVG, PNG (2x canvas), and standalone interactive HTML exports
 */
export function MindMapViewer({
  mindMap,
  topicInput,
  selectedDocTitle,
  busy,
  darkMode = false,
  onChangeTopic,
  onGenerate,
  onExportHtml,
  onJumpToReference,
}: MindMapViewerProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragOriginRef = useRef({ x: 0, y: 0, panX: 0, panY: 0 });
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);

  const layout = useMemo(() => {
    if (!mindMap) return null;
    return computeRtlTreeLayout(mindMap.root);
  }, [mindMap]);

  const selectedNode = useMemo(() => {
    if (!layout || !selectedNodeId) return null;
    return layout.nodes.find((n) => n.node.id === selectedNodeId)?.node ?? null;
  }, [layout, selectedNodeId]);

  const resetViewport = (): void => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>): void => {
    if ((e.target as HTMLElement).closest('g[data-mindmap-node="true"]')) return;
    setDragging(true);
    dragOriginRef.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (!dragging) return;
    const dx = e.clientX - dragOriginRef.current.x;
    const dy = e.clientY - dragOriginRef.current.y;
    setPan({ x: dragOriginRef.current.panX + dx, y: dragOriginRef.current.panY + dy });
  };

  const handlePointerUp = (): void => {
    setDragging(false);
  };

  const serializeStandaloneSvg = (): string | null => {
    if (!svgRef.current || !layout) return null;
    const clone = svgRef.current.cloneNode(true) as SVGSVGElement;
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.setAttribute('width', String(layout.width));
    clone.setAttribute('height', String(layout.height));
    clone.setAttribute('viewBox', `0 0 ${layout.width} ${layout.height}`);
    // Reset interactive pan/zoom transform on exported root group
    const group = clone.querySelector('g[data-viewport-group="true"]');
    if (group) {
      group.removeAttribute('transform');
    }
    return `<?xml version="1.0" encoding="UTF-8"?>\n${new XMLSerializer().serializeToString(clone)}`;
  };

  const handleExportSvg = (): void => {
    const svgText = serializeStandaloneSvg();
    if (!svgText || !mindMap) return;
    const blob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
    const safeName = (mindMap.title || 'mindmap').replace(/[^\w\u0600-\u06FF-]+/g, '_').slice(0, 40);
    downloadBlob(blob, `${safeName}.svg`);
  };

  const handleExportPng = (): void => {
    const svgText = serializeStandaloneSvg();
    if (!svgText || !layout || !mindMap) return;
    const svgBlob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    const img = new Image();
    img.onload = () => {
      const scale = 2;
      const canvas = document.createElement('canvas');
      canvas.width = layout.width * scale;
      canvas.height = layout.height * scale;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = darkMode ? '#0f172a' : '#f8fafc';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.scale(scale, scale);
        ctx.drawImage(img, 0, 0);
        canvas.toBlob((pngBlob) => {
          if (pngBlob) {
            const safeName = (mindMap.title || 'mindmap')
              .replace(/[^\w\u0600-\u06FF-]+/g, '_')
              .slice(0, 40);
            downloadBlob(pngBlob, `${safeName}.png`);
          }
        }, 'image/png');
      }
      URL.revokeObjectURL(url);
    };
    img.onerror = () => URL.revokeObjectURL(url);
    img.src = url;
  };

  const findReference = (idx?: number): SourceReference | undefined => {
    if (!idx || !mindMap) return undefined;
    return (
      mindMap.source_references.find((r) => r.source_index === idx) ??
      mindMap.source_references[idx - 1]
    );
  };

  const bgFill = darkMode ? '#0b1324' : '#f8fafc';
  const cardFill = darkMode ? '#1e293b' : '#ffffff';
  const cardStroke = darkMode ? '#334155' : '#cbd5e1';
  const textFill = darkMode ? '#f1f5f9' : '#0f172a';
  const subTextFill = darkMode ? '#94a3b8' : '#64748b';

  return (
    <div className="space-y-4">
      {/* Generation Bar */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
        <input
          type="text"
          value={topicInput}
          onChange={(e) => onChangeTopic(e.target.value)}
          placeholder={
            selectedDocTitle
              ? `مەركىزىي تېما (ئىختىيارىي — سۈكۈتتە «${selectedDocTitle}» ئىشلىتىلىدۇ)`
              : 'ئەقلىي خەرىتە قۇرىدىغان تېمىنى يېزىڭ...'
          }
          className="min-h-[44px] flex-1 rounded-xl border border-slate-200 bg-white px-3.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#1565a8] focus:outline-none dark:border-slate-700 dark:bg-slate-950/70 dark:text-slate-100"
        />
        <button
          type="button"
          disabled={busy || (!selectedDocTitle && !topicInput.trim())}
          onClick={() => void onGenerate()}
          className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl bg-[#1565a8] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#0f4f85] disabled:opacity-50 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
        >
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          <span>ئەقلىي خەرىتە ياساش</span>
        </button>
      </div>

      {!mindMap || !layout ? (
        <div className="rounded-2xl border border-dashed border-slate-200 py-12 text-center dark:border-slate-800">
          <Network className="mx-auto h-7 w-7 text-slate-400 dark:text-slate-500" aria-hidden="true" />
          <p className="mt-2.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
            تېخى ئەقلىي خەرىتە ھاسىل قىلىنمىدى
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            ھۆججەت تاللاڭ ياكى تېما يېزىپ، تور سىرتىدىكى ئۆزئارا تەسىرلىك RTL SVG خەرىتىسى ياساڭ.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {/* Toolbar: Title, Zoom/Pan Controls, Local Exports */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">{mindMap.title}</h3>
              <p className="text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                {mindMap.node_count} تۈگۈن · چوڭقۇرلۇقى {mindMap.max_depth + 1} قاتلام · سۆرەپ
                يۆتكەڭ ياكى چوڭايتىڭ
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(2.2, Number((z + 0.15).toFixed(2))))}
                aria-label="چوڭايتىش"
                title="چوڭايتىش"
                className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <ZoomIn className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.45, Number((z - 0.15).toFixed(2))))}
                aria-label="كىچىكلىتىش"
                title="كىچىكلىتىش"
                className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <ZoomOut className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={resetViewport}
                aria-label="ئەسلىگە قايتۇرۇش"
                title="ئەسلىگە قايتۇرۇش"
                className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <Maximize2 className="h-4 w-4" />
              </button>
              <span className="mx-1 h-5 w-px bg-slate-200 dark:bg-slate-700" aria-hidden="true" />
              <button
                type="button"
                onClick={handleExportSvg}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>SVG</span>
              </button>
              <button
                type="button"
                onClick={handleExportPng}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>PNG</span>
              </button>
              <button
                type="button"
                onClick={onExportHtml}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <FileCode2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>HTML</span>
              </button>
            </div>
          </div>

          {/* Interactive Pure SVG Canvas */}
          <div
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onWheel={(e) => {
              if (e.ctrlKey || e.metaKey) {
                e.preventDefault();
                const delta = e.deltaY < 0 ? 0.1 : -0.1;
                setZoom((z) => Math.max(0.45, Math.min(2.2, Number((z + delta).toFixed(2)))));
              }
            }}
            className={`relative h-[440px] w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-50 select-none dark:border-slate-800 dark:bg-[#0b1324] ${
              dragging ? 'cursor-grabbing' : 'cursor-grab'
            }`}
          >
            <svg
              ref={svgRef}
              width="100%"
              height="100%"
              viewBox={`0 0 ${layout.width} ${layout.height}`}
              style={{
                fontFamily:
                  "'UKIJ Tuz', 'Alkatip Tor', 'ALKATIP Basma', 'Microsoft Uighur', sans-serif",
              }}
            >
              <rect x="0" y="0" width={layout.width} height={layout.height} fill={bgFill} />
              <g
                data-viewport-group="true"
                transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}
              >
                {/* Cubic Bezier Connectors */}
                {layout.edges.map((edge) => {
                  const x1 = edge.from.x;
                  const y1 = edge.from.y + edge.from.height / 2;
                  const x2 = edge.to.x + edge.to.width;
                  const y2 = edge.to.y + edge.to.height / 2;
                  const cx = (x1 + x2) / 2;
                  const color = BRANCH_COLORS[edge.branchIndex % BRANCH_COLORS.length];
                  return (
                    <path
                      key={edge.id}
                      d={`M ${x1} ${y1} C ${cx} ${y1}, ${cx} ${y2}, ${x2} ${y2}`}
                      fill="none"
                      stroke={color}
                      strokeOpacity={darkMode ? 0.72 : 0.65}
                      strokeWidth={edge.from.depth === 0 ? 2.5 : 1.75}
                    />
                  );
                })}

                {/* RTL Tree Nodes */}
                {layout.nodes.map((item) => {
                  const isRoot = item.depth === 0;
                  const isSelected = selectedNodeId === item.node.id;
                  const accent = BRANCH_COLORS[item.branchIndex % BRANCH_COLORS.length];
                  const [line1, line2] = wrapLabelLines(item.node.label, isRoot ? 20 : 22);
                  return (
                    <g
                      key={item.node.id}
                      data-mindmap-node="true"
                      transform={`translate(${item.x}, ${item.y})`}
                      onClick={() =>
                        setSelectedNodeId((prev) =>
                          prev === item.node.id ? null : item.node.id,
                        )
                      }
                      style={{ cursor: 'pointer' }}
                    >
                      <rect
                        width={item.width}
                        height={item.height}
                        rx={14}
                        fill={isRoot ? accent : cardFill}
                        stroke={isSelected ? '#0284c7' : isRoot ? accent : cardStroke}
                        strokeWidth={isSelected ? 2.5 : 1.3}
                      />
                      <text
                        x={item.width / 2}
                        y={line2 ? 23 : 33}
                        textAnchor="middle"
                        direction="rtl"
                        fill={isRoot ? '#ffffff' : textFill}
                        fontSize={isRoot ? 13 : 12}
                        fontWeight={isRoot || item.depth === 1 ? 700 : 600}
                      >
                        {line1}
                      </text>
                      {line2 && (
                        <text
                          x={item.width / 2}
                          y={41}
                          textAnchor="middle"
                          direction="rtl"
                          fill={isRoot ? '#e0f2fe' : subTextFill}
                          fontSize={11}
                          fontWeight={500}
                        >
                          {line2}
                        </text>
                      )}
                    </g>
                  );
                })}
              </g>
            </svg>
          </div>

          {/* Selected Node Detail Inspector */}
          {selectedNode && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-3 text-xs dark:border-slate-800 dark:bg-slate-950/60">
              <div className="min-w-0">
                <p className="font-bold text-slate-900 dark:text-white">{selectedNode.label}</p>
                {selectedNode.summary && (
                  <p className="uyghur-prose mt-0.5 text-slate-600 dark:text-slate-300">
                    {selectedNode.summary}
                  </p>
                )}
              </div>
              {selectedNode.source_index &&
                (() => {
                  const ref = findReference(selectedNode.source_index);
                  if (!ref) return null;
                  return (
                    <button
                      type="button"
                      onClick={() => onJumpToReference(ref)}
                      className="inline-flex min-h-[36px] shrink-0 items-center rounded-lg border border-[#1565a8]/30 bg-sky-50 px-3 text-xs font-semibold text-[#0c4a6e] hover:bg-sky-100 dark:border-sky-700/60 dark:bg-sky-950/50 dark:text-sky-300"
                    >
                      [مەنبە {selectedNode.source_index}] نى كۆرۈش
                    </button>
                  );
                })()}
            </div>
          )}

          {/* Quality Gate & Citations */}
          {(mindMap.source_references.length > 0 || (mindMap.quality_report && !mindMap.quality_report.passed)) && (
            <CitationBadge
              verified={mindMap.quality_report ? mindMap.quality_report.passed : true}
              warning={mindMap.quality_report?.warning ?? null}
              references={mindMap.source_references}
              onJumpToReference={onJumpToReference}
            />
          )}
        </div>
      )}
    </div>
  );
}
