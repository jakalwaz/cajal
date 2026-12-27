import { engraving } from './engraving';
import { drawNeuron, type Drawing } from './neuron';
import { tint, type Palette } from './palette';
import { clamp, smoothstep } from './rng';
import type { Camera, Cell, Fibre, Scene } from './types';

export type Ctx = CanvasRenderingContext2D;
export interface View { camera: Camera; width: number; height: number; dpr: number }

/** Below this many pixels of reach a cell is drawn with its bold, simplified strokes. */
const BOLD_BELOW = 17;
const drawings = new WeakMap<Cell, Drawing>();
const drawing = (cell: Cell): Drawing => { const have = drawings.get(cell); if (have) return have; const made = drawNeuron(cell); drawings.set(cell, made); return made; };

export const toWorld = (c: Ctx, v: View): void => c.setTransform(v.dpr * v.camera.k, 0, 0, v.dpr * v.camera.k, v.dpr * v.camera.x, v.dpr * v.camera.y);

/** The brain recedes to a ghost as you close in, leaving the cells to carry the drawing. */
export function* paintEngraving(c: Ctx, v: View, pal: Palette): Generator<void> {
	const tone = (pal.dark ? 0.74 : 0.94) * (1 - 0.62 * smoothstep(1.5, 5, v.camera.k)); c.lineJoin = 'round';
	for (const mark of engraving()) {
		toWorld(c, v); c.globalAlpha = 1; c.fillStyle = c.strokeStyle = tint(pal.paper, pal.wash, mark.tone * tone); c.lineWidth = 0.35 / v.camera.k; c.fill(mark.path); c.stroke(mark.path);
		yield;
	}
}

const onScreen = (v: View, x: number, y: number, r: number): boolean => {
	const sx = x * v.camera.k + v.camera.x, sy = y * v.camera.k + v.camera.y, s = r * v.camera.k;
	return sx > -s && sy > -s && sx < v.width + s && sy < v.height + s;
};

export function traceFibre(path: Path2D | Ctx, line: Float32Array): void {
	path.moveTo(line[0], line[1]);
	for (let i = 2; i < line.length - 2; i += 2) path.quadraticCurveTo(line[i], line[i + 1], (line[i] + line[i + 2]) / 2, (line[i + 1] + line[i + 3]) / 2);
	path.lineTo(line[line.length - 2], line[line.length - 1]);
}

/** Alpha for untravelled links: a big vault has many, so each is lighter. */
const quiet = (count: number): number => clamp(0.62 * (420 / Math.max(420, count)) ** 0.5, 0.13, 0.62);

const BUCKETS = 6;

export function* paintFibres(c: Ctx, scene: Scene, v: View, pal: Palette, keep: (f: Fibre) => boolean): Generator<void> {
	const buckets = Array.from({ length: BUCKETS }, () => new Path2D()), k = v.camera.k, base = quiet(scene.fibres.length), close = smoothstep(1.2, 4, k), few = clamp((300 / Math.max(1, scene.fibres.length)) ** 0.3, 1, 2.4);
	let n = 0;
	for (const f of scene.fibres) {
		if (!keep(f)) continue;
		traceFibre(buckets[Math.min(BUCKETS - 1, Math.ceil(f.strength * (BUCKETS - 1)))], f.line);
		if (++n % 500 === 0) yield;
	}
	c.lineCap = 'round'; c.lineJoin = 'round';
	for (let b = 0; b < BUCKETS; b++) {
		const s = b / (BUCKETS - 1); toWorld(c, v);
		c.strokeStyle = b ? pal.ink : pal.wash; c.globalAlpha = b ? 0.42 + 0.46 * s : base + (0.75 - base) * close;
		c.lineWidth = Math.max((b ? 0.6 + 1.1 * s : 0.5) / k, b ? 0.4 + 0.85 * s : 0.34) * few; c.stroke(buckets[b]);
		yield;
	}
}

export function paintCell(c: Ctx, cell: Cell, v: View, pal: Palette, strength = cell.strength): void {
	const px = cell.reach * v.camera.k, d = drawing(cell), bold = px < BOLD_BELOW, u = v.dpr * px, cos = Math.cos(cell.angle) * u, sin = Math.sin(cell.angle) * u;
	const wet = smoothstep(0.05, 0.62, strength);
	c.setTransform(cos, sin, -sin, cos, v.dpr * (cell.x * v.camera.k + v.camera.x), v.dpr * (cell.y * v.camera.k + v.camera.y));
	if (wet < 0.92) { c.strokeStyle = pal.graphite; c.globalAlpha = 0.9 - 0.4 * wet; c.lineWidth = (bold ? 0.7 : clamp(px / 90, 0.7, 1.3)) / px; c.stroke(bold ? d.boldPencil : d.pencil); }
	if (wet < 0.03) return;
	const path = bold ? d.bold : d.ink;
	c.fillStyle = pal.ink; c.strokeStyle = pal.ink; c.globalAlpha = wet ** 0.8 * 0.96; c.fill(path);
	c.lineWidth = (bold ? 0.35 : 0.4) / px; c.stroke(path);
	if (px > 34) { c.globalAlpha *= smoothstep(34, 60, px); c.lineWidth = Math.max(0.006, 0.45 / px); c.stroke(d.spines); }
}

export function* paintCells(c: Ctx, scene: Scene, v: View, pal: Palette, keep: (cell: Cell) => boolean): Generator<void> {
	c.lineCap = 'round'; c.lineJoin = 'round';
	let n = 0;
	for (const cell of scene.cells) {
		if (!keep(cell) || !onScreen(v, cell.x, cell.y, cell.reach * 1.3)) continue;
		paintCell(c, cell, v, pal);
		if (++n % 8 === 0) yield;
	}
}
