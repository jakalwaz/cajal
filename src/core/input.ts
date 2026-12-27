import type { Stage } from './stage';

const CLICK_SLOP = 4;

/** Pointer, wheel and keyboard. Returns a function that removes every listener. */
export function bindInput(canvas: HTMLCanvasElement, stage: Stage): () => void {
	const off = new AbortController(), on = { signal: off.signal };
	let drag: { x: number; y: number; moved: boolean } | null = null;

	canvas.addEventListener('pointerdown', e => {
		if (e.button > 1) return;
		if (e.button === 1) e.preventDefault();
		drag = { x: e.clientX, y: e.clientY, moved: false }; canvas.setPointerCapture(e.pointerId);
	}, on);
	canvas.addEventListener('pointermove', e => {
		if (!drag) { stage.setFocus(stage.pick(e.offsetX, e.offsetY)); return; }
		const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
		if (!drag.moved && Math.hypot(dx, dy) < CLICK_SLOP) return;
		drag = { x: e.clientX, y: e.clientY, moved: true }; stage.pan(dx, dy);
	}, on);
	canvas.addEventListener('pointerup', e => {
		const click = drag && !drag.moved; drag = null;
		if (!click) return;
		stage.setFocus(stage.pick(e.offsetX, e.offsetY)); stage.open(e.button === 1 || e.ctrlKey || e.metaKey);
	}, on);
	canvas.addEventListener('pointercancel', () => { drag = null; }, on);
	canvas.addEventListener('pointerleave', () => { if (!drag) stage.setFocus(null); }, on);
	canvas.addEventListener('dblclick', () => { if (!stage.focused) stage.home(); }, on);
	canvas.addEventListener('wheel', e => {
		e.preventDefault();
		const unit = e.deltaMode === 1 ? 24 : e.deltaMode === 2 ? 300 : 1, delta = Math.max(-240, Math.min(240, e.deltaY * unit));
		stage.zoom(Math.exp(-delta * (e.ctrlKey ? 0.008 : 0.0022)), e.offsetX, e.offsetY);
	}, { ...on, passive: false });

	const keys: Record<string, (e: KeyboardEvent) => void> = {
		ArrowLeft: e => (e.shiftKey ? stage.pan(80, 0) : stage.step(-1, 0)), ArrowRight: e => (e.shiftKey ? stage.pan(-80, 0) : stage.step(1, 0)),
		ArrowUp: e => (e.shiftKey ? stage.pan(0, 80) : stage.step(0, -1)), ArrowDown: e => (e.shiftKey ? stage.pan(0, -80) : stage.step(0, 1)),
		Enter: e => stage.open(e.ctrlKey || e.metaKey), '+': () => stage.zoom(1.35), '=': () => stage.zoom(1.35), '-': () => stage.zoom(1 / 1.35), '0': () => stage.home(),
		Escape: () => { if (stage.focused) stage.setFocus(null); else stage.home(); },
	};
	canvas.addEventListener('keydown', e => { const act = keys[e.key]; if (act && !e.altKey) { e.preventDefault(); e.stopPropagation(); act(e); } }, on);
	return () => off.abort();
}
