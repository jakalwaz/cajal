import type { App } from 'obsidian';
import type { VaultGraph } from './core/types';

const folders = (ignored: string): string[] => ignored.split(',').map(f => f.trim().replace(/^\/+|\/+$/g, '')).filter(Boolean);

/** Reads only Obsidian's own index: paths, sizes, dates and resolved links. Note contents are never opened. */
export function readVault(app: App, ignored: string): VaultGraph {
	const skip = folders(ignored), files = app.vault.getMarkdownFiles().filter(f => !skip.some(s => f.path.startsWith(`${s}/`)));
	const index = new Map(files.map((f, i) => [f.path, i])), links: [number, number][] = [];
	for (const [from, targets] of Object.entries(app.metadataCache.resolvedLinks)) {
		const a = index.get(from);
		if (a === undefined) continue;
		for (const target of Object.keys(targets)) { const b = index.get(target); if (b !== undefined && b !== a) links.push([a, b]); }
	}
	return { notes: files.map(f => ({ path: f.path, title: f.basename, size: f.stat.size, mtime: f.stat.mtime })), links };
}

/** Changes only when a note or link is added, removed or renamed, not on every keystroke. */
export const signature = (g: VaultGraph): string =>
	[...g.notes.map(n => n.path).sort(), ...g.links.map(([a, b]) => `${g.notes[a].path}\n${g.notes[b].path}`).sort()].join('\t');

export function areLinked(app: App, a: string, b: string): boolean {
	const links = app.metadataCache.resolvedLinks;
	return !!(links[a]?.[b] || links[b]?.[a]);
}
