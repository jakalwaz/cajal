import type { Palette } from './palette';
import { rng } from './rng';

/** Aged paper (or the emulsion of a glass negative), sized to the view and cached by the caller. */
export function paintPaper(canvas: HTMLCanvasElement, width: number, height: number, pal: Palette): void {
	canvas.width = Math.max(1, Math.round(width)); canvas.height = Math.max(1, Math.round(height));
	const c = canvas.getContext('2d');
	if (!c) return;
	const r = rng(1852), W = canvas.width, H = canvas.height, big = Math.max(W, H);
	c.fillStyle = pal.paper; c.fillRect(0, 0, W, H);
	// Mottling: coarse noise blown up until it goes soft.
	for (const [cells, alpha] of [[5, 0.1], [34, 0.075], [140, 0.075], [420, 0.06]] as const) {
		const tile = canvas.ownerDocument.createElement('canvas'); tile.width = tile.height = cells;
		const t = tile.getContext('2d')!, img = t.createImageData(cells, cells), v = parseInt(pal.stain.slice(1), 16);
		for (let i = 0; i < cells * cells; i++) img.data.set([v >> 16, (v >> 8) & 255, v & 255, r() ** 1.6 * 255], i * 4);
		t.putImageData(img, 0, 0);
		c.globalAlpha = alpha; c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high'; c.drawImage(tile, -big * 0.05, -big * 0.05, big * 1.1, big * 1.1);
	}
	// Paper fibres, or fine scratches in the emulsion.
	c.lineWidth = big / 2600; c.strokeStyle = pal.dark ? pal.ink : pal.wash;
	for (let i = 0; i < 260; i++) {
		const x = r() * W, y = r() * H, a = pal.dark ? 1.35 + r() * 0.2 : r() * 6.3, l = (pal.dark ? 0.02 : 0.006) * big * r();
		c.globalAlpha = (pal.dark ? 0.035 : 0.09) * r(); c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + Math.cos(a) * l, y + Math.sin(a) * l, x + Math.cos(a + 0.5) * l * 1.6, y + Math.sin(a + 0.5) * l * 1.6); c.stroke();
	}
	// Foxing gathers near the edges.
	for (let i = 0; i < 46; i++) {
		const edge = r() ** 2.2 * 0.16, side = Math.floor(r() * 4), along = r(), x = side < 2 ? along * W : (side === 2 ? edge : 1 - edge) * W, y = side < 2 ? (side === 0 ? edge : 1 - edge) * H : along * H, s = big * (0.0008 + r() ** 5 * 0.007);
		const g = c.createRadialGradient(x, y, 0, x, y, s); g.addColorStop(0, pal.stain); g.addColorStop(0.25, pal.stain); g.addColorStop(1, 'transparent');
		c.globalAlpha = (pal.dark ? 0.12 : 0.26) * (0.2 + r()); c.fillStyle = g; c.fillRect(x - s, y - s, s * 2, s * 2);
	}
	// Edges have taken the light.
	const g = c.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.42, W / 2, H / 2, Math.hypot(W, H) * 0.56);
	g.addColorStop(0, 'transparent'); g.addColorStop(1, pal.dark ? '#000000' : pal.stain);
	c.globalAlpha = pal.dark ? 0.42 : 0.32; c.fillStyle = g; c.fillRect(0, 0, W, H); c.globalAlpha = 1;
}
