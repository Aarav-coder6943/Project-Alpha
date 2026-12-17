import type { ProjectAlphaEdge, ProjectAlphaNode } from "./types";

const COL_W = 280;
const ROW_H = 230;

/**
 * Layered top-down layout (dagre-lite, zero dependencies).
 * Nodes are placed in columns by dependency depth; roots on the left.
 * Falls back to a stable grid for isolated nodes.
 */
export function computeLayout(
  nodes: ProjectAlphaNode[],
  edges: ProjectAlphaEdge[]
): Record<string, { x: number; y: number }> {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const adj = new Map<string, string[]>();
  const indegree = new Map<string, number>();
  for (const n of nodes) {
    adj.set(n.id, []);
    indegree.set(n.id, 0);
  }
  for (const e of edges) {
    if (e.source_id === e.target_id) continue;
    if (!byId.has(e.source_id) || !byId.has(e.target_id)) continue;
    adj.get(e.source_id)?.push(e.target_id);
    indegree.set(e.target_id, (indegree.get(e.target_id) ?? 0) + 1);
  }

  // longest-path depth from roots (cycle-safe via visiting set)
  const depth = new Map<string, number>();
  const visiting = new Set<string>();
  const computeDepth = (id: string): number => {
    if (depth.has(id)) return depth.get(id)!;
    if (visiting.has(id)) return 0; // cycle guard
    visiting.add(id);
    let d = 0;
    for (const t of adj.get(id) ?? []) {
      d = Math.max(d, computeDepth(t) + 1);
    }
    visiting.delete(id);
    depth.set(id, d);
    return d;
  };

  const roots = nodes.filter((n) => (indegree.get(n.id) ?? 0) === 0);
  if (roots.length === 0 && nodes.length > 0) roots.push(nodes[0]);
  for (const r of roots) computeDepth(r.id);

  // stable ordering within each layer
  const layers = new Map<number, string[]>();
  for (const n of nodes) {
    const d = depth.get(n.id) ?? 0;
    if (!layers.has(d)) layers.set(d, []);
    layers.get(d)!.push(n.id);
  }

  const out: Record<string, { x: number; y: number }> = {};
  let minX = Infinity;
  let minY = Infinity;

  for (const [d, ids] of layers) {
    ids.forEach((id, i) => {
      const x = i * COL_W;
      const y = d * ROW_H;
      out[id] = { x, y };
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
    });
  }

  // normalize to origin (0,0)
  if (minX !== Infinity) {
    for (const key of Object.keys(out)) {
      out[key] = { x: out[key].x - minX, y: out[key].y - minY };
    }
  }
  return out;
}

