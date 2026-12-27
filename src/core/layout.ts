import { PIVOT, depthAt, direction, isCerebellar, rimAt, sweepArea, sweepOf, type Point } from './brain';
import { routeFibre } from './fibre';
import { assignRegions } from './regions';
import { clamp, hash, rng, smoothstep } from './rng';
import type { Cell, CellKind, Region, Scene, VaultGraph } from './types';

interface Sector { from: number; to: number; spacing: number }

/** Obsidian lists files in no promised order, so sort first: same vault, same plate. */
export function normalise(graph: VaultGraph): VaultGraph {
	const order = graph.notes.map((_, i) => i).sort((a, b) => (graph.notes[a].path < graph.notes[b].path ? -1 : 1));
	const rank = new Map(order.map((old, i) => [old, i]));
	const seen = new Set<number>(), n = graph.notes.length;
	const links = graph.links.map(([a, b]): [number, number] => [rank.get(a)!, rank.get(b)!])
		.filter(([a, b]) => { const key = a * n + b; if (a === b || seen.has(key)) return false; seen.add(key); return true; })
		.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
	return { notes: order.map(i => graph.notes[i]), links };
}

export const degrees = (graph: VaultGraph): { inbound: number[]; outbound: number[] } => {
	const inbound = graph.notes.map(() => 0), outbound = graph.notes.map(() => 0);
	for (const [a, b] of graph.links) { outbound[a]++; inbound[b]++; }
	return { inbound, outbound };
};

export function wire(cellCount: number, fibres: { from: number; to: number }[]): number[][] {
	const wiring: number[][] = Array.from({ length: cellCount }, () => []);
	fibres.forEach((f, i) => { wiring[f.from].push(i); wiring[f.to].push(i); });
	return wiring;
}

export const somaOf = (bytes: number): number => 0.085 + 0.075 * clamp(Math.log10(Math.max(1, bytes) / 200) / 2.2, 0, 1);

export function kindOf(path: string, inbound: number, degree: number, cerebellar: boolean): CellKind {
	if (degree === 0) return 'granule';
	if (cerebellar) return degree >= 3 ? 'purkinje' : 'granule';
	if (inbound >= 4) return 'pyramidal';
	const h = hash(path) % 10;
	return h < 7 ? 'pyramidal' : h < 9 ? 'stellate' : 'bipolar';
}

function sectors(counts: number[], total: number): Sector[] {
	const area = sweepArea(), whole = area[720], share = counts.map(c => c + (0.15 * total) / counts.length);
	const sum = share.reduce((a, b) => a + b, 0) || 1;
	const at = (target: number) => { let i = 0; while (i < 720 && area[i] < target) i++; return i / 720; };
	let run = 0;
	return share.map((s, i) => {
		const from = at((run / sum) * whole); run += s;
		return { from, to: at((run / sum) * whole), spacing: Math.sqrt((whole * s) / sum / Math.max(1, counts[i])) };
	});
}

/** Lay every note out on the cortex. Pure: the same graph always gives the same plate. */
export function layoutBrain(input: VaultGraph, name: string): Scene {
	const graph = normalise(input), { notes, links } = graph;
	const { names, of } = assignRegions(notes), { inbound, outbound } = degrees(graph);
	const counts = names.map((_, r) => of.filter(q => q === r).length);
	const sector = sectors(counts, notes.length);
	const maxDegree = Math.max(1, ...notes.map((_, i) => inbound[i] + outbound[i]));
	const reach = notes.map((_, i) => {
		const degree = Math.log1p(inbound[i] + outbound[i]) / Math.log1p(Math.max(12, maxDegree));
		const { spacing } = sector[of[i]], crowd = 0.24 * (1 - smoothstep(9, 30, spacing));
		return Math.min(104, spacing * (0.5 + crowd + 0.66 * degree ** 1.5));
	});
	const at = settle(graph, of, sector, reach);
	const cells = notes.map((note, i): Cell => {
		const [x, y] = at[i], r = rng(hash(note.path)), cerebellar = isCerebellar(x, y), hub = cerebellar ? [745, 640] : PIVOT;
		return {
			path: note.path, title: note.title, region: of[i], x, y, reach: reach[i], soma: somaOf(note.size),
			kind: kindOf(note.path, inbound[i], inbound[i] + outbound[i], cerebellar),
			angle: Math.atan2(y - hub[1], x - hub[0]) + (r() - 0.5) * 0.9, inbound: inbound[i], outbound: outbound[i], strength: 1,
		};
	});
	const fibres = links.map(([from, to]) => ({ from, to, strength: 0, line: routeFibre(cells[from], cells[to]) }));
	const regions = names.map((label, r): Region => {
		const mid = (sector[r].from + sector[r].to) / 2, [dx, dy] = direction(mid), rim = rimAt(mid), ax = PIVOT[0] + dx * rim * 0.8, ay = PIVOT[1] + dy * rim * 0.8;
		// A region of a few notes is pointed out by one of its cells, not by empty cortex.
		const lone = counts[r] < 6 ? cells.filter(c => c.region === r).sort((a, b) => Math.hypot(a.x - ax, a.y - ay) - Math.hypot(b.x - ax, b.y - ay))[0] : undefined;
		return { name: label, count: counts[r], anchor: lone ? [lone.x, lone.y] : [ax, ay], centre: [PIVOT[0] + dx * rim * 0.58, PIVOT[1] + dy * rim * 0.58] };
	});
	const plural = (n: number, word: string) => `${n.toLocaleString('en')} ${word}${n === 1 ? '' : 's'}`;
	return { kind: 'brain', cells, fibres, regions, wiring: wire(cells.length, fibres), caption: name, detail: `${plural(notes.length, 'note')}, ${plural(links.length, 'link')}` };
}

/** Start each note at a point fixed by its path, then ease apart, off the folds, and towards its links. */
function settle(graph: VaultGraph, of: number[], sector: Sector[], reach: number[]): Point[] {
	const pos = graph.notes.map((note, i): Point => {
		const r = rng(hash(note.path)), s = sector[of[i]], area = sweepArea(), lo = area[Math.round(s.from * 720)], hi = area[Math.round(s.to * 720)];
		let p: Point = [...PIVOT];
		for (let attempt = 0; attempt < 14; attempt++) {
			const target = lo + (hi - lo) * (0.02 + 0.96 * r());
			let a = Math.round(s.from * 720), b = Math.round(s.to * 720);
			while (a < b) { const m = (a + b) >> 1; if (area[m] < target) a = m + 1; else b = m; }
			const sweep = a / 720, [dx, dy] = direction(sweep), rad = rimAt(sweep) * Math.sqrt(r());
			p = [PIVOT[0] + dx * rad, PIVOT[1] + dy * rad];
			if (depthAt(p[0], p[1]) > 5) break;
		}
		return p;
	});
	const near: number[][] = graph.notes.map(() => []);
	for (const [a, b] of graph.links) if (of[a] === of[b]) { near[a].push(b); near[b].push(a); }
	const reaches = sector.map(s => Math.min(s.spacing * 1.35, 160)), cell = Math.max(6, Math.min(Math.max(...reaches), Math.min(...reaches) * 3)), rounds = graph.notes.length > 800 ? 40 : 90;
	for (let round = 0; round < rounds; round++) {
		const cool = Math.max(0, 1 - (round / rounds) * 1.5), grid = new Map<number, number[]>();
		pos.forEach(([x, y], i) => { const k = Math.floor(x / cell) * 4096 + Math.floor(y / cell); const b = grid.get(k); if (b) b.push(i); else grid.set(k, [i]); });
		const next = pos.map(([x, y], i): Point => {
			let fx = 0, fy = 0;
			if (near[i].length) {
				let mx = 0, my = 0;
				for (const j of near[i]) { mx += pos[j][0]; my += pos[j][1]; }
				// A short tether: enough to sort neighbours together, not enough to drain the outer folds.
				const dx = mx / near[i].length - x, dy = my / near[i].length - y, d = Math.hypot(dx, dy) || 1, pull = Math.min(d * 0.035, sector[of[i]].spacing * 0.09) * cool;
				fx += (dx / d) * pull; fy += (dy / d) * pull;
			}
			const gx = Math.floor(x / cell), gy = Math.floor(y / cell), spacing = sector[of[i]].spacing;
			for (let ax = gx - 1; ax <= gx + 1; ax++) for (let ay = gy - 1; ay <= gy + 1; ay++) for (const j of grid.get(ax * 4096 + ay) ?? []) {
				if (j === i) continue;
				const dx = x - pos[j][0], dy = y - pos[j][1], d = Math.hypot(dx, dy) || 0.01, want = Math.min(cell, spacing * 0.78 + (reach[i] + reach[j]) * 0.28);
				if (d < want) { const push = ((want - d) / d) * 0.4; fx += dx * push; fy += dy * push; }
			}
			return hold(x + clamp(fx, -30, 30), y + clamp(fy, -30, 30), sector[of[i]], clamp(spacing * 0.3, 6, 13), reach[i]);
		});
		next.forEach((p, i) => { pos[i] = p; });
	}
	return pos;
}

/** Keep a cell inside its sector and on the crown of a fold rather than in a furrow. */
function hold(x: number, y: number, s: Sector, margin: number, reach: number): Point {
	const out = Math.hypot(x - PIVOT[0], y - PIVOT[1]), rim = rimAt(sweepOf(x, y)), most = Math.max(rim * 0.4, rim - reach * 0.72);
	if (out > most) { x = PIVOT[0] + ((x - PIVOT[0]) / out) * most; y = PIVOT[1] + ((y - PIVOT[1]) / out) * most; }
	const sweep = sweepOf(x, y), pad = Math.min(0.002, (s.to - s.from) * 0.2);
	// Sectors are slivers near the pivot, so cells there may stray.
	if (out > 95 && (sweep < s.from + pad || sweep > s.to - pad)) {
		const lo = Math.abs(sweep - s.from - pad), hi = Math.abs(sweep - s.to + pad), wrap = (d: number) => Math.min(d, 1 - d);
		const turn = ((wrap(lo) < wrap(hi) ? s.from + pad : s.to - pad) - sweep) * Math.PI * 2, dx = x - PIVOT[0], dy = y - PIVOT[1];
		x = PIVOT[0] + dx * Math.cos(turn) - dy * Math.sin(turn); y = PIVOT[1] + dx * Math.sin(turn) + dy * Math.cos(turn);
	}
	const depth = depthAt(x, y);
	if (depth >= margin) return [x, y];
	if (depth < 0.5) { const d = Math.hypot(PIVOT[0] - x, PIVOT[1] - y) || 1; return [x + ((PIVOT[0] - x) / d) * 6, y + ((PIVOT[1] - y) / d) * 6]; }
	const gx = depthAt(x + 5, y) - depthAt(x - 5, y), gy = depthAt(x, y + 5) - depthAt(x, y - 5), g = Math.hypot(gx, gy) || 1, push = (margin - depth) * 0.5;
	return [x + (gx / g) * push, y + (gy / g) * push];
}
