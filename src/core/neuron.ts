import { clamp, hash, rng, type Rng } from './rng';
import { addStroke } from './stroke';
import type { Cell } from './types';

/** A drawn cell in its own frame: soma at the origin, apical dendrite along +x, reach 1. */
export interface Drawing {
	/** Filled ink, full detail. */
	ink: Path2D;
	/** Hairline spines and beads, only worth drawing up close. */
	spines: Path2D;
	/** Centrelines and soma outline: the pencil sketch beneath. */
	pencil: Path2D;
	/** Fewer, bolder strokes for when the cell is a few pixels across. */
	bold: Path2D;
	boldPencil: Path2D;
}

interface Hand extends Drawing { r: Rng; spiny: boolean }
interface Twig { x: number; y: number; angle: number; length: number; width: number; levels: number; wobble: number; spread: number; flare?: number; depth?: number }

function branch(h: Hand, t: Twig): void {
	const { r } = h, depth = t.depth ?? 0, steps = Math.max(3, Math.ceil(t.length / 0.055)), step = t.length / steps, last = t.levels === 0;
	const pts: number[] = [], coarse: number[] = [];
	let { x, y } = t, a = t.angle, bow = (r() - 0.5) * t.wobble * 0.5;
	for (let i = 0; i <= steps; i++) {
		const k = i / steps, swell = (t.flare ?? 0) * Math.exp(-k * t.length * 13), bead = last ? 1 + 0.5 * Math.max(0, r() - 0.6) * 2.5 : 1 + (r() - 0.5) * 0.22;
		const w = Math.max(0.0028, t.width * (1 - k * (last ? 0.72 : 0.42)) * bead) + swell;
		pts.push(x, y, w);
		if (i % 3 === 0 || i === steps) coarse.push(x, y, Math.max(0.011, w * 1.5));
		if (i === 0) { h.pencil.moveTo(x, y); if (depth < 2) h.boldPencil.moveTo(x, y); }
		else { h.pencil.lineTo(x, y); if (depth < 2) h.boldPencil.lineTo(x, y); }
		if (h.spiny && i > 1 && swell < 0.004) for (let s = 0; s < 2; s++) if (r() < 0.62) {
			const side = r() < 0.5 ? 1 : -1, l = 0.012 + r() * 0.013, sx = x + Math.cos(a) * step * r(), sy = y + Math.sin(a) * step * r(), na = a + side * (1.25 + r() * 0.5);
			h.spines.moveTo(sx, sy); h.spines.lineTo(sx + Math.cos(na) * (w + l), sy + Math.sin(na) * (w + l));
		}
		if (i === steps) break;
		bow += (r() - 0.5) * t.wobble * 0.5; bow *= 0.8;
		a += bow; x += Math.cos(a) * step; y += Math.sin(a) * step;
	}
	addStroke(h.ink, pts);
	if (depth < 2) addStroke(h.bold, coarse);
	if (last) return;
	const lean = (r() - 0.5) * 0.4, tip = t.width * 0.6;
	for (const side of [-1, 1]) branch(h, {
		...t, x, y, flare: 0, depth: depth + 1, levels: t.levels - 1, angle: a + side * t.spread * (0.6 + r() * 0.6) + lean,
		length: t.length * (0.62 + r() * 0.34), width: tip * (0.75 + r() * 0.35),
	});
}

function soma(h: Hand, radius: (a: number) => number, size: number): void {
	const pts: [number, number][] = [];
	for (let i = 0; i < 22; i++) { const a = (i / 22) * Math.PI * 2, d = size * radius(a) * (0.97 + h.r() * 0.06); pts.push([Math.cos(a) * d, Math.sin(a) * d]); }
	for (const path of [h.ink, h.bold, h.pencil, h.boldPencil]) {
		// Wound the same way as the strokes, so overlaps stay solid.
		[...pts].reverse().forEach(([x, y], i) => (i ? path.lineTo(x, y) : path.moveTo(x, y)));
		path.closePath();
	}
	// Three quick pencil hatches across the body.
	for (let i = -1; i <= 1; i++) { const o = i * size * 0.4; h.pencil.moveTo(-size * 0.45 + o, -size * 0.5); h.pencil.lineTo(size * 0.3 + o, size * 0.5); }
}

export function drawNeuron(cell: Pick<Cell, 'path' | 'kind' | 'soma' | 'inbound' | 'outbound'>): Drawing {
	const r = rng(hash(cell.path) ^ 0x5bd1), h: Hand = { ink: new Path2D(), spines: new Path2D(), pencil: new Path2D(), bold: new Path2D(), boldPencil: new Path2D(), r, spiny: cell.kind === 'pyramidal' || cell.kind === 'purkinje' };
	const s = cell.soma, richness = clamp(Math.floor(Math.log2(1 + cell.inbound)), 0, 4), axon = (from: number) => {
		if (cell.outbound) branch(h, { x: -s * 0.6, y: 0, angle: Math.PI + (r() - 0.5) * 0.3, length: from, width: 0.011, levels: 0, wobble: 0.12, spread: 0, flare: s * 0.28 });
	};
	switch (cell.kind) {
		case 'pyramidal': {
			soma(h, a => 0.84 + 0.2 * Math.cos(3 * a), s);
			branch(h, { x: s * 0.5, y: 0, angle: (r() - 0.5) * 0.2, length: 0.5 + r() * 0.1, width: 0.021 + s * 0.07, levels: Math.min(3, 1 + (richness >> 1)), wobble: 0.13, spread: 0.42, flare: s * 0.62 });
			const oblique = Math.min(5, richness + (r() < 0.5 ? 1 : 0));
			for (let i = 0; i < oblique; i++) { const side = i % 2 ? 1 : -1; branch(h, { x: s + 0.06 + i * 0.075, y: 0, angle: side * (0.75 + r() * 0.4), length: 0.17 + r() * 0.12, width: 0.011, levels: i < 2 ? 1 : 0, wobble: 0.2, spread: 0.5 }); }
			const skirt = 2 + Math.min(5, cell.inbound);
			for (let i = 0; i < skirt; i++) {
				const k = skirt === 1 ? 0.5 : i / (skirt - 1), a = Math.PI + (k - 0.5) * (skirt < 4 ? 2.1 : 3.3) + (r() - 0.5) * 0.25;
				if (Math.abs(a - Math.PI) < 0.2) continue;
				branch(h, { x: Math.cos(a) * s * 0.55, y: Math.sin(a) * s * 0.55, angle: a, length: 0.2 + r() * 0.12, width: 0.016, levels: Math.min(3, 1 + (richness >> 1)), wobble: 0.22, spread: 0.45, flare: s * 0.3 });
			}
			axon(0.42);
			break;
		}
		case 'purkinje': {
			soma(h, a => 0.92 + 0.16 * Math.cos(a), s * 1.15);
			for (const side of [-1, 1]) branch(h, { x: s * 0.8, y: 0, angle: side * (0.25 + r() * 0.2), length: 0.2, width: 0.026, levels: 4 + (richness > 2 ? 1 : 0), wobble: 0.12, spread: 0.46, flare: s * 0.42 });
			axon(0.36);
			break;
		}
		case 'stellate': {
			soma(h, a => 0.8 + 0.12 * Math.cos(5 * a), s * 0.9);
			const arms = 5 + Math.min(4, cell.inbound), turn = r() * 6;
			for (let i = 0; i < arms; i++) { const a = turn + (i / arms) * Math.PI * 2 + (r() - 0.5) * 0.3; branch(h, { x: Math.cos(a) * s * 0.5, y: Math.sin(a) * s * 0.5, angle: a, length: 0.3 + r() * 0.12, width: 0.014, levels: 1 + (richness >> 1), wobble: 0.3, spread: 0.5, flare: s * 0.26 }); }
			break;
		}
		case 'bipolar': {
			soma(h, a => 0.72 + 0.34 * Math.cos(a) ** 2, s);
			for (const a of [0, Math.PI]) branch(h, { x: Math.cos(a) * s * 0.6, y: 0, angle: a + (r() - 0.5) * 0.2, length: 0.38, width: 0.018, levels: 2, wobble: 0.16, spread: 0.36, flare: s * 0.4 });
			break;
		}
		case 'granule': {
			soma(h, () => 0.95, s * 0.95);
			for (let i = 0; i < 3; i++) { const a = i * 2.09 + r(); branch(h, { x: Math.cos(a) * s * 0.6, y: Math.sin(a) * s * 0.6, angle: a, length: 0.26 + r() * 0.16, width: 0.01, levels: i % 2, wobble: 0.34, spread: 0.6, flare: s * 0.14 }); }
		}
	}
	return h;
}
