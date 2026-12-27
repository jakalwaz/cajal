// Grows the cortical folds once, offline, and writes them as plain polylines.
// The primary fissures are hand-placed; the rest is a local-activation /
// lateral-inhibition pattern that settles around them, then gets thinned to lines.
import { writeFileSync } from 'node:fs';

const W = 1000, H = 860, S = 2, gw = W / S, gh = H / S;

const CEREBRUM = [[93,352],[104,285],[138,212],[198,150],[280,103],[372,72],[470,56],[570,59],[665,81],[752,122],[828,182],[882,256],[912,336],[914,408],[888,466],[842,502],[776,520],[700,536],[620,562],[540,590],[450,610],[372,607],[308,584],[270,545],[258,503],[272,470],[262,452],[196,450],[136,428],[101,396]];
const CEREBELLUM = [[640,590],[668,556],[726,538],[796,526],[858,516],[902,536],[913,586],[886,642],[828,684],[754,700],[690,684],[650,644]];
// Cut short and at a slant, the way an anatomist sections the medulla.
const STEM = [[548,586],[540,622],[552,660],[584,690],[610,712],[622,738],[629,764],[631,770],[636,771],[664,764],[692,752],[697,749],[697,744],[696,722],[692,700],[680,650],[668,600],[620,566]];
const PRIMARY = {
	lateral: [[266,466],[340,456],[420,441],[500,417],[580,386],[640,352],[662,318]],
	central: [[528,57],[512,110],[486,160],[496,212],[468,262],[456,318],[428,372],[424,398]],
	precentral: [[420,96],[404,160],[414,214],[384,268],[372,330],[352,386]],
	postcentral: [[600,70],[592,128],[566,182],[578,236],[552,290],[544,340]],
	temporal: [[300,528],[390,516],[480,496],[570,466],[650,430],[712,388],[736,336]],
	occipital: [[806,168],[784,216],[770,262]],
};

const rng = (a => () => { a |= 0; a = a + 0x6d2b79f5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; })(Number(process.argv[2] ?? 1888));

function spline(pts, closed, step = 6) {
	const out = [], n = pts.length, at = i => closed ? pts[(i + n) % n] : pts[Math.max(0, Math.min(n - 1, i))];
	for (let i = 0; i < (closed ? n : n - 1); i++) {
		const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
		const k = Math.max(2, Math.round(Math.hypot(c[0] - b[0], c[1] - b[1]) / step));
		for (let j = 0; j < k; j++) {
			const t = j / k, f = q => .5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t ** 3);
			out.push([f(0), f(1)]);
		}
	}
	if (!closed) out.push(pts[n - 1]);
	return out;
}
const inside = (poly, x, y) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [a, b] = poly[i], [d, e] = poly[j]; if (b > y !== e > y && x < (d - a) * (y - b) / (e - b) + a) c = !c; } return c; };

const outline = spline(CEREBRUM, true);
const idx = (x, y) => y * gw + x;
const mask = new Float32Array(gw * gh), pin = new Float32Array(gw * gh);
for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) mask[idx(x, y)] = inside(outline, x * S, y * S) ? 1 : 0;
for (const line of Object.values(PRIMARY)) for (const [x, y] of spline(line, false, 2)) for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) if (dx * dx + dy * dy <= 16) { const i = idx(Math.round(x / S) + dx, Math.round(y / S) + dy); if (mask[i]) pin[i] = 1; }

function blur(src, sigma) {
	const r = Math.ceil(sigma * 2.6), k = []; for (let i = -r; i <= r; i++) k.push(Math.exp(-i * i / 2 / sigma / sigma));
	const pass = (a, dx, dy) => { const o = new Float32Array(a.length); for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) { let s = 0; for (let i = -r; i <= r; i++) { const X = x + i * dx, Y = y + i * dy; if (X >= 0 && Y >= 0 && X < gw && Y < gh) s += a[idx(X, Y)] * k[i + r]; } o[idx(x, y)] = s; } return o; };
	return pass(pass(src, 1, 0), 0, 1);
}
const s1 = 4.7, s2 = 7.9, m1 = blur(mask, s1), m2 = blur(mask, s2);
let u = Float32Array.from(mask, m => m * (rng() - .5) * .4);
for (let it = 0; it < 46; it++) {
	const v = u.map((x, i) => pin[i] ? 1 : x * mask[i]);
	const a = blur(v, s1), b = blur(v, s2);
	u = u.map((_, i) => mask[i] ? Math.tanh(9 * (a[i] / m1[i] - b[i] / m2[i]) + .2) : 0);
}

// Thin the furrow phase to one-pixel lines (Zhang-Suen).
let g = Uint8Array.from(u, (x, i) => mask[i] && (x > 0 || pin[i]) ? 1 : 0);
for (let changed = true; changed;) {
	changed = false;
	for (const odd of [0, 1]) {
		const kill = [];
		for (let y = 1; y < gh - 1; y++) for (let x = 1; x < gw - 1; x++) {
			if (!g[idx(x, y)]) continue;
			const p = [g[idx(x, y - 1)], g[idx(x + 1, y - 1)], g[idx(x + 1, y)], g[idx(x + 1, y + 1)], g[idx(x, y + 1)], g[idx(x - 1, y + 1)], g[idx(x - 1, y)], g[idx(x - 1, y - 1)]];
			const B = p.reduce((a, b) => a + b), A = p.filter((q, i) => !q && p[(i + 1) % 8]).length;
			if (B < 2 || B > 6 || A !== 1) continue;
			if (odd ? p[0] * p[2] * p[6] || p[0] * p[4] * p[6] : p[0] * p[2] * p[4] || p[2] * p[4] * p[6]) continue;
			kill.push(idx(x, y));
		}
		if (kill.length) changed = true;
		for (const i of kill) g[i] = 0;
	}
}
const nb = i => [-gw, 1, gw, -1, -gw + 1, gw + 1, gw - 1, -gw - 1].map(d => i + d).filter(j => g[j]);
const seen = new Set(), key = (a, b) => a < b ? a + '_' + b : b + '_' + a, lines = [];
const nodes = []; g.forEach((v, i) => { if (v && nb(i).length !== 2) nodes.push(i); });
for (const n of nodes) for (let q of nb(n)) {
	if (seen.has(key(n, q))) continue;
	const path = [n]; let p = n;
	for (;;) { seen.add(key(p, q)); path.push(q); const next = nb(q); if (next.length !== 2) break; const r = next[0] === p ? next[1] : next[0]; if (seen.has(key(q, r))) break; p = q; q = r; }
	lines.push(path.map(i => [(i % gw) * S, Math.floor(i / gw) * S]));
}
// Join lines that meet at a junction and run on straight, so strokes read as one gesture.
const len = l => l.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - l[i][0], p[1] - l[i][1]), 0);
let L = lines.filter(l => len(l) > 6);
const dir = l => { const a = l[l.length - 1], b = l[Math.max(0, l.length - 8)]; const d = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1; return [(a[0] - b[0]) / d, (a[1] - b[1]) / d]; };
for (let merged = true; merged;) {
	merged = false; let best = null;
	for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) for (const fi of [0, 1]) for (const fj of [0, 1]) {
		const a = fi ? [...L[i]].reverse() : L[i], b = fj ? [...L[j]].reverse() : L[j], e = a[a.length - 1], f = b[b.length - 1];
		const gap = Math.hypot(e[0] - f[0], e[1] - f[1]);
		if (gap > 30) continue;
		const da = dir(a), db = dir(b), c = -(da[0] * db[0] + da[1] * db[1]);
		if (gap > 9 && ((f[0] - e[0]) * da[0] + (f[1] - e[1]) * da[1]) / gap < .8) continue;
		if (c > .55 && (!best || c > best.c)) best = { c, i, j, m: [...a, ...[...b].reverse()] };
	}
	if (best) { L = L.filter((_, k) => k !== best.i && k !== best.j).concat([best.m]); merged = true; }
}
const smooth = (l, n) => { for (let k = 0; k < n; k++) l = l.map((p, i) => i === 0 || i === l.length - 1 ? p : [(l[i - 1][0] + 2 * p[0] + l[i + 1][0]) / 4, (l[i - 1][1] + 2 * p[1] + l[i + 1][1]) / 4]); return l; };
const thin = (l, step) => { const o = [l[0]]; for (const p of l) { const q = o[o.length - 1]; if (Math.hypot(p[0] - q[0], p[1] - q[1]) >= step) o.push(p); } o.push(l[l.length - 1]); return o; };
const nearLateral = spline(PRIMARY.lateral, false, 4);
const sulci = L.filter(l => len(l) > 20).map(l => thin(smooth(l, 14), 9)).sort((a, b) => len(b) - len(a))
	.map(l => ({ l, deep: l.filter(p => nearLateral.some(q => Math.hypot(p[0] - q[0], p[1] - q[1]) < 10)).length > l.length * .4 }));

// Furrows that stop just short of the rim run out over it.
const reach = l => {
	const run = p => { const near = outline.reduce((m, q) => { const d = Math.hypot(q[0] - p[0], q[1] - p[1]); return d < m.d ? { d, q } : m; }, { d: 26, q: null }); return near.q; };
	const a = run(l[0]), b = run(l[l.length - 1]);
	return [...(a ? [a] : []), ...l, ...(b ? [b] : [])];
};
// A slow wander keeps long furrows from running ruler-straight.
const warp = ([x, y]) => [x + 5 * Math.sin(y / 23 + x / 61) + 3 * Math.sin(y / 11 - x / 37), y + 5 * Math.sin(x / 27 - y / 53) + 3 * Math.sin(x / 12 + y / 41)];
for (const s of sulci) s.l = smooth(reach(thin(s.l, 6).map(warp)), 3);

// Notch the outline wherever a furrow reaches it, and swell it between furrows.
const ends = sulci.flatMap(({ l }) => [l[0], l[l.length - 1]]);
const c = [500, 340];
const rim = outline.map(([x, y]) => {
	const d = Math.min(...ends.map(e => Math.hypot(e[0] - x, e[1] - y))), k = 7 - 15 * Math.exp(-d * d / 170), r = Math.hypot(x - c[0], y - c[1]);
	return [x + (x - c[0]) / r * k, y + (y - c[1]) / r * k];
});
const flat = l => l.flatMap(p => p.map(v => Math.round(v)));
const data = { cerebrum: flat(thin(smooth(rim, 2), 7)), cerebellum: flat(spline(CEREBELLUM, true, 12)), stem: flat(spline(STEM, true, 14)), lateral: flat(spline(PRIMARY.lateral, false, 12)), sulci: sulci.map(s => flat(s.l)) };
writeFileSync(new URL('../src/core/brain-data.ts', import.meta.url), `// Generated by tools/grow-brain.mjs. Flat [x, y, x, y, ...] polylines on a ${W} x ${H} plate.\nexport const BRAIN_DATA = ${JSON.stringify(data)};\n`);
console.log(sulci.length, 'sulci', JSON.stringify(data).length, 'bytes');
if (process.argv[3]) { const P = f => { let s = ''; for (let i = 0; i < f.length; i += 2) s += (i ? 'L' : 'M') + f[i] + ' ' + f[i + 1]; return s; };
	writeFileSync(process.argv[3], `<body style="margin:0;background:#e4d6b8"><svg width=1000 height=860 fill=none stroke=#2a2018 stroke-width=2.4 stroke-linecap=round><path d="${P(data.stem)}Z"/><path fill=#e4d6b8 d="${P(data.cerebellum)}Z"/><path fill=#e4d6b8 d="${P(data.cerebrum)}Z"/>${data.sulci.map(s => `<path d="${P(s)}"/>`).join('')}</svg>`); }
