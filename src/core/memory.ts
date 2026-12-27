/** What the plugin remembers: how strongly, and when, each note or link was last used. */
export interface Trace { s: number; t: number; v: number }
export interface Memory { notes: Record<string, Trace>; links: Record<string, Trace>; /** When the reader last wiped their history, so sync cannot bring it back. */ clearedAt?: number }

export const DAY = 86_400_000;
export const EMPTY_MEMORY: Memory = { notes: {}, links: {} };
const GAIN = 0.4;
/** Ink given to a note known only by its file date: never quite as dark as one you opened. */
const SEED = 0.8;
/** Flicking between tabs should not count as revisiting. */
const REPEAT_MS = 30_000;

export const linkKey = (a: string, b: string): string => (a < b ? `${a}\n${b}` : `${b}\n${a}`);

const fade = (s: number, t: number, now: number, halfLifeDays: number): number =>
	s * 2 ** (-Math.max(0, now - t) / (halfLifeDays * DAY));

export const strengthOf = (trace: Trace | undefined, now: number, halfLifeDays: number): number =>
	trace ? fade(trace.s, trace.t, now, halfLifeDays) : 0;

/** An opened note uses its own record; an unopened one falls back to its modified date. */
export const noteStrength = (memory: Memory, path: string, mtime: number, now: number, halfLifeDays: number): number =>
	memory.notes[path] ? strengthOf(memory.notes[path], now, halfLifeDays) : fade(SEED, mtime, now, halfLifeDays);

function strengthen(trace: Trace | undefined, before: number, now: number): Trace {
	if (trace && now - trace.t < REPEAT_MS) return trace;
	return { s: before + (1 - before) * GAIN, t: now, v: (trace?.v ?? 0) + 1 };
}

export interface Visit { path: string; mtime: number; now: number; halfLifeDays: number; /** Previous note, if linked to this one. */ linkedFrom?: string }

export function recordVisit(memory: Memory, visit: Visit): Memory {
	const { path, mtime, now, halfLifeDays, linkedFrom } = visit;
	const before = noteStrength(memory, path, mtime, now, halfLifeDays);
	const notes = { ...memory.notes, [path]: strengthen(memory.notes[path], before, now) };
	if (!linkedFrom) return { ...memory, notes };
	const key = linkKey(path, linkedFrom), link = memory.links[key];
	return { ...memory, notes, links: { ...memory.links, [key]: strengthen(link, strengthOf(link, now, halfLifeDays), now) } };
}

const remap = (record: Record<string, Trace>, key: (k: string) => string | null): Record<string, Trace> =>
	Object.fromEntries(Object.entries(record).flatMap(([k, v]) => { const next = key(k); return next === null ? [] : [[next, v]]; }));

export const renameNote = (memory: Memory, from: string, to: string): Memory => ({
	...memory,
	notes: remap(memory.notes, k => (k === from ? to : k)),
	links: remap(memory.links, k => {
		const [a, b] = k.split('\n');
		return a === from || b === from ? linkKey(a === from ? to : a, b === from ? to : b) : k;
	}),
});

export const forgetNote = (memory: Memory, path: string): Memory => ({
	...memory,
	notes: remap(memory.notes, k => (k === path ? null : k)),
	links: remap(memory.links, k => (k.split('\n').includes(path) ? null : k)),
});

/** data.json is external input: keep only well-formed traces. */
export function parseMemory(raw: unknown): Memory {
	const clean = (value: unknown): Record<string, Trace> =>
		Object.fromEntries(Object.entries(value && typeof value === 'object' ? value : {}).filter((entry): entry is [string, Trace] => {
			const t = entry[1] as Partial<Trace> | null;
			return !!t && [t.s, t.t, t.v].every(Number.isFinite) && t.s! >= 0 && t.s! <= 1;
		}));
	const source = (raw && typeof raw === 'object' ? raw : {}) as Partial<Memory>;
	return { notes: clean(source.notes), links: clean(source.links), ...(Number.isFinite(source.clearedAt) && { clearedAt: source.clearedAt }) };
}

export interface FadingInput { path: string; title: string; degree: number; strength: number; lastSeen: number }

/** Well connected but neglected: rank by links, weighted by how much ink has gone. */
export const fadingNotes = (notes: FadingInput[], limit = 5): FadingInput[] =>
	notes.filter(n => n.degree >= 3 && n.strength < 0.35)
		.map(n => ({ n, score: (1 - n.strength) * Math.log1p(n.degree) }))
		.sort((a, b) => b.score - a.score || (a.n.path < b.n.path ? -1 : 1))
		.slice(0, limit).map(({ n }) => n);

export const clearMemory = (now: number): Memory => ({ ...EMPTY_MEMORY, clearedAt: now });

/** Two devices, one vault: for each trace keep whichever was used last, and nothing from before either was cleared. */
export function mergeMemory(a: Memory, b: Memory): Memory {
	const later = (x: Record<string, Trace>, y: Record<string, Trace>) => ({ ...x, ...Object.fromEntries(Object.entries(y).filter(([k, t]) => !x[k] || t.t > x[k].t)) });
	const clearedAt = Math.max(a.clearedAt ?? 0, b.clearedAt ?? 0);
	const kept = (x: Record<string, Trace>) => Object.fromEntries(Object.entries(x).filter(([, t]) => t.t > clearedAt));
	return { notes: kept(later(a.notes, b.notes)), links: kept(later(a.links, b.links)), ...(clearedAt > 0 && { clearedAt }) };
}
