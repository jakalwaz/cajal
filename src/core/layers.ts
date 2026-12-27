import { paintCells, paintEngraving, paintFibres, type Ctx, type View } from './painter';
import type { Palette } from './palette';
import type { Camera, Scene } from './types';
import type { Size } from './camera';

/** Drawn this far past each edge of the view, so a pan has something to show. */
const MARGIN = 0.18;

export interface Layer { canvas: HTMLCanvasElement; ctx: Ctx; view: View }

export function makeLayer(doc: Document): Layer {
	const canvas = doc.createElement('canvas'), ctx = canvas.getContext('2d');
	if (!ctx) throw new Error('Canvas 2D is not available.');
	return { canvas, ctx, view: { camera: { k: 1, x: 0, y: 0 }, width: 0, height: 0, dpr: 1 } };
}

export function prepare(layer: Layer, camera: Camera, size: Size, dpr: number): void {
	const mx = Math.round(size.width * MARGIN), my = Math.round(size.height * MARGIN), width = size.width + mx * 2, height = size.height + my * 2;
	const w = Math.round(width * dpr), h = Math.round(height * dpr), { canvas, ctx } = layer;
	if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
	else { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, w, h); }
	layer.view = { camera: { k: camera.k, x: camera.x + mx, y: camera.y + my }, width, height, dpr };
}

/** Place a layer drawn for one camera under another. Expects a context in CSS pixels. */
export function blit(c: Ctx, source: CanvasImageSource, view: View, camera: Camera): void {
	const q = camera.k / view.camera.k;
	c.drawImage(source, camera.x - view.camera.x * q, camera.y - view.camera.y * q, view.width * q, view.height * q);
}

export function covers(view: View, camera: Camera, size: Size): boolean {
	const q = camera.k / view.camera.k, x = camera.x - view.camera.x * q, y = camera.y - view.camera.y * q;
	return x <= 0 && y <= 0 && x + view.width * q >= size.width && y + view.height * q >= size.height;
}

export function* paintInk(layer: Layer, scene: Scene, pal: Palette, filter: number | null): Generator<void> {
	const kept = (i: number) => filter === null || scene.cells[i].region === filter;
	yield* paintFibres(layer.ctx, scene, layer.view, pal, f => kept(f.from) && kept(f.to));
	yield* paintCells(layer.ctx, scene, layer.view, pal, cell => filter === null || cell.region === filter);
}

export function* paintAll(layer: Layer, scene: Scene, pal: Palette, filter: number | null): Generator<void> {
	if (scene.kind === 'brain') yield* paintEngraving(layer.ctx, layer.view, pal);
	yield* paintInk(layer, scene, pal, filter);
}
