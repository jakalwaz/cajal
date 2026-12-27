import { isNarrow, keyRows, type Size } from './camera';
import type { Ctx } from './painter';
import type { Palette } from './palette';
import { smoothstep } from './rng';
import type { Camera, Cell, Region, Scene } from './types';

const FACE = '"Cajal Old Standard", "Old Standard TT", "Palatino Linotype", Palatino, Georgia, serif';
export const roman = (px: number): string => `400 ${px}px ${FACE}`;
export const italic = (px: number): string => `italic 400 ${px}px ${FACE}`;

export interface OverlayOptions { camera: Camera; fitK: number; size: Size; focus: Cell | null; near?: Set<Cell> | null; filter: number | null; cartouche?: boolean; alpha: number }
interface Box { x: number; y: number; w: number; h: number }
const hits = (a: Box, b: Box): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

function fitText(c: Ctx, text: string, width: number): string {
	if (c.measureText(text).width <= width) return text;
	let lo = 1, hi = text.length;
	while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (c.measureText(text.slice(0, mid) + '…').width <= width) lo = mid; else hi = mid - 1; }
	return text.slice(0, lo).trimEnd() + '…';
}

/** Lettering sits on a soft gap in the drawing, as on an engraved plate. */
function letter(c: Ctx, pal: Palette, text: string, x: number, y: number, gap = 4): void {
	const a = c.globalAlpha;
	c.lineJoin = 'round'; c.strokeStyle = pal.paper; c.globalAlpha = a * 0.86; c.lineWidth = gap * 1.6; c.strokeText(text, x, y);
	c.globalAlpha = a; c.fillStyle = pal.ink; c.fillText(text, x, y);
}

/** All lettering for the current view. Expects a context in CSS pixels. */
export function paintOverlay(c: Ctx, scene: Scene, pal: Palette, o: OverlayOptions): void {
	const zoom = o.camera.k / o.fitK, home = 1 - smoothstep(1.25, 1.9, zoom), taken: Box[] = [];
	c.textBaseline = 'alphabetic';
	if (scene.kind === 'brain') {
		if (home > 0) { c.globalAlpha = home * o.alpha * (o.focus ? 0.45 : 1); if (isNarrow(o.size)) keyed(c, scene, pal, o); else leaders(c, scene, pal, o); }
		if (home < 1 && !o.focus) { c.globalAlpha = (1 - home) * o.alpha * (1 - 0.55 * smoothstep(5, 12, zoom)); inPlace(c, scene, pal, o, taken); }
	}
	c.globalAlpha = o.alpha;
	titles(c, scene, pal, o, taken);
	c.globalAlpha = o.alpha * (o.cartouche ? 1 : home);
	if (c.globalAlpha > 0) { frame(c, pal, o.size); if (o.cartouche) cartouche(c, scene, pal, o); else caption(c, scene, pal, o.size); }
	c.globalAlpha = 1;
}

const project = (p: [number, number], k: Camera): [number, number] => [p[0] * k.k + k.x, p[1] * k.k + k.y];

/** Italic names in the margins, with hairlines to the part they name. */
function leaders(c: Ctx, scene: Scene, pal: Palette, o: OverlayOptions): void {
	const k = o.camera, left = 74 * k.k + k.x, right = 934 * k.k + k.x, size = o.cartouche ? 19 : Math.min(18, Math.max(14.5, o.size.width / 74)), row = size * 2.25;
	const placed = scene.regions.map((r, i) => ({ r, i, at: project(r.anchor, k) })).filter(({ r }) => r.count);
	for (const side of [-1, 1]) {
		const list = placed.filter(p => (p.r.anchor[0] < 500 ? -1 : 1) === side).sort((a, b) => a.at[1] - b.at[1]);
		const middle = 380 * k.k + k.y, ys = list.map(p => middle + (p.at[1] - middle) * 1.18);
		for (let pass = 0; pass < 30; pass++) for (let i = 1; i < ys.length; i++) { const need = row - (ys[i] - ys[i - 1]); if (need > 0) { ys[i] += need / 2; ys[i - 1] -= need / 2; } }
		list.forEach(({ r, i, at }, n) => {
			const x = side < 0 ? left : right, y = ys[n], dim = o.filter !== null && o.filter !== i, base = c.globalAlpha;
			c.globalAlpha = base * (dim ? 0.35 : 1);
			c.strokeStyle = pal.paper; c.lineWidth = 3; line(c, x, y, at); c.strokeStyle = pal.ink; c.lineWidth = 0.75; line(c, x, y, at);
			c.fillStyle = pal.ink; c.beginPath(); c.arc(at[0], at[1], 2, 0, 7); c.fill();
			c.textAlign = side < 0 ? 'right' : 'left'; c.font = italic(size);
			const room = (side < 0 ? x : o.size.width - x) - 30;
			c.fillText(fitText(c, r.name, room), x + side * 7, y + size * 0.18);
			c.font = roman(size * 0.72); c.globalAlpha *= 0.8;
			c.fillText(r.count.toLocaleString('en'), x + side * 7, y + size * 1.02);
			c.globalAlpha = base;
		});
	}
}
const line = (c: Ctx, x: number, y: number, to: [number, number]): void => { c.beginPath(); c.moveTo(x, y); c.lineTo(to[0], to[1]); c.stroke(); };

/** In a sidebar: letters on the brain and a key beneath it. */
function keyed(c: Ctx, scene: Scene, pal: Palette, o: OverlayOptions): void {
	const k = o.camera, rows = keyRows(scene), top = Math.min(o.size.height - 78 - rows * 20 + 6, 868 * k.k + k.y + 22), column = (o.size.width - 44) / 2;
	scene.regions.forEach((r, i) => {
		const [x, y] = project(r.anchor, k), sign = String.fromCharCode(65 + i), base = c.globalAlpha;
		if (o.filter !== null && o.filter !== i) c.globalAlpha = base * 0.35;
		c.textAlign = 'center'; c.font = roman(15); letter(c, pal, sign, x, y + 5, 3);
		const kx = 24 + Math.floor(i / rows) * column, ky = top + (i % rows) * 20;
		c.textAlign = 'left'; c.font = roman(14); c.fillStyle = pal.ink; c.fillText(sign, kx, ky);
		c.font = italic(14.5); c.fillText(fitText(c, r.name, column - 26), kx + 18, ky);
		c.globalAlpha = base;
	});
}

function inPlace(c: Ctx, scene: Scene, pal: Palette, o: OverlayOptions, taken: Box[]): void {
	c.textAlign = 'center'; c.font = italic(25);
	const place = (r: Region) => {
		if (!r.count) return;
		const [x, y] = project(r.centre, o.camera), w = c.measureText(r.name).width;
		if (x < -w || y < -30 || x > o.size.width + w || y > o.size.height + 30) return;
		letter(c, pal, r.name, x, y, 6); taken.push({ x: x - w / 2 - 6, y: y - 24, w: w + 12, h: 34 });
	};
	scene.regions.forEach((r, i) => { if (o.filter === null || o.filter === i) place(r); });
}

const TITLE_FROM = 52;
/** Titles appear as a cell grows large enough to own one; better-connected notes claim space first. */
function titles(c: Ctx, scene: Scene, pal: Palette, o: OverlayOptions, taken: Box[]): void {
	const { camera: k, size } = o, local = scene.kind === 'local', base = c.globalAlpha;
	const seen = scene.cells.filter((cell, i) => {
		const x = cell.x * k.k + k.x, y = cell.y * k.k + k.y;
		return cell !== o.focus && (!o.near || o.near.has(cell)) && (o.filter === null || cell.region === o.filter) && (local || cell.reach * k.k > TITLE_FROM) && x > -40 && y > -20 && x < size.width + 40 && y < size.height + 40 && !(local && i === 0);
	}).sort((a, b) => b.inbound + b.outbound - a.inbound - a.outbound).slice(0, 90);
	if (o.focus) taken.push(focusBox(o.focus, o));
	c.textAlign = 'center';
	for (const cell of seen) {
		const px = cell.reach * k.k, s = local ? 13 : Math.min(17, 11.5 + px / 40), y = cell.y * k.k + k.y + Math.min(px * 0.5, 60) + s;
		c.font = roman(s);
		const text = fitText(c, cell.title, isNarrow(size) ? 132 : local ? 190 : 210), w = c.measureText(text).width, at = cell.x * k.k + k.x;
		const x = local ? Math.max(w / 2 + 20, Math.min(size.width - w / 2 - 20, at)) : at, box = { x: x - w / 2 - 4, y: y - s, w: w + 8, h: s * 1.4 };
		if (taken.some(t => hits(t, box))) continue;
		taken.push(box); c.globalAlpha = base * (local || o.near ? 1 : smoothstep(TITLE_FROM, TITLE_FROM + 14, px)) * (0.62 + 0.38 * cell.strength); letter(c, pal, text, x, y);
	}
	c.globalAlpha = base;
	if (o.focus) focusTitle(c, o.focus, pal, o);
}

const focusBox = (cell: Cell, o: OverlayOptions): Box => { const { k, x, y } = o.camera; return { x: cell.x * k + x - 110, y: cell.y * k + y + Math.max(16, Math.min(cell.reach * k, 90)), w: 220, h: 44 }; };

function focusTitle(c: Ctx, cell: Cell, pal: Palette, o: OverlayOptions): void {
	const px = cell.reach * o.camera.k, x = cell.x * o.camera.k + o.camera.x, y = cell.y * o.camera.k + o.camera.y;
	c.font = roman(18); c.textAlign = 'center';
	const text = fitText(c, cell.title, o.size.width - 40), w = c.measureText(text).width / 2 + 14;
	const cx = Math.max(w, Math.min(o.size.width - w, x)), below = y + Math.max(16, Math.min(px, 90)) + 20, cy = below > o.size.height - 26 ? y - Math.max(16, Math.min(px, 90)) - 24 : below;
	letter(c, pal, text, cx, cy, 6);
	const total = cell.inbound + cell.outbound;
	c.font = italic(14); letter(c, pal, total ? `${cell.inbound} in, ${cell.outbound} out` : 'no links', cx, cy + 17, 5);
}

/** Plate mark: a heavy and a fine rule. */
function frame(c: Ctx, pal: Palette, s: Size): void {
	c.strokeStyle = pal.ink; const a = c.globalAlpha;
	c.globalAlpha = a * 0.75; c.lineWidth = 1.5; c.strokeRect(9.5, 9.5, s.width - 19, s.height - 19);
	c.globalAlpha = a * 0.6; c.lineWidth = 0.6; c.strokeRect(13.5, 13.5, s.width - 27, s.height - 27);
	c.globalAlpha = a;
}

function caption(c: Ctx, scene: Scene, pal: Palette, s: Size): void {
	const label = scene.kind === 'brain' ? 'Fig. 1.  ' : 'Fig. 2.  ', big = isNarrow(s) ? 16 : 19;
	c.fillStyle = pal.ink; c.textAlign = 'left'; c.font = roman(big);
	const lead = c.measureText(label).width; c.font = italic(big);
	const text = fitText(c, scene.caption, s.width - lead - 56), x = (s.width - lead - c.measureText(text).width) / 2, y = s.height - 48;
	c.font = roman(big); c.fillText(label, x, y); c.font = italic(big); c.fillText(text, x + lead, y);
	c.textAlign = 'center'; c.font = roman(13); c.fillText(scene.detail, s.width / 2, y + 20);
}

function cartouche(c: Ctx, scene: Scene, pal: Palette, o: OverlayOptions): void {
	c.font = roman(38); c.textAlign = 'center';
	const text = fitText(c, scene.caption, 400), w = Math.max(250, c.measureText(text).width + 76), h = 124, x = 46, y = o.size.height - 46 - h, cx = x + w / 2;
	c.fillStyle = pal.paper; const a = c.globalAlpha; c.globalAlpha = a * 0.9; scalloped(c, x, y, w, h, 13); c.fill(); c.globalAlpha = a;
	c.strokeStyle = pal.ink; c.lineWidth = 1.6; c.stroke(); c.lineWidth = 0.6; scalloped(c, x + 5, y + 5, w - 10, h - 10, 13); c.stroke();
	c.fillStyle = pal.ink; c.fillText(text, cx, y + 53);
	c.beginPath(); c.moveTo(cx - 34, y + 68); c.quadraticCurveTo(cx, y + 65, cx + 34, y + 68); c.quadraticCurveTo(cx, y + 71, cx - 34, y + 68); c.fill();
	c.font = italic(17); c.fillText(scene.detail, cx, y + 90);
	c.font = roman(13); c.fillText(`Drawn ${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}`, cx, y + 109);
}

function scalloped(c: Ctx, x: number, y: number, w: number, h: number, r: number): void {
	const q = Math.PI / 2; c.beginPath();
	c.arc(x, y, r, q, 0, true); c.arc(x + w, y, r, 2 * q, q, true); c.arc(x + w, y + h, r, 3 * q, 2 * q, true); c.arc(x, y + h, r, 0, 3 * q, true);
	c.closePath();
}
