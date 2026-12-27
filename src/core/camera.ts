import { clamp } from './rng';
import { PLATE, type Camera, type Scene } from './types';

export interface Size { width: number; height: number }
/** Under this width there is no room for labels beside the brain, so they move to a key below it. */
export const NARROW = 620;
const BRAIN_BOX = { x: 86, y: 46, w: 836, h: 808 };

export const isNarrow = (s: Size): boolean => s.width < NARROW;
export const keyRows = (scene: Scene): number => Math.ceil(scene.regions.length / 2);

/** The camera that shows the whole plate, leaving room for its lettering. */
export function fitCamera(scene: Scene, s: Size): Camera {
	const narrow = isNarrow(s), side = scene.kind === 'local' ? 14 : narrow ? 20 : clamp(s.width * 0.18, 110, 240);
	const top = narrow ? 22 : 30, bottom = (narrow ? 74 : 84) + (narrow && scene.kind === 'brain' ? keyRows(scene) * 20 + 26 : 0);
	const room = { w: Math.max(60, s.width - side * 2), h: Math.max(60, s.height - top - bottom) };
	const box = scene.kind === 'brain' ? BRAIN_BOX : localBox(room.w / room.h);
	const k = Math.min(room.w / box.w, room.h / box.h);
	const spare = room.h - box.h * k;
	return { k, x: s.width / 2 - (box.x + box.w / 2) * k, y: top + spare * (narrow ? 0.4 : 0.5) - box.y * k };
}

export const localAspect = (s: Size): number => clamp((s.width - 28) / Math.max(60, s.height - (isNarrow(s) ? 96 : 114)), 0.4, 2.4);

function localBox(aspect: number) {
	const h = Math.min(PLATE.height, PLATE.width / aspect), w = Math.min(PLATE.width, h * aspect);
	return { x: (PLATE.width - w) / 2, y: (PLATE.height - h) / 2, w, h };
}

export const zoomAt = (c: Camera, sx: number, sy: number, factor: number, min: number): Camera => {
	const k = clamp(c.k * factor, min, 60), q = k / c.k;
	return { k, x: sx - (sx - c.x) * q, y: sy - (sy - c.y) * q };
};

export const centreOn = (x: number, y: number, k: number, s: Size): Camera => ({ k, x: s.width / 2 - x * k, y: s.height / 2 - y * k });

/** Interpolates scale geometrically about a moving centre, so long flights feel even. */
export function blend(a: Camera, b: Camera, t: number, s: Size): Camera {
	const k = a.k * (b.k / a.k) ** t, u = Math.abs(b.k - a.k) < 1e-6 ? t : (1 / a.k - 1 / k) / (1 / a.k - 1 / b.k);
	const cx = (c: Camera) => (s.width / 2 - c.x) / c.k, cy = (c: Camera) => (s.height / 2 - c.y) / c.k;
	return centreOn(cx(a) + (cx(b) - cx(a)) * u, cy(a) + (cy(b) - cy(a)) * u, k, s);
}
