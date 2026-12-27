// Measures the demo page headlessly: layout, inking, and frame times while panning and zooming.
import { fileURLToPath } from 'node:url';
import { launch } from './browser.mjs';
const gpu = process.argv.includes('--gpu'), browser = await launch(gpu ? ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist'] : []), url = `file:///${fileURLToPath(new URL('../demo/index.html', import.meta.url)).replaceAll('\\', '/')}`;
const rows = [];
for (const n of [250, 2000, 5000]) {
	const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
	const start = Date.now(); await page.goto(`${url}?n=${n}&walk=1&still=1`); await page.waitForFunction(() => window.cajal && window.cajal.panel.stage.inked && !window.cajal.panel.stage.busy, null, { polling: 20, timeout: 90000 }); const ready = Date.now() - start;
	const renderer = await page.evaluate(() => { const g = document.createElement('canvas').getContext('webgl'), x = g?.getExtension('WEBGL_debug_renderer_info'); return x ? g.getParameter(x.UNMASKED_RENDERER_WEBGL) : 'none'; });
	const result = await page.evaluate(async () => {
		const { stage } = window.cajal.panel, settle = async () => { const t = performance.now(); do await new Promise(r => setTimeout(r, 15)); while (stage.busy); return performance.now() - t; };
		const during = async (frames, act) => { const gaps = []; let last = 0; for (let i = 0; i < frames; i++) { act(i); const t = await new Promise(requestAnimationFrame); if (last) gaps.push(t - last); last = t; } gaps.sort((a, b) => a - b); return { p50: gaps[gaps.length >> 1], p95: gaps[Math.floor(gaps.length * .95)] }; };
		const pan = await during(120, i => stage.pan(i < 60 ? 4 : -4, i % 30 < 15 ? 2 : -2)), zoom = await during(120, i => stage.zoom(i < 60 ? 1.035 : 1 / 1.035)); await settle();
		stage.zoom(1.02); const reink = await settle(); stage.home(); await settle();
		const hub = [...stage.current.cells].sort((a, b) => b.inbound + b.outbound - a.inbound - a.outbound)[0]; stage.setStill(false); stage.setFocus(hub); const hover = await during(90, () => stage.request());
		return { layout: window.cajal.layoutMs, links: stage.current.fibres.length, pan, zoom, reink, hover };
	});
	const f = v => v.toFixed(0), g = v => `${v.p50.toFixed(1)} / ${v.p95.toFixed(1)}`;
	rows.push({ notes: n, links: result.links, 'layout ms': f(result.layout), 'ready ms': ready, 're-ink ms': f(result.reink), 'pan p50/p95': g(result.pan), 'zoom p50/p95': g(result.zoom), 'hub hover p50/p95': g(result.hover) }); if (n === 250) console.log('renderer:', renderer); await page.close();
}
console.table(rows); await browser.close();
