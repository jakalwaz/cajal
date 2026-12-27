import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clearMemory, DAY, EMPTY_MEMORY, fadingNotes, forgetNote, linkKey, mergeMemory, noteStrength, parseMemory, recordVisit, renameNote, strengthOf } from '../src/core/memory';
import { layoutBrain } from '../src/core/layout';
import { layoutLocal } from '../src/core/local';
import { assignRegions, OTHER } from '../src/core/regions';
import { CEREBELLUM, CEREBRUM, contains } from '../src/core/brain';
// @ts-ignore plain JavaScript shared with the demo
import { makeVault } from '../demo/fiction.mjs';

const T = 1_900_000_000_000, H = 30, near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);
const visit = (m: typeof EMPTY_MEMORY, path: string, now: number, linkedFrom?: string) => recordVisit(m, { path, mtime: 0, now, halfLifeDays: H, linkedFrom });
const shuffled = (g: any) => { const order = g.notes.map((_: unknown, i: number) => i).reverse(), at = new Map(order.map((o: number, i: number) => [o, i])); return { notes: order.map((i: number) => g.notes[i]), links: g.links.map(([a, b]: number[]) => [at.get(a), at.get(b)]).reverse() }; };

test('ink halves every half-life, and the half-life is adjustable after the fact', () => {
	const trace = { s: 0.8, t: T, v: 1 };
	near(strengthOf(trace, T, H), 0.8); near(strengthOf(trace, T + H * DAY, H), 0.4); near(strengthOf(trace, T + H * DAY, 10), 0.1);
	near(strengthOf(trace, T - DAY, H), 0.8); // a clock set back never adds ink
});

test('opening strengthens, never past 1, and quick repeats do not count', () => {
	let m = visit(EMPTY_MEMORY, 'a.md', T); near(m.notes['a.md'].s, 0.4);
	assert.equal(visit(m, 'a.md', T + 5000).notes['a.md'], m.notes['a.md']);
	for (let i = 1; i < 60; i++) m = visit(m, 'a.md', T + i * 60_000);
	assert.ok(m.notes['a.md'].s > 0.95 && m.notes['a.md'].s <= 1); assert.equal(m.notes['a.md'].v, 60);
	assert.deepEqual(EMPTY_MEMORY, { notes: {}, links: {} });
});

test('unopened notes are seeded from their modified date', () => {
	near(noteStrength(EMPTY_MEMORY, 'a.md', T, T, H), 0.8); near(noteStrength(EMPTY_MEMORY, 'a.md', T - H * DAY, T, H), 0.4);
	near(noteStrength(visit(EMPTY_MEMORY, 'a.md', T), 'a.md', T + 9 * DAY, T, H), 0.4); // once opened, its own record wins
});

test('walking a link strengthens it in either direction', () => {
	const once = visit(EMPTY_MEMORY, 'b.md', T, 'a.md'), twice = visit(once, 'a.md', T + 60_000, 'b.md');
	assert.equal(linkKey('a.md', 'b.md'), linkKey('b.md', 'a.md')); assert.equal(Object.keys(twice.links).length, 1);
	assert.ok(twice.links[linkKey('a.md', 'b.md')].s > once.links[linkKey('a.md', 'b.md')].s);
});

test('a rename keeps the ink; a delete removes the note and its links only', () => {
	const m = visit(visit(visit(EMPTY_MEMORY, 'a.md', T), 'b.md', T, 'a.md'), 'c.md', T, 'b.md');
	const r = renameNote(m, 'a.md', 'z/new.md');
	assert.deepEqual(r.notes['z/new.md'], m.notes['a.md']); assert.equal(r.notes['a.md'], undefined);
	assert.deepEqual(r.links[linkKey('b.md', 'z/new.md')], m.links[linkKey('a.md', 'b.md')]); assert.equal(Object.keys(r.links).length, 2);
	const d = forgetNote(m, 'a.md'); assert.deepEqual(Object.keys(d.notes).sort(), ['b.md', 'c.md']); assert.deepEqual(Object.keys(d.links), [linkKey('b.md', 'c.md')]);
});

test('bad stored data is dropped and synced data is merged', () => {
	const ok = { s: 0.5, t: T, v: 1 };
	assert.deepEqual(parseMemory({ notes: { a: ok, b: { s: 'x' }, c: null, d: { s: 9, t: 1, v: 1 } }, links: 4 }), { notes: { a: ok }, links: {} });
	assert.deepEqual(parseMemory(null), EMPTY_MEMORY);
	const newer = { s: 0.9, t: T + 1, v: 2 };
	assert.deepEqual(mergeMemory({ notes: { a: ok, b: newer }, links: {} }, { notes: { a: newer, b: ok, c: ok }, links: {} }).notes, { a: newer, b: newer, c: ok });
});

test('the fading list wants well-linked, neglected notes', () => {
	const n = (path: string, degree: number, strength: number) => ({ path, title: path, degree, strength, lastSeen: 0 });
	assert.deepEqual(fadingNotes([n('fresh', 30, 0.9), n('orphan', 0, 0), n('hub', 20, 0.05), n('minor', 4, 0.05)]).map(x => x.path), ['hub', 'minor']);
});

test('layout is deterministic, whatever order the files arrive in', () => {
	const g = makeVault(250, T), a = layoutBrain(g, 'v'), b = layoutBrain(shuffled(g), 'v');
	assert.deepEqual(a, b);
	const path = g.notes[0].path; assert.deepEqual(layoutLocal(g, path, 1.4), layoutLocal(shuffled(g), path, 1.4));
});

test('every cell lands on the brain and one new note leaves most of the others near where they were', () => {
	for (const n of [1, 5, 250, 2000]) {
		const cells = layoutBrain(makeVault(n, T), 'v').cells; assert.equal(cells.length, n);
		const off = cells.filter(c => !contains(CEREBRUM, c.x, c.y) && !contains(CEREBELLUM, c.x, c.y)).length;
		assert.ok(cells.every(c => Number.isFinite(c.x + c.y + c.angle + c.reach))); assert.ok(off <= n * 0.01, `${off} of ${n} cells are off the brain`);
	}
	const g = makeVault(250, T), before = new Map(layoutBrain(g, 'v').cells.map(c => [c.path, c]));
	const after = layoutBrain({ notes: [...g.notes, { path: 'Apiary/New.md', title: 'New', size: 400, mtime: T }], links: g.links }, 'v').cells;
	const moved = after.filter(c => before.has(c.path)).map(c => Math.hypot(c.x - before.get(c.path)!.x, c.y - before.get(c.path)!.y)).sort((x, y) => x - y);
	console.log(`adding one note: median move ${moved[125].toFixed(1)}, 90th percentile ${moved[225].toFixed(1)} of 836 units`);
	assert.ok(moved[125] < 25);
});

test('empty vaults, one big folder and many small ones all get sensible regions', () => {
	assert.equal(layoutBrain({ notes: [], links: [] }, 'v').cells.length, 0);
	const notes = (paths: string[]) => paths.map(path => ({ path, title: path, size: 1, mtime: 0 }));
	assert.deepEqual(assignRegions(notes(['N/a/1.md', 'N/a/2.md', 'N/b/1.md', 'N/b/2.md', 'x.md'])).names, ['Loose notes', 'a', 'b']);
	const many = assignRegions(notes(Array.from({ length: 40 }, (_, i) => `f${i}/n.md`))); assert.equal(many.names.length, 12); assert.ok(many.names.includes(OTHER));
});

test('cleared history stays cleared when another device syncs', () => {
	const old = { notes: { a: { s: 0.5, t: 100, v: 1 } }, links: { [linkKey('a', 'b')]: { s: 0.5, t: 100, v: 1 } } }, cleared = parseMemory(JSON.parse(JSON.stringify(clearMemory(200))));
	assert.deepEqual(mergeMemory(old, cleared), { notes: {}, links: {}, clearedAt: 200 });
	const read = recordVisit(cleared, { path: 'a', mtime: 0, now: 300, halfLifeDays: 30, linkedFrom: 'b' });
	const both = mergeMemory(forgetNote(renameNote(read, 'a', 'c'), 'zzz'), old);
	assert.deepEqual(Object.keys(both.notes), ['c']); assert.equal(both.clearedAt, 200);
});
