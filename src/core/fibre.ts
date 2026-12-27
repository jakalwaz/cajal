import { PIVOT, direction, rimAt, sweepOf, type Point } from './brain';
import { hash, lerp, rng } from './rng';
import type { Cell } from './types';

/** Points for one Catmull-Rom curve through the control points. */
export function curve(points: Point[], steps: number): Float32Array {
	const n = points.length, out = new Float32Array(((n - 1) * steps + 1) * 2);
	let o = 0;
	for (let i = 0; i < n - 1; i++) {
		const a = points[Math.max(0, i - 1)], b = points[i], c = points[i + 1], d = points[Math.min(n - 1, i + 2)];
		for (let s = 0; s < steps; s++) {
			const t = s / steps, t2 = t * t, t3 = t2 * t;
			for (const q of [0, 1] as const) out[o++] = 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t2 + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t3);
		}
	}
	out[o++] = points[n - 1][0]; out[o] = points[n - 1][1];
	return out;
}

/** An axon leaves from the base of the soma, opposite the apical dendrite. */
const hillock = (c: Cell): Point => [c.x - Math.cos(c.angle) * c.reach * 0.42, c.y - Math.sin(c.angle) * c.reach * 0.42];

/** ...and ends just short of the target soma, among its dendrites. */
function synapse(c: Cell, from: Point): Point {
	const d = Math.hypot(from[0] - c.x, from[1] - c.y) || 1, r = Math.min(d * 0.5, c.reach * 0.3);
	return [c.x + ((from[0] - c.x) / d) * r, c.y + ((from[1] - c.y) / d) * r];
}

/**
 * Near notes are joined by short arcs. Distant ones dive to a shared tract that
 * bows round the lateral fissure, the way the long association fibres do.
 */
export function routeFibre(a: Cell, b: Cell): Float32Array {
	const r = rng(hash(a.path) ^ Math.imul(hash(b.path), 31)), start: Point = [a.x, a.y], out = hillock(a);
	const sa = sweepOf(out[0], out[1]), sb = sweepOf(b.x, b.y), gap = Math.abs(sa - sb), distance = Math.hypot(a.x - b.x, a.y - b.y);
	if (a.region === b.region || gap < 0.07 || distance < 90) {
		const bend = (r() - 0.5) * 0.5, mx = lerp(out[0], b.x, 0.5), my = lerp(out[1], b.y, 0.5);
		const mid: Point = [lerp(mx, PIVOT[0], 0.1) + (b.y - a.y) * bend, lerp(my, PIVOT[1], 0.1) - (b.x - a.x) * bend];
		const lip: Point = [lerp(a.x, out[0], 0.45), lerp(a.y, out[1], 0.45)];
		return curve([start, lip, mid, synapse(b, mid)], 7);
	}
	const tract = 0.4 + 0.2 * (((a.region * 7 + b.region * 13) % 10) / 10), lane = tract + (r() - 0.5) * 0.07;
	const knots = Math.max(2, Math.round(gap / 0.055)), middle: Point[] = [];
	for (let i = 0; i <= knots; i++) {
		const sweep = lerp(sa, sb, 0.12 + (0.76 * i) / knots), [dx, dy] = direction(sweep), rad = Math.min(rimAt(sweep), 380) * (lane + 0.02 * Math.sin(i * 2.1 + r() * 2));
		middle.push([PIVOT[0] + dx * rad, PIVOT[1] + dy * rad]);
	}
	return curve([start, out, ...middle, synapse(b, middle[middle.length - 1])], 4);
}
