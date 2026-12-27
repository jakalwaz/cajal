import { curve } from './fibre';
import { degrees, kindOf, normalise, somaOf, wire } from './layout';
import { hash, rng } from './rng';
import { PLATE, type Cell, type Fibre, type Scene, type VaultGraph } from './types';
import type { Point } from './brain';

const MOST = 36;

/** One note under the microscope, with the notes it is wired to arranged round it. */
export function layoutLocal(input: VaultGraph, path: string, aspect: number): Scene | null {
	const graph = normalise(input), centre = graph.notes.findIndex(n => n.path === path);
	if (centre < 0) return null;
	const { inbound, outbound } = degrees(graph), degree = (i: number) => inbound[i] + outbound[i];
	const linked = [...new Set(graph.links.flatMap(([a, b]) => (a === centre ? [b] : b === centre ? [a] : [])))].sort((a, b) => degree(b) - degree(a) || a - b);
	const shown = linked.slice(0, MOST), place = [centre, ...shown], index = new Map(place.map((n, i) => [n, i]));
	const height = Math.min(PLATE.height, PLATE.width / aspect), width = Math.min(PLATE.width, height * aspect);
	const inner = shown.length <= 9 ? shown.length : Math.ceil(shown.length * 0.4), spin = (hash(path) % 628) / 100;
	const at = (i: number): Point => {
		if (i === 0) return [PLATE.width / 2, PLATE.height / 2];
		const ring = i <= inner ? 0 : 1, k = ring ? i - inner - 1 : i - 1, n = ring ? shown.length - inner : inner;
		const r = rng(hash(graph.notes[place[i]].path)), a = spin + ring * 0.4 + ((k + (r() - 0.5) * 0.3) / Math.max(1, n)) * Math.PI * 2, d = (shown.length <= 9 ? 0.36 : ring ? 0.42 : 0.27) + (r() - 0.5) * 0.04;
		return [PLATE.width / 2 + Math.cos(a) * width * d, PLATE.height / 2 + Math.sin(a) * height * d];
	};
	const small = Math.min(62, Math.sqrt((width * height) / (shown.length + 6)) * 0.36);
	const cells = place.map((n, i): Cell => {
		const note = graph.notes[n], [x, y] = at(i);
		return {
			path: note.path, title: note.title, region: 0, x, y, reach: i ? small * (0.8 + 0.4 * Math.min(1, degree(n) / 20)) : Math.min(118, small * 2.1), soma: somaOf(note.size),
			kind: i ? kindOf(note.path, inbound[n], degree(n), false) : 'pyramidal',
			angle: i ? Math.atan2(y - PLATE.height / 2, x - PLATE.width / 2) : -Math.PI / 2, inbound: inbound[n], outbound: outbound[n], strength: 1,
		};
	});
	const fibres = graph.links.flatMap(([a, b]): Fibre[] => {
		const from = index.get(a), to = index.get(b);
		return from === undefined || to === undefined ? [] : [{ from, to, strength: 0, line: arc(cells[from], cells[to]) }];
	});
	const rest = linked.length - shown.length, count = linked.length;
	return {
		kind: 'local', cells, fibres, regions: [], wiring: wire(cells.length, fibres), caption: graph.notes[centre].title,
		detail: count === 0 ? 'No linked notes yet' : `${count} linked note${count === 1 ? '' : 's'}${rest ? `, ${MOST} best connected shown` : ''}`,
	};
}

function arc(a: Cell, b: Cell): Float32Array {
	const r = rng(hash(a.path) ^ Math.imul(hash(b.path), 31)), dx = b.x - a.x, dy = b.y - a.y, bend = (0.1 + r() * 0.16) * (r() < 0.5 ? -1 : 1), d = Math.hypot(dx, dy) || 1, stop = 1 - (b.reach * 0.3) / d;
	return curve([[a.x, a.y], [a.x + dx * 0.33 - dy * bend, a.y + dy * 0.33 + dx * bend], [a.x + dx * 0.68 - dy * bend * 0.7, a.y + dy * 0.68 + dx * bend * 0.7], [a.x + dx * stop, a.y + dy * stop]], 10);
}
