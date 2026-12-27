import { BRAIN_DATA } from './brain-data';
import { PLATE } from './types';

export type Point = [number, number];
const unflatten = (f: number[]): Point[] => Array.from({ length: f.length / 2 }, (_, i) => [f[i * 2], f[i * 2 + 1]]);

export const CEREBRUM = unflatten(BRAIN_DATA.cerebrum);
export const CEREBELLUM = unflatten(BRAIN_DATA.cerebellum);
export const STEM = unflatten(BRAIN_DATA.stem);
export const SULCI = BRAIN_DATA.sulci.map(unflatten);

/** Pivot of the sweep that lays folders round the brain: just above the lateral fissure. */
export const PIVOT: Point = [470, 425];
/** The sweep starts where the lateral fissure opens, between frontal and temporal poles. */
const CUT = (191 / 180) * Math.PI;
const TAU = Math.PI * 2;

const wrap = (turn: number): number => ((turn % 1) + 1) % 1;
const wander = (r: number): number => Math.min(1, r / 160);

/** 0..1 round the brain: frontal, parietal, occipital, cerebellum, temporal. Bent a little, so regions meet along wandering lines and not pie cuts. */
export function sweepOf(x: number, y: number): number {
	const dx = x - PIVOT[0], dy = PIVOT[1] - y, far = wander(Math.hypot(dx, dy)), plain = wrap((CUT - Math.atan2(dy, dx)) / TAU);
	const bend = far * (0.02 * Math.sin(x / 31 + y / 57) + 0.012 * Math.sin(y / 19 - x / 43)) * Math.min(1, plain * 14, (1 - plain) * 14);
	return Math.max(0, Math.min(0.9999, plain + bend));
}
export const direction = (sweep: number): Point => { const a = CUT - sweep * TAU; return [Math.cos(a), -Math.sin(a)]; };

export function contains(poly: Point[], x: number, y: number): boolean {
	let c = false;
	for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
		const [ax, ay] = poly[i], [bx, by] = poly[j];
		if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) c = !c;
	}
	return c;
}

const STEP = 5, GW = PLATE.width / STEP, GH = PLATE.height / STEP;

/** Distance from every grid point to the nearest fold or edge; 0 outside the brain. */
interface Field { depth: Float32Array; cerebellar: Uint8Array; rim: Float32Array }
let cached: Field | null = null;

export function field(): Field {
	if (cached) return cached;
	const depth = new Float32Array(GW * GH), cerebellar = new Uint8Array(GW * GH);
	for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {
		const i = y * GW + x, px = x * STEP, py = y * STEP;
		const cortex = contains(CEREBRUM, px, py);
		cerebellar[i] = !cortex && contains(CEREBELLUM, px, py) ? 1 : 0;
		depth[i] = cortex || cerebellar[i] ? 1e6 : 0;
	}
	for (const line of SULCI) for (let i = 1; i < line.length; i++) for (let t = 0; t <= 1; t += 0.34) {
		const x = line[i - 1][0] + (line[i][0] - line[i - 1][0]) * t, y = line[i - 1][1] + (line[i][1] - line[i - 1][1]) * t;
		depth[Math.round(y / STEP) * GW + Math.round(x / STEP)] = 0;
	}
	const relax = (i: number, j: number, d: number) => { if (depth[j] + d < depth[i]) depth[i] = depth[j] + d; };
	const D = STEP * Math.SQRT2;
	for (let y = 1; y < GH - 1; y++) for (let x = 1; x < GW - 1; x++) { const i = y * GW + x; relax(i, i - 1, STEP); relax(i, i - GW, STEP); relax(i, i - GW - 1, D); relax(i, i - GW + 1, D); }
	for (let y = GH - 2; y > 0; y--) for (let x = GW - 2; x > 0; x--) { const i = y * GW + x; relax(i, i + 1, STEP); relax(i, i + GW, STEP); relax(i, i + GW + 1, D); relax(i, i + GW - 1, D); }
	const rim = Float32Array.from({ length: 361 }, (_, s) => {
		const [dx, dy] = direction(s / 360);
		let r = 560;
		while (r > 40) { const x = PIVOT[0] + dx * r, y = PIVOT[1] + dy * r; if (contains(CEREBRUM, x, y) || contains(CEREBELLUM, x, y)) break; r -= 4; }
		return r;
	});
	cached = { depth, cerebellar, rim };
	return cached;
}

/** Bilinear, so the push away from a fold is smooth. */
export function depthAt(x: number, y: number): number {
	const { depth } = field();
	const gx = Math.max(0, Math.min(GW - 1.001, x / STEP)), gy = Math.max(0, Math.min(GH - 1.001, y / STEP));
	const ix = gx | 0, iy = gy | 0, fx = gx - ix, fy = gy - iy, i = iy * GW + ix;
	return (depth[i] * (1 - fx) + depth[i + 1] * fx) * (1 - fy) + (depth[i + GW] * (1 - fx) + depth[i + GW + 1] * fx) * fy;
}

export const isCerebellar = (x: number, y: number): boolean => field().cerebellar[Math.round(y / STEP) * GW + Math.round(x / STEP)] === 1;
export const rimAt = (sweep: number): number => field().rim[Math.max(0, Math.min(360, Math.round(sweep * 360)))];

/** Brain area falling in each of 720 slices of the sweep, as a running total. */
let areas: Float32Array | null = null;
export function sweepArea(): Float32Array {
	if (areas) return areas;
	const bins = new Float32Array(721), { depth } = field();
	for (let i = 0; i < depth.length; i++) if (depth[i] > 0) bins[1 + Math.min(719, Math.floor(sweepOf((i % GW) * STEP, Math.floor(i / GW) * STEP) * 720))] += STEP * STEP;
	for (let i = 1; i < 721; i++) bins[i] += bins[i - 1];
	return (areas = bins);
}
