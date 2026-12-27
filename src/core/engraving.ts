import { CEREBELLUM, CEREBRUM, STEM, SULCI, contains, type Point } from './brain';
import { rng, type Rng } from './rng';
import { addStroke } from './stroke';

/** One movement of the engraver's hand. `tone` is ink density. */
export interface Mark { path: Path2D; tone: number }

let cached: Mark[] | null = null;

/** The brain itself, in the order an engraver would cut it: contours, furrows, then shading. */
export function engraving(): Mark[] {
	if (cached) return cached;
	const r = rng(1906), marks: Mark[] = [];
	const inCortex = (x: number, y: number) => contains(CEREBRUM, x, y), hidden = (x: number, y: number) => inCortex(x, y) || contains(CEREBELLUM, x, y);
	contour(marks, STEM, r, 2.1, hidden);
	contour(marks, CEREBELLUM, r, 2.8, inCortex);
	contour(marks, CEREBRUM, r, 3.5, () => false);
	for (const line of SULCI) furrow(marks, resample(line, 6), r);
	folia(marks, r, inCortex);
	stemLines(marks, r, hidden);
	rimShade(marks, CEREBRUM, r, () => true, 17);
	rimShade(marks, CEREBELLUM, r, (x, y) => !inCortex(x, y), 13);
	return (cached = marks);
}

const resample = (line: Point[], step: number): Point[] => {
	const out: Point[] = [line[0]];
	let left = step;
	for (let i = 1; i < line.length; i++) {
		let [ax, ay] = line[i - 1];
		const [bx, by] = line[i];
		let d = Math.hypot(bx - ax, by - ay);
		while (d >= left) { ax += ((bx - ax) / d) * left; ay += ((by - ay) / d) * left; out.push([ax, ay]); d = Math.hypot(bx - ax, by - ay); left = step; }
		left -= d;
	}
	return out;
};

/** Heavier on the side away from the light, which falls from the upper left. */
function contour(marks: Mark[], ring: Point[], r: Rng, weight: number, skip: (x: number, y: number) => boolean): void {
	const pts = resample([...ring, ring[0]], 5), n = pts.length;
	for (let i = 0; i < n; i += 9) {
		const p: number[] = [];
		for (let j = i; j <= Math.min(n - 1, i + 10); j++) {
			const [x, y] = pts[j], a = pts[Math.max(0, j - 1)], b = pts[Math.min(n - 1, j + 1)];
			if (skip(x, y)) { flush(p); continue; }
			const nx = b[1] - a[1], ny = -(b[0] - a[0]), d = Math.hypot(nx, ny) || 1, shade = (nx / d) * 0.5 + (ny / d) * 0.75;
			p.push(x + (r() - 0.5) * 0.5, y + (r() - 0.5) * 0.5, (weight * (0.62 + 0.42 * shade + 0.16 * r())) / 2);
		}
		flush(p);
	}
	function flush(p: number[]) { if (p.length >= 6) { const path = new Path2D(); addStroke(path, p); marks.push({ path, tone: 1 }); } p.length = 0; }
}

function furrow(marks: Mark[], pts: Point[], r: Rng): void {
	const n = pts.length, normal = (i: number): Point => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / d, (b[0] - a[0]) / d]; };
	const taper = (i: number) => Math.min(1, Math.min(i + 0.4, n - 1 - i + 0.4) / 7);
	for (let i = 0; i < n - 1; i += 12) {
		const p: number[] = [];
		for (let j = i; j <= Math.min(n - 1, i + 13); j++) p.push(pts[j][0], pts[j][1], (0.4 + 2.5 * taper(j) * (0.8 + 0.3 * r())) / 2);
		const path = new Path2D(); addStroke(path, p); marks.push({ path, tone: 0.95 });
	}
	// Short curved hatches down both banks; the bank facing away from the light is longer and closer.
	for (const side of [-1, 1]) {
		let path = new Path2D(), k = 0;
		for (let i = 0; i < n - 1; i++) for (let t = 0; t < 1; t += 0.5) {
			const [nx, ny] = normal(i), away = (nx * 0.55 + ny * 0.83) * side > 0, reach = (away ? 15 : 6) * taper(i) * (0.45 + r() * 0.75);
			if (reach < 1.5 || r() < (away ? 0.05 : 0.62)) continue;
			const x = pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t, y = pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t, slant = 0.6;
			const ex = x + (nx * side + ny * slant) * reach, ey = y + (ny * side - nx * slant) * reach;
			addStroke(path, [x, y, 0.42, (x + ex) / 2 + nx * side * 0.8 + 0.4, (y + ey) / 2, 0.3, ex, ey, 0.06]);
			if (++k % 24 === 0) { marks.push({ path, tone: 0.7 }); path = new Path2D(); }
		}
		marks.push({ path, tone: 0.7 });
	}
}

function rimShade(marks: Mark[], ring: Point[], r: Rng, keep: (x: number, y: number) => boolean, depth: number): void {
	const pts = resample([...ring, ring[0]], 2.7), n = pts.length;
	let path = new Path2D(), k = 0;
	for (let i = 1; i < n - 1; i++) {
		const dx = pts[i + 1][0] - pts[i - 1][0], dy = pts[i + 1][1] - pts[i - 1][1], d = Math.hypot(dx, dy) || 1, nx = dy / d, ny = -dx / d, shade = nx * 0.5 + ny * 0.8;
		if (shade < 0.05 || !keep(...pts[i])) continue;
		const len = depth * (0.35 + shade) * (0.5 + r() * 0.8), [x, y] = pts[i], ex = x - (nx + ny * 0.4) * len, ey = y - (ny - nx * 0.4) * len;
		addStroke(path, [x, y, 0.5, (x + ex) / 2 - 0.6, (y + ey) / 2, 0.34, ex, ey, 0.06]);
		if (++k % 24 === 0) { marks.push({ path, tone: 0.7 }); path = new Path2D(); }
	}
	marks.push({ path, tone: 0.7 });
}

/** The fine parallel leaves of the cerebellum. */
function folia(marks: Mark[], r: Rng, skip: (x: number, y: number) => boolean): void {
	const hub: Point = [648, 604], rows = 25;
	const cast = (a: number): number => { let d = 20; while (contains(CEREBELLUM, hub[0] + Math.cos(a) * d, hub[1] + Math.sin(a) * d)) d += 3; return d; };
	for (let k = 1; k < rows; k++) {
		const a = -0.42 + (k / rows) * 1.5, far = cast(a), arch = (0.5 - k / rows) * -70, p: number[] = [];
		for (let i = 0; i <= 26; i++) {
			const t = 0.09 + (i / 26) * 0.9, sag = Math.sin(t * Math.PI) * arch * 0.42, x = hub[0] + Math.cos(a) * far * t - Math.sin(a) * sag, y = hub[1] + Math.sin(a) * far * t + Math.cos(a) * sag + Math.sin(i * 1.3 + k) * 0.8;
			if (skip(x, y) || !contains(CEREBELLUM, x, y) || r() < 0.03) { end(); continue; }
			p.push(x, y, (0.4 + 0.85 * Math.sin(t * Math.PI) * (0.6 + 0.6 * r())) / 2);
		}
		end();
		function end() { if (p.length >= 9) { const path = new Path2D(); addStroke(path, p); marks.push({ path, tone: 0.8 }); } p.length = 0; }
	}
}

/** Long contour lines down the brainstem, and the cross-fibres of the pons. */
function stemLines(marks: Mark[], r: Rng, hidden: (x: number, y: number) => boolean): void {
	const draw = (at: (t: number) => Point, tone: number) => {
		let p: number[] = [];
		const end = () => { if (p.length >= 9) { const path = new Path2D(); addStroke(path, p); marks.push({ path, tone }); } p = []; };
		for (let i = 0; i <= 22; i++) { const t = i / 22, [x, y] = at(t); if (hidden(x, y) || !contains(STEM, x, y) || r() < 0.05) end(); else p.push(x, y, 0.42 * Math.sin(0.25 + t * 2.6)); }
		end();
	};
	for (let k = 0; k < 9; k++) { const o = k / 8; draw(t => [628 + o * 66 + t * (16 - o * 8) + Math.sin(t * 5 + k) * 1.2, 706 + t * 140], 0.4 + 0.5 * o); }
	for (let k = 0; k < 11; k++) draw(t => [540 + k * 5 + t * 120, 604 + k * 9.5 + Math.sin(t * Math.PI * 0.9) * 16 - t * 22], 0.65);
}
