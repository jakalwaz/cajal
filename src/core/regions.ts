import type { Note } from './types';

const MAX_REGIONS = 12;
export const LOOSE = 'Loose notes';
export const OTHER = 'Other folders';

const folderAt = (path: string, depth: number): string => path.split('/').slice(0, -1).slice(0, depth).join('/');

/**
 * Folders become regions. If one top-level folder holds most of the vault it is
 * opened up a level, so "Notes/" does not become the whole brain.
 */
export function assignRegions(notes: Note[]): { names: string[]; of: number[] } {
	let keys = notes.map(n => folderAt(n.path, 1));
	for (let depth = 2; depth <= 4; depth++) {
		const [top, count] = tally(keys)[0] ?? ['', 0];
		if (!top || count < notes.length * 0.6) break;
		const deeper = keys.map((k, i) => (k === top ? folderAt(notes[i].path, depth) : k));
		if (new Set(deeper).size === new Set(keys).size) break;
		keys = deeper;
	}
	const ranked = tally(keys).map(([k]) => k);
	const kept = new Set(ranked.length > MAX_REGIONS ? ranked.slice(0, MAX_REGIONS - 1) : ranked);
	const labelled = keys.map(k => (kept.has(k) ? k : OTHER));
	const names = [...new Set(labelled)].sort();
	const index = new Map(names.map((n, i) => [n, i]));
	const short = names.map(n => (n === '' ? LOOSE : n.split('/').pop()!));
	return { names: short, of: labelled.map(k => index.get(k)!) };
}

function tally(keys: string[]): [string, number][] {
	const counts = new Map<string, number>();
	for (const k of keys) counts.set(k, (counts.get(k) ?? 0) + 1);
	return [...counts].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
}
