import type { Ctx } from './painter';
import type { Palette } from './palette';
import { addStroke } from './stroke';
import type { Fibre } from './types';

const lengths = new WeakMap<Fibre, Float32Array>();

function runs(f: Fibre): Float32Array {
	const have = lengths.get(f);
	if (have) return have;
	const n = f.line.length / 2, out = new Float32Array(n);
	for (let i = 1; i < n; i++) out[i] = out[i - 1] + Math.hypot(f.line[i * 2] - f.line[i * 2 - 2], f.line[i * 2 + 1] - f.line[i * 2 - 1]);
	lengths.set(f, out);
	return out;
}

function pointAt(f: Fibre, run: Float32Array, d: number): [number, number] {
	let i = 1;
	while (i < run.length - 1 && run[i] < d) i++;
	const t = Math.max(0, Math.min(1, (d - run[i - 1]) / (run[i] - run[i - 1] || 1)));
	return [f.line[i * 2 - 2] + (f.line[i * 2] - f.line[i * 2 - 2]) * t, f.line[i * 2 - 1] + (f.line[i * 2 + 1] - f.line[i * 2 - 1]) * t];
}

/**
 * Cajal marked the direction of the nerve current with small arrows. Here a drop
 * of carmine runs down each axon, arrow first; with reduced motion the arrows stand still.
 */
export function paintSignals(c: Ctx, fibres: Fibre[], k: number, elapsed: number, pal: Palette, still: boolean): void {
	const path = new Path2D(), px = 1 / k;
	fibres.forEach((f, n) => {
		const run = runs(f), total = run[run.length - 1];
		if (total < 6 * px) return;
		const travel = Math.min(2200, 600 + total * k * 1.6), p = still ? 0.6 : ((elapsed + n * 137) % (travel + 500)) / travel;
		if (p > 1.12) return;
		const head = Math.min(1, p) * total, tail = Math.max(0, p * total - Math.min(total * 0.3, 70 * px)), stroke: number[] = [], steps = 9;
		if (head - tail < px) return;
		for (let i = 0; i <= steps; i++) { const t = i / steps, [x, y] = pointAt(f, run, tail + (head - tail) * t); stroke.push(x, y, (0.15 + 1.15 * t) * px); }
		addStroke(path, stroke);
		const [x, y] = pointAt(f, run, head), [bx, by] = pointAt(f, run, Math.max(0, head - 7 * px)), a = Math.atan2(y - by, x - bx), s = 7.5 * px;
		path.moveTo(x + Math.cos(a) * s * 0.55, y + Math.sin(a) * s * 0.55);
		path.lineTo(x + Math.cos(a + 2.55) * s, y + Math.sin(a + 2.55) * s); path.lineTo(x - Math.cos(a) * s * 0.35, y - Math.sin(a) * s * 0.35); path.lineTo(x + Math.cos(a - 2.55) * s, y + Math.sin(a - 2.55) * s);
		path.closePath();
	});
	c.fillStyle = pal.carmine; c.globalAlpha = 0.95; c.fill(path); c.globalAlpha = 1;
}
