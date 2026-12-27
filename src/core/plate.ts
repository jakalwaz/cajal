import { fitCamera } from './camera';
import { paintOverlay } from './overlay';
import { paintCells, paintEngraving, paintFibres } from './painter';
import { paintPaper } from './paper';
import type { Palette } from './palette';
import type { Scene } from './types';

const SIZE = { width: 1500, height: 1060 }, SCALE = 3;

const drain = (steps: Generator<void>): void => { while (!steps.next().done) { /* the export draws in one go */ } };

/** Draws the whole plate afresh at 4500 x 3180, with a title cartouche. */
export async function renderPlate(doc: Document, scene: Scene, pal: Palette, filter: number | null): Promise<Blob> {
	const canvas = doc.createElement('canvas'); paintPaper(canvas, SIZE.width * SCALE, SIZE.height * SCALE, pal);
	const c = canvas.getContext('2d');
	if (!c) throw new Error('This device could not allocate the export canvas.');
	const camera = fitCamera(scene, SIZE), view = { camera, ...SIZE, dpr: SCALE };
	const inRegion = (i: number) => filter === null || scene.cells[i].region === filter;
	if (scene.kind === 'brain') drain(paintEngraving(c, view, pal));
	drain(paintFibres(c, scene, view, pal, f => inRegion(f.from) && inRegion(f.to)));
	drain(paintCells(c, scene, view, pal, cell => filter === null || cell.region === filter));
	c.setTransform(SCALE, 0, 0, SCALE, 0, 0);
	paintOverlay(c, scene, pal, { camera, fitK: camera.k, size: SIZE, focus: null, filter, cartouche: true, alpha: 1 });
	return new Promise((resolve, reject) => canvas.toBlob(blob => { canvas.width = 0; if (blob) resolve(blob); else reject(new Error('The plate could not be encoded as PNG.')); }, 'image/png'));
}
