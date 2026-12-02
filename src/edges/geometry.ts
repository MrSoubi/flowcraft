import type { InternalNode } from '@xyflow/react';
import type { NodeData } from '../engine/types';

const ROUND = new Set(['pool', 'delay', 'queue']);

interface Box {
  cx: number;
  cy: number;
  w: number;
  h: number;
  round: boolean;
}

export function boxOf(n: InternalNode): Box {
  const w = n.measured?.width ?? 50;
  const h = n.measured?.height ?? 50;
  const p = n.internals.positionAbsolute;
  return { cx: p.x + w / 2, cy: p.y + h / 2, w, h, round: ROUND.has((n.data as NodeData)?.kind) };
}

/** Point where the ray from the box center towards (tx, ty) leaves the box. */
function border(b: Box, tx: number, ty: number, pad = 3) {
  const dx = tx - b.cx;
  const dy = ty - b.cy;
  const len = Math.hypot(dx, dy) || 1;
  if (b.round) {
    const r = Math.min(b.w, b.h) / 2 + pad;
    return { x: b.cx + (dx / len) * r, y: b.cy + (dy / len) * r };
  }
  const hw = b.w / 2 + pad;
  const hh = b.h / 2 + pad;
  const s = Math.min(hw / Math.abs(dx || 1e-6), hh / Math.abs(dy || 1e-6));
  return { x: b.cx + dx * s, y: b.cy + dy * s };
}

export interface EdgeGeom {
  path: string;
  sx: number;
  sy: number;
  tx: number;
  ty: number;
  /** label / midpoint */
  mx: number;
  my: number;
}

/** Straight (or bowed, when `bend` != 0) edge between two node borders. */
export function geom(a: Box, b: Box | { x: number; y: number }, bend = 0): EdgeGeom {
  const bx = 'cx' in b ? b.cx : b.x;
  const by = 'cy' in b ? b.cy : b.y;
  const dx = bx - a.cx;
  const dy = by - a.cy;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  // control point
  const cx = (a.cx + bx) / 2 + nx * bend * 2;
  const cy = (a.cy + by) / 2 + ny * bend * 2;
  const s = border(a, bend ? cx : bx, bend ? cy : by);
  const t = 'cx' in b ? border(b, bend ? cx : a.cx, bend ? cy : a.cy, 6) : { x: bx, y: by };
  if (!bend) {
    return { path: `M${s.x},${s.y} L${t.x},${t.y}`, sx: s.x, sy: s.y, tx: t.x, ty: t.y, mx: (s.x + t.x) / 2, my: (s.y + t.y) / 2 };
  }
  // quadratic midpoint at t=0.5
  const mx = 0.25 * s.x + 0.5 * cx + 0.25 * t.x;
  const my = 0.25 * s.y + 0.5 * cy + 0.25 * t.y;
  return { path: `M${s.x},${s.y} Q${cx},${cy} ${t.x},${t.y}`, sx: s.x, sy: s.y, tx: t.x, ty: t.y, mx, my };
}
