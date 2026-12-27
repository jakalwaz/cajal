import { localAspect } from './camera';
import { layoutBrain } from './layout';
import { layoutLocal } from './local';
import { DAY, fadingNotes, linkKey, noteStrength, strengthOf, type FadingInput, type Memory } from './memory';
import { NEGATIVE, PAPER } from './palette';
import { renderPlate } from './plate';
import { Stage } from './stage';
import { clamp } from './rng';
import type { Scene, VaultGraph } from './types';

export interface PanelState { graph: VaultGraph; memory: Memory; vaultName: string; active: string | null; dark: boolean; still: boolean; halfLifeDays: number; showNotice: boolean }
export interface PanelActions { open(path: string, newTab: boolean): void; save(plate: Blob, name: string): void; dismissNotice(): void; fail(message: string): void }

const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;
const SEARCH_LIMIT = 7;

/** The whole view minus Obsidian: toolbar, plate, fading list. The demo page uses it as is. */
export class Panel {
	readonly stage: Stage;
	private brain: Scene | null = null;
	private local = false; private showFading = true; private grown = false;
	private readonly off = new AbortController();
	private readonly search: HTMLInputElement; private readonly results: HTMLElement; private readonly regions: HTMLSelectElement;
	private readonly localButton: HTMLButtonElement; private readonly fadingButton: HTMLButtonElement;
	private readonly plate: HTMLElement; private readonly margin: HTMLElement; private readonly live: HTMLElement;
	private hits: string[] = []; private hit = 0;

	constructor(private readonly root: HTMLElement, private state: PanelState, private readonly act: PanelActions) {
		root.classList.add('cajal'); root.classList.toggle('is-dark', state.dark);
		const bar = this.el('div', 'cajal-bar', root), find = this.el('div', 'cajal-find', bar);
		this.search = this.el('input', 'cajal-search', find); this.search.type = 'search'; this.search.placeholder = 'Find a note'; this.attrs(this.search, { 'aria-label': 'Find a note', role: 'combobox', 'aria-expanded': 'false', 'aria-autocomplete': 'list' });
		this.results = this.el('div', 'cajal-results', find); this.attrs(this.results, { role: 'listbox', 'aria-label': 'Matching notes' }); this.results.hidden = true;
		this.regions = this.el('select', 'cajal-regions dropdown', bar); this.attrs(this.regions, { 'aria-label': 'Show one region' });
		const button = (text: string, run: () => void, toggle = false) => { const b = this.el('button', 'cajal-button', bar, text); b.type = 'button'; if (toggle) b.setAttribute('aria-pressed', 'false'); b.addEventListener('click', run, { signal: this.off.signal }); return b; };
		button('Whole brain', () => { if (this.local) this.setLocal(false); else { this.regions.value = ''; if (this.stage.current) this.stage.setFilter(null); this.stage.home(); } });
		this.localButton = button('Active note', () => this.setLocal(!this.local), true);
		this.fadingButton = button('Fading', () => { this.showFading = !this.showFading; this.drawMargin(); }, true);
		button('Export', () => void this.exportPlate());
		this.plate = this.el('div', 'cajal-plate', root); this.margin = this.el('aside', 'cajal-margin', root); this.margin.setAttribute('aria-label', 'Fading notes');
		this.live = this.el('div', 'cajal-live', root); this.live.setAttribute('aria-live', 'polite');
		this.stage = new Stage(this.plate, state.dark ? NEGATIVE : PAPER, state.still, {
			open: (path, tab) => act.open(path, tab),
			away: zoomed => { this.margin.classList.toggle('is-afloat', zoomed); },
			focus: cell => { this.live.textContent = cell ? `${cell.title}, ${cell.inbound} links in, ${cell.outbound} out` : ''; },
		});
		this.attrs(this.stage.canvas, { role: 'application', 'aria-label': 'Brain plate. Arrow keys move between notes, Enter opens one, plus and minus zoom, 0 shows the whole brain.' });
		this.bind(); this.watch();
	}

	/** New graph, new positions. */
	setGraph(graph: VaultGraph): void {
		this.state = { ...this.state, graph };
		this.brain = layoutBrain(graph, this.state.vaultName);
		const chosen = this.regions.selectedOptions[0]?.textContent;
		this.regions.replaceChildren(); this.option('', 'All regions'); this.brain.regions.forEach((r, i) => this.option(String(i), r.name));
		const again = this.brain.regions.findIndex(r => r.name === chosen);
		if (chosen && this.regions.value === '' && again >= 0) this.regions.value = String(again);
		this.root.classList.toggle('is-empty', graph.notes.length === 0);
		this.show();
	}

	setMemory(memory: Memory): void { this.state = { ...this.state, memory }; this.ink(); this.stage.refreshInk(); this.drawMargin(); }
	setActive(active: string | null): void { if (active === this.state.active) return; this.state = { ...this.state, active }; if (this.local) this.show(); }
	setLook(look: Partial<Pick<PanelState, 'dark' | 'still' | 'halfLifeDays' | 'showNotice'>>): void {
		const before = this.state; this.state = { ...before, ...look };
		this.root.classList.toggle('is-dark', this.state.dark);
		if (this.state.dark !== before.dark) this.stage.setPalette(this.state.dark ? NEGATIVE : PAPER);
		if (this.state.still !== before.still) this.stage.setStill(this.state.still);
		if (this.state.halfLifeDays !== before.halfLifeDays) { this.ink(); this.stage.refreshInk(); }
		this.drawMargin();
	}

	resize(): void {
		this.root.classList.toggle('is-narrow', this.root.clientWidth < 620);
		const shape = localAspect({ width: this.plate.clientWidth, height: this.plate.clientHeight });
		this.stage.resize();
		if (!this.grown && this.brain && this.plate.clientWidth > 20) { this.grown = true; this.show(true); }
		else if (!this.local) this.drawMargin();
		else if (Math.abs(shape - this.aspect) > 0.12) this.show();
	}
	setLocal(local: boolean): void {
		if (local && !this.state.active) { this.act.fail('Open a note first, then show it here.'); return; }
		this.local = local; this.localButton.setAttribute('aria-pressed', String(local)); this.root.classList.toggle('is-local', local); this.regions.disabled = this.fadingButton.disabled = local; this.show();
	}
	focusSearch(): void { this.search.focus(); this.search.select(); }
	/** Moved to a pop-out window or back. */
	rehome(): void { this.watch(); this.stage.rehome(); this.resize(); }

	private unwatch: () => void = () => undefined;
	/** Draw only while there is something to see. Observers belong to a window, so they are remade when it changes. */
	private watch(): void {
		this.unwatch();
		const doc = this.root.ownerDocument, win = doc.defaultView;
		if (!win) return;
		const sizes = new win.ResizeObserver(() => this.resize()), seen = () => this.stage.setPaused(doc.hidden);
		sizes.observe(this.root); sizes.observe(this.plate); doc.addEventListener('visibilitychange', seen); seen();
		this.unwatch = () => { sizes.disconnect(); doc.removeEventListener('visibilitychange', seen); };
	}

	destroy(): void { this.unwatch(); this.off.abort(); this.stage.destroy(); this.root.replaceChildren(); this.root.classList.remove('cajal', 'is-narrow', 'is-empty', 'is-local'); }

	private aspect = 1;
	private show(grow = false): void {
		if (!this.brain) return;
		this.aspect = localAspect({ width: this.plate.clientWidth || 600, height: this.plate.clientHeight || 600 });
		const scene = this.local && this.state.active ? layoutLocal(this.state.graph, this.state.active, this.aspect) : null;
		this.scenes = scene ? [this.brain, scene] : [this.brain];
		this.ink(); this.stage.setScene(scene ?? this.brain, grow);
		const region = this.regions.value === '' ? null : Number(this.regions.value);
		if (!scene) this.stage.setFilter(region);
		this.drawMargin();
	}

	private scenes: Scene[] = [];
	/** Turn what is remembered into ink strength on every cell and fibre. */
	private ink(): void {
		const { memory, halfLifeDays, graph } = this.state, now = Date.now(), modified = new Map(graph.notes.map(n => [n.path, n.mtime]));
		for (const scene of this.scenes) {
			for (const c of scene.cells) c.strength = noteStrength(memory, c.path, modified.get(c.path) ?? 0, now, halfLifeDays);
			for (const f of scene.fibres) f.strength = strengthOf(memory.links[linkKey(scene.cells[f.from].path, scene.cells[f.to].path)], now, halfLifeDays);
		}
	}

	private fading(): FadingInput[] {
		const modified = new Map(this.state.graph.notes.map(n => [n.path, n.mtime]));
		return fadingNotes((this.brain?.cells ?? []).map(c => ({ path: c.path, title: c.title, degree: c.inbound + c.outbound, strength: c.strength, lastSeen: this.state.memory.notes[c.path]?.t ?? modified.get(c.path) ?? 0 })));
	}

	private drawMargin(): void {
		this.margin.replaceChildren(); this.fadingButton.setAttribute('aria-pressed', String(this.showFading));
		this.margin.hidden = !this.showFading || !this.brain || this.brain.cells.length === 0;
		if (this.margin.hidden) return;
		this.el('div', 'cajal-margin-title', this.margin, 'Fading');
		// Short views and the first-run note both leave less room above the caption.
		const room = clamp(Math.floor((this.plate.clientHeight * 0.3 - 20) / 35), 2, 5), list = this.fading().slice(0, this.state.showNotice ? Math.max(2, room - 2) : room);
		if (!list.length) this.el('p', 'cajal-margin-note', this.margin, 'Nothing well linked has been left alone for long.');
		for (const n of list) {
			const b = this.el('button', 'cajal-fading', this.margin); b.type = 'button';
			this.el('span', 'cajal-fading-name', b, n.title);
			const days = Math.max(0, Math.round((Date.now() - n.lastSeen) / DAY));
			this.el('span', 'cajal-fading-why', b, `${plural(n.degree, 'link')}, ${this.state.memory.notes[n.path] ? 'opened' : 'edited'} ${plural(days, 'day')} ago`);
			b.addEventListener('click', e => { if (e.ctrlKey || e.metaKey) this.act.open(n.path, true); else this.reveal(n.path); });
			b.addEventListener('dblclick', () => this.act.open(n.path, false));
		}
		if (!this.state.showNotice) return;
		const p = this.el('p', 'cajal-margin-note', this.margin, 'Cajal cannot know what you read before today, so this first plate is inked from file modified dates. From here on it follows the notes you open. ');
		const ok = this.el('button', 'cajal-ok', p, 'Understood'); ok.type = 'button'; ok.addEventListener('click', () => { this.act.dismissNotice(); this.setLook({ showNotice: false }); });
	}

	reveal(path: string): void {
		if (this.local) this.setLocal(false);
		if (this.regions.value !== '') { this.regions.value = ''; this.stage.setFilter(null); }
		this.stage.goTo(path); this.stage.canvas.focus({ preventScroll: true });
	}

	private bind(): void {
		const on = { signal: this.off.signal };
		this.regions.addEventListener('change', () => { this.stage.setFilter(this.regions.value === '' ? null : Number(this.regions.value)); this.stage.home(); }, on);
		this.search.addEventListener('input', () => { this.hit = 0; this.find(); }, on);
		this.search.addEventListener('blur', () => { this.results.hidden = true; }, on);
		this.search.addEventListener('keydown', e => {
			if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); this.hit = (this.hit + (e.key === 'ArrowDown' ? 1 : -1) + this.hits.length) % Math.max(1, this.hits.length); this.find(); }
			else if (e.key === 'Enter') this.take(this.hits[this.hit]);
			else if (e.key === 'Escape') { this.search.value = ''; this.find(); this.stage.canvas.focus(); }
		}, on);
		this.root.addEventListener('keydown', e => { if (e.key === '/' && e.target !== this.search) { e.preventDefault(); this.focusSearch(); } }, on);
	}

	private find(): void {
		const q = this.search.value.trim().toLowerCase(), rank = (t: string) => (t.startsWith(q) ? 0 : t.includes(` ${q}`) ? 1 : 2);
		const found = q ? this.state.graph.notes.filter(n => n.title.toLowerCase().includes(q)).sort((a, b) => rank(a.title.toLowerCase()) - rank(b.title.toLowerCase()) || a.title.length - b.title.length).slice(0, SEARCH_LIMIT) : [];
		this.hits = found.map(n => n.path); this.results.replaceChildren(); this.results.hidden = !q; this.search.setAttribute('aria-expanded', String(!!q));
		if (q && !found.length) this.el('div', 'cajal-result is-none', this.results, 'No note has that in its title.');
		found.forEach((n, i) => {
			const row = this.el('div', 'cajal-result', this.results, n.title); this.attrs(row, { role: 'option', 'aria-selected': String(i === this.hit) });
			row.addEventListener('pointerdown', e => { e.preventDefault(); this.take(n.path); });
		});
	}
	private take(path: string | undefined): void { if (!path) return; this.search.value = ''; this.results.hidden = true; this.reveal(path); }

	private async exportPlate(): Promise<void> {
		const scene = this.stage.current;
		if (!scene) return;
		try {
			const blob = await renderPlate(this.root.ownerDocument, scene, this.state.dark ? NEGATIVE : PAPER, !this.local && this.regions.value !== '' ? Number(this.regions.value) : null);
			this.act.save(blob, `${scene.caption.replace(/[\\/:*?"<>|]/g, ' ').trim() || 'Vault'} plate.png`);
		} catch (error) { console.error('Cajal: export failed', error); this.act.fail('The plate could not be exported. Try again with fewer apps open.'); }
	}

	private option(value: string, text: string): void { const o = this.el('option', '', this.regions, text); o.value = value; }
	private attrs(el: HTMLElement, values: Record<string, string>): void { for (const [k, v] of Object.entries(values)) el.setAttribute(k, v); }
	private el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent: HTMLElement, text?: string): HTMLElementTagNameMap[K] {
		const e = this.root.ownerDocument.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; parent.appendChild(e); return e;
	}
}
