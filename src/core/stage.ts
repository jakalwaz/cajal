import { blend, centreOn, fitCamera, isNarrow, zoomAt, type Size } from './camera';
import { bindInput } from './input';
import { blit, covers, makeLayer, paintAll, paintInk, prepare, type Layer } from './layers';
import { italic, paintOverlay, roman } from './overlay';
import { paintCell, paintEngraving, toWorld, traceFibre } from './painter';
import type { Palette } from './palette';
import { paintPaper } from './paper';
import { clamp, smoothstep } from './rng';
import { paintSignals } from './signals';
import type { Camera, Cell, Scene } from './types';

export interface StageEvents { open(path: string, newTab: boolean): void; focus(cell: Cell | null): void; away(zoomedIn: boolean): void }
interface Flight { from: Camera; to: Camera; start: number; ms: number }
interface Growth { start: number; engraving: Generator<void>; done: number; ink: Generator<void> | null; inkStart: number }

const SLICE_MS = 9, SETTLE_MS = 90, INK_MS = 2300, MOST_LIT = 160;

/**
 * Owns the canvas. The drawing is inked once into an offscreen layer and only
 * moved while you pan; it is re-inked, a few milliseconds per frame, once the view settles.
 * Nothing runs when nothing changes.
 */
export class Stage {
	readonly canvas: HTMLCanvasElement;
	private readonly paper: HTMLCanvasElement;
	private front: Layer; private back: Layer; private mask: Layer | null = null;
	private scene: Scene | null = null;
	private size: Size = { width: 0, height: 0 };
	private dpr = 1;
	private camera: Camera = { k: 1, x: 0, y: 0 };
	private fit: Camera = this.camera;
	private atHome = true;
	private flight: Flight | null = null;
	private growth: Growth | null = null;
	private job: Generator<void> | null = null;
	private inked = false; private stale = false; private movedAt = 0;
	private focus: Cell | null = null; private lit = 0; private litAt = 0; private litCell: Cell | null = null;
	private filter: number | null = null; private away = false;
	private frameId = 0; private frameWin: Window | null = null; private lastFrame = 0;
	private paused = false; private dead = false;
	private readonly unbind: () => void;

	constructor(private readonly host: HTMLElement, private pal: Palette, private still: boolean, private readonly events: StageEvents) {
		const doc = host.ownerDocument;
		this.canvas = doc.createElement('canvas'); this.canvas.className = 'cajal-canvas'; this.canvas.tabIndex = 0;
		host.appendChild(this.canvas);
		this.paper = doc.createElement('canvas'); this.front = makeLayer(doc); this.back = makeLayer(doc);
		this.unbind = bindInput(this.canvas, this);
		this.rehome();
	}

	get now(): number { return performance.now(); }
	get current(): Scene | null { return this.scene; }
	get focused(): Cell | null { return this.focus; }
	get busy(): boolean { return !!(this.growth || this.job || this.flight || this.stale); }

	setScene(scene: Scene, grow: boolean): void {
		const kind = this.scene?.kind, keep = this.scene && kind === scene.kind && scene.kind === 'brain' && !this.atHome, path = this.focus?.path;
		this.scene = scene; this.flight = null; this.fit = fitCamera(scene, this.size);
		if (!keep) { this.camera = this.fit; this.atHome = true; }
		this.focus = scene.cells.find(c => c.path === path) ?? null; this.litCell = this.focus;
		if (this.filter !== null && this.filter >= scene.regions.length) this.filter = null;
		this.growth = null; this.inked = false;
		if (grow && !this.still && this.size.width) this.beginGrowth(); else this.repaint(true);
	}

	/** Strengths changed but nothing moved. */
	refreshInk(): void { this.repaint(false); }
	setPalette(pal: Palette): void { this.pal = pal; this.finishGrowth(); this.paintBacking(); this.repaint(true); }
	setStill(still: boolean): void { this.still = still; if (still) this.finishGrowth(); this.request(); }
	setFilter(region: number | null): void { if (region === this.filter) return; this.filter = region; this.setFocus(null); this.finishGrowth(); this.repaint(true); }

	resize(): void {
		const box = this.host.getBoundingClientRect(), width = Math.floor(box.width), height = Math.floor(box.height), dpr = this.host.ownerDocument.defaultView?.devicePixelRatio || 1;
		if (width < 20 || height < 20) { this.size = { width: 0, height: 0 }; return; }
		if (width === this.size.width && height === this.size.height && dpr === this.dpr) return;
		this.size = { width, height }; this.dpr = dpr;
		this.canvas.width = Math.round(width * dpr); this.canvas.height = Math.round(height * dpr);
		this.paintBacking();
		if (!this.scene) return;
		this.fit = fitCamera(this.scene, this.size);
		if (this.atHome) { this.camera = this.fit; this.flight = null; }
		this.finishGrowth(); this.repaint(true);
	}

	/** The view moved to another window: its frame clock and pixel density changed with it. */
	rehome(): void {
		this.frameWin?.cancelAnimationFrame(this.frameId); this.frameId = 0;
		const { fonts } = this.canvas.ownerDocument;
		void Promise.all([fonts.load(roman(16)), fonts.load(italic(16))]).then(() => this.request(), () => undefined);
		this.resize(); this.request();
	}
	setPaused(paused: boolean): void { this.paused = paused; if (!paused) this.request(); }

	home(): void { this.atHome = true; this.fly(this.fit); }
	goTo(path: string, zoom = true): boolean {
		const cell = this.scene?.cells.find(c => c.path === path);
		if (!cell) return false;
		if (this.filter !== null && this.filter !== cell.region) this.filter = null;
		this.setFocus(cell);
		if (this.scene?.kind === 'local') return true;
		const k = zoom ? clamp(105 / cell.reach, this.fit.k, 40) : this.camera.k;
		this.atHome = false; this.fly(centreOn(cell.x, cell.y, k, this.size));
		return true;
	}

	setFocus(cell: Cell | null): void {
		if (cell === this.focus) return;
		if (!this.litCell || !cell) this.litAt = this.now;
		this.focus = cell; if (cell) this.litCell = cell;
		this.canvas.classList.toggle('is-pointing', !!cell);
		this.events.focus(cell); this.request();
	}

	open(newTab: boolean): void { if (this.focus) this.events.open(this.focus.path, newTab); }

	pan(dx: number, dy: number): void { this.moveTo({ ...this.camera, x: this.camera.x + dx, y: this.camera.y + dy }); }
	zoom(factor: number, x = this.size.width / 2, y = this.size.height / 2): void { this.moveTo(zoomAt(this.camera, x, y, factor, this.fit.k * 0.7)); }

	pick(x: number, y: number): Cell | null {
		if (!this.scene || this.growth) return null;
		let best: Cell | null = null, score = 1;
		for (const cell of this.scene.cells) {
			if (this.filter !== null && cell.region !== this.filter) continue;
			const d = Math.hypot(cell.x * this.camera.k + this.camera.x - x, cell.y * this.camera.k + this.camera.y - y) / Math.max(11, cell.reach * this.camera.k * 0.62);
			if (d < score) { score = d; best = cell; }
		}
		return best;
	}

	/** Arrow keys walk to the nearest cell in that direction. */
	step(dx: number, dy: number): void {
		if (!this.scene) return;
		const from = this.focus ?? { x: (this.size.width / 2 - this.camera.x) / this.camera.k, y: (this.size.height / 2 - this.camera.y) / this.camera.k };
		let best: Cell | null = null, score = Infinity;
		for (const cell of this.scene.cells) {
			if (cell === this.focus || (this.filter !== null && cell.region !== this.filter)) continue;
			const x = cell.x - from.x, y = cell.y - from.y, ahead = x * dx + y * dy, aside = Math.abs(x * dy - y * dx);
			if (ahead <= 0 || aside > ahead * 1.6) continue;
			if (ahead + aside * 2 < score) { score = ahead + aside * 2; best = cell; }
		}
		if (!best) return;
		this.setFocus(best);
		const sx = best.x * this.camera.k + this.camera.x, sy = best.y * this.camera.k + this.camera.y, m = 70;
		if (sx < m || sy < m || sx > this.size.width - m || sy > this.size.height - m) { this.atHome = false; this.fly(centreOn(best.x, best.y, this.camera.k, this.size)); }
	}

	destroy(): void {
		this.dead = true; this.unbind(); this.frameWin?.cancelAnimationFrame(this.frameId);
		for (const c of [this.canvas, this.paper, this.front.canvas, this.back.canvas, this.mask?.canvas]) if (c) c.width = c.height = 0;
		this.canvas.remove();
	}

	private paintBacking(): void { if (this.size.width) paintPaper(this.paper, this.canvas.width, this.canvas.height, this.pal); }

	private moveTo(camera: Camera): void { this.flight = null; this.atHome = false; this.finishGrowth(); this.camera = camera; this.touch(); }
	private touch(): void { this.movedAt = this.now; this.stale = true; this.job = null; this.request(); }

	private fly(to: Camera): void {
		this.finishGrowth();
		if (this.still) { this.camera = to; this.repaint(true); return; }
		const distance = Math.abs(Math.log(to.k / this.camera.k)) + Math.hypot(to.x - this.camera.x, to.y - this.camera.y) / 2400;
		this.flight = { from: this.camera, to, start: this.now, ms: clamp(350 + distance * 380, 350, 1300) }; this.request();
	}

	/** Re-ink the back layer; `now` skips the wait for the view to settle. */
	private repaint(now: boolean): void {
		if (!this.scene || !this.size.width) return;
		if (this.growth) return;
		this.stale = !now;
		if (now) { prepare(this.back, this.camera, this.size, this.dpr); this.job = paintAll(this.back, this.scene, this.pal, this.filter); }
		this.request();
	}

	private beginGrowth(): void {
		if (!this.scene) return;
		prepare(this.front, this.camera, this.size, this.dpr); prepare(this.back, this.camera, this.size, this.dpr);
		this.mask ??= makeLayer(this.host.ownerDocument); prepare(this.mask, this.camera, this.size, Math.min(1, this.dpr));
		this.job = null; this.inked = true;
		const engraving = this.scene.kind === 'brain' ? paintEngraving(this.front.ctx, this.front.view, this.pal) : (function* () { /* nothing to engrave */ })();
		this.growth = { start: this.now, engraving, done: 0, ink: paintInk(this.back, this.scene, this.pal, this.filter), inkStart: 0 };
		this.request();
	}

	private finishGrowth(): void {
		if (!this.growth) return;
		this.growth = null; this.releaseMask(); this.repaint(true);
	}

	private releaseMask(): void { if (this.mask) { this.mask.canvas.width = this.mask.canvas.height = 0; this.mask = null; } }

	private request(): void {
		if (this.frameId || this.dead || this.paused || !this.size.width) return;
		const win = this.canvas.ownerDocument.defaultView;
		if (!win) return;
		this.frameWin = win; this.frameId = win.requestAnimationFrame(() => { this.frameId = 0; this.frame(); });
	}

	private frame(): void {
		if (!this.scene || this.dead || this.paused) return;
		const now = this.now, c = this.canvas.getContext('2d');
		if (!c) return;
		if (this.flight) {
			const t = clamp((now - this.flight.start) / this.flight.ms, 0, 1), e = t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
			this.camera = t >= 1 ? this.flight.to : blend(this.flight.from, this.flight.to, e, this.size);
			if (t >= 1) { this.flight = null; this.repaint(true); }
		}
		if (this.stale && !this.flight && (now - this.movedAt > SETTLE_MS || !covers(this.front.view, this.camera, this.size))) this.repaint(true);
		if (this.growth) this.stepGrowth(now); else this.stepJob(now);
		const target = this.focus ? 1 : 0, dt = this.lastFrame ? Math.min(50, now - this.lastFrame) : 16;
		this.lit = this.still ? target : clamp(this.lit + (target ? dt : -dt) / 170, 0, 1);
		if (!this.focus && this.lit === 0) this.litCell = null;
		this.compose(c, now);
		const away = this.scene.kind === 'brain' && this.camera.k > this.fit.k * 1.25;
		if (away !== this.away) { this.away = away; this.events.away(away); }
		const moving = this.busy || this.lit !== target || (!!this.focus && !this.still);
		this.lastFrame = moving ? now : 0;
		if (moving) this.request();
	}

	private stepJob(now: number): void {
		if (!this.job) return;
		while (this.now - now < SLICE_MS) if (this.job.next().done) { [this.front, this.back] = [this.back, this.front]; this.job = null; this.inked = true; break; }
	}

	private stepGrowth(now: number): void {
		const g = this.growth!, target = (now - g.start) / 1500 * 560;
		while (g.done < target && !g.engraving.next().done) g.done++;
		if (g.done < target) g.done = Infinity;
		if (g.ink) { while (this.now - now < SLICE_MS) if (g.ink.next().done) { g.ink = null; g.inkStart = Math.max(now, g.start + 650); break; } return; }
		if (now - g.inkStart > INK_MS + 250 && g.done === Infinity) {
			const c = this.front.ctx; c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.drawImage(this.back.canvas, 0, 0);
			this.growth = null; this.releaseMask();
		}
	}

	/** Ink spreads outward from every soma, starting at the brainstem. */
	private reveal(c: CanvasRenderingContext2D, now: number): void {
		const g = this.growth!, m = this.mask;
		if (!m || g.ink || now < g.inkStart || !this.scene) return;
		const t = (now - g.inkStart) / INK_MS, mc = m.ctx, spread = Math.max(70, 2.2 * Math.sqrt(520000 / Math.max(1, this.scene.cells.length)));
		mc.setTransform(1, 0, 0, 1, 0, 0); mc.globalCompositeOperation = 'source-over'; mc.clearRect(0, 0, m.canvas.width, m.canvas.height);
		toWorld(mc, m.view); mc.fillStyle = '#000'; mc.beginPath();
		for (const cell of this.scene.cells) {
			const delay = Math.min(0.55, Math.hypot(cell.x - 560, cell.y - 600) / 1150), k = smoothstep(0, 1, (t - delay) / 0.45), r = k * spread;
			if (r > 0) { mc.moveTo(cell.x + r, cell.y); mc.arc(cell.x, cell.y, r, 0, 7); }
		}
		if (t > 1) mc.rect(-9e3, -9e3, 2e4, 2e4);
		mc.fill(); mc.setTransform(1, 0, 0, 1, 0, 0); mc.globalCompositeOperation = 'source-in'; mc.drawImage(this.back.canvas, 0, 0, m.canvas.width, m.canvas.height);
		blit(c, m.canvas, m.view, this.camera);
	}

	private compose(c: CanvasRenderingContext2D, now: number): void {
		c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.drawImage(this.paper, 0, 0);
		c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
		if (this.inked) blit(c, this.front.canvas, this.front.view, this.camera);
		if (this.growth) this.reveal(c, now);
		if (this.litCell && this.lit > 0) this.light(c, this.litCell, now);
		c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
		const alpha = this.growth ? smoothstep(0, 900, now - this.growth.start - 500) : 1;
		paintOverlay(c, this.scene!, this.pal, { camera: this.camera, fitK: this.fit.k, size: this.size, focus: this.focus, near: this.near(), filter: this.filter, alpha });
	}

	/** Lay tracing paper over the plate and re-ink just this cell and what it touches. */
	private light(c: CanvasRenderingContext2D, cell: Cell, now: number): void {
		const scene = this.scene!, view = { camera: this.camera, ...this.size, dpr: this.dpr }, k = this.camera.k, ease = smoothstep(0, 1, this.lit);
		c.fillStyle = this.pal.paper; c.globalAlpha = 0.66 * ease; c.fillRect(0, 0, this.size.width, this.size.height);
		const kept = (i: number) => this.filter === null || scene.cells[i].region === this.filter;
		const fibres = (scene.wiring[scene.cells.indexOf(cell)] ?? []).slice(0, MOST_LIT).map(i => scene.fibres[i]).filter(f => kept(f.from) && kept(f.to));
		toWorld(c, view); c.lineCap = 'round'; c.lineJoin = 'round'; c.strokeStyle = this.pal.ink;
		for (const f of fibres) { c.globalAlpha = 0.85 * ease; c.lineWidth = (0.9 + 1.7 * f.strength) / k; c.beginPath(); traceFibre(c, f.line); c.stroke(); }
		for (const other of new Set(fibres.map(f => scene.cells[scene.cells[f.from] === cell ? f.to : f.from]))) this.cellAt(c, other, ease);
		this.cellAt(c, cell, ease, true);
		if (this.focus) { toWorld(c, view); paintSignals(c, fibres, k, now - this.litAt, this.pal, this.still); }
	}

	/** The focused cell's neighbours: the only other notes worth naming while it is lit. */
	private near(): Set<Cell> | null {
		const { focus, scene } = this;
		return focus && scene ? new Set((scene.wiring[scene.cells.indexOf(focus)] ?? []).flatMap(i => [scene.cells[scene.fibres[i].from], scene.cells[scene.fibres[i].to]])) : null;
	}

	private cellAt(c: CanvasRenderingContext2D, cell: Cell, ease: number, full = false): void {
		if (ease < 0.15) return;
		paintCell(c, cell, { camera: this.camera, ...this.size, dpr: this.dpr }, this.pal, full ? 1 : Math.max(0.3, cell.strength));
	}

	get narrow(): boolean { return isNarrow(this.size); }
}
