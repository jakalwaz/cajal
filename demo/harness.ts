import { Panel } from '../src/core/panel';
import { EMPTY_MEMORY, linkKey, recordVisit, type Memory } from '../src/core/memory';
// @ts-expect-error plain JavaScript, shared with the Node scripts
import { makeVault } from './fiction.mjs';
import type { VaultGraph } from '../src/core/types';

// ?n=250&dark=1&still=1&walk=1&notice=0
const q = new URLSearchParams(location.search), root = document.getElementById('view')!, dark = q.has('dark');
const graph: VaultGraph = makeVault(Number(q.get('n') ?? 250)), DAY = 86_400_000;

/** A few months of pretend reading, so well-worn paths show. */
function walk(memory: Memory): Memory {
	const next = new Map<number, number[]>(); for (const [a, b] of graph.links) { next.set(a, [...(next.get(a) ?? []), b]); next.set(b, [...(next.get(b) ?? []), a]); }
	let seed = 7; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
	for (let trip = 0; trip < 46; trip++) {
		let at = Math.floor(r() ** 1.6 * graph.notes.length), from: string | undefined; const start = Date.now() - (46 - trip) * 1.6 * DAY;
		for (let s = 0; s < 7; s++) {
			const note = graph.notes[at]; memory = recordVisit(memory, { path: note.path, mtime: note.mtime, now: start + s * 60_000, halfLifeDays: 30, linkedFrom: from });
			from = note.path; const ways = next.get(at) ?? []; if (!ways.length) break;
			const worn = ways.find(w => memory.links[linkKey(note.path, graph.notes[w].path)]); at = worn !== undefined && r() < 0.35 ? worn : ways[Math.floor(r() * ways.length)];
		}
	}
	return memory;
}

document.documentElement.style.background = dark ? '#1a1d1c' : '#e2d3b0';
let memory = q.has('walk') ? walk(EMPTY_MEMORY) : EMPTY_MEMORY, last: string | null = graph.notes[0]?.path ?? null;
const opened: string[] = [], saved: { name: string; blob: Blob }[] = [];
const panel = new Panel(root, { graph, memory, vaultName: 'The Orrin notebooks', active: last, dark, still: q.has('still'), halfLifeDays: 30, showNotice: q.get('notice') === '1' }, {
	open: path => {
		opened.push(path); const at = graph.notes.findIndex(n => n.path === path), linked = last !== null && graph.links.some(([a, b]) => (a === at && graph.notes[b].path === last) || (b === at && graph.notes[a].path === last));
		memory = recordVisit(memory, { path, mtime: graph.notes[at].mtime, now: Date.now(), halfLifeDays: 30, linkedFrom: linked ? last! : undefined }); last = path; panel.setActive(path); panel.setMemory(memory);
	},
	save: (blob, name) => { saved.push({ blob, name }); }, dismissNotice: () => undefined, fail: message => console.warn(message),
});
const t = performance.now(); panel.setGraph(graph); const layoutMs = performance.now() - t;
Object.assign(window, { cajal: { panel, opened, saved, layoutMs, graph, memory: () => memory } });
