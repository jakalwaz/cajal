// Drives the demo page with real input, checks behaviour, and writes screenshots/. Exits non-zero on any failure.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { launch } from './browser.mjs';

const at = p => fileURLToPath(new URL(p, import.meta.url)), url = `file:///${at('../demo/index.html').replaceAll('\\', '/')}`;
const browser = await launch(), problems = [], check = (name, ok, extra = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${extra ? ` (${extra})` : ''}`); if (!ok) problems.push(name); };
const only = process.argv[2];

async function open(query, width = 1440, height = 900, scale = 1.5) {
	const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale }), requests = [];
	page.on('console', m => { if (['error', 'warning'].includes(m.type())) { problems.push(`${query}: ${m.text()}`); console.log('FAIL console', query, m.text()); } });
	page.on('pageerror', e => { problems.push(e.message); console.log('FAIL page error', query, e.message); });
	page.on('request', r => { if (!r.url().startsWith('file:') && !r.url().startsWith('data:') && !r.url().startsWith('blob:')) requests.push(r.url()); });
	await page.goto(`${url}?${query}`); page.requests = requests;
	page.idle = async () => { await page.waitForTimeout(160); await page.waitForFunction(() => !window.cajal.panel.stage.busy, null, { timeout: 90000 }); await page.waitForTimeout(60); };
	page.shot = name => page.screenshot({ path: at(`../screenshots/${name}.jpg`), type: 'jpeg', quality: 86 });
	page.cell = title => page.evaluate(t => { const s = window.cajal.panel.stage, c = s.current.cells.find(x => x.title === t), k = s.camera, b = s.canvas.getBoundingClientRect(); return { x: c.x * k.k + k.x + b.x, y: c.y * k.k + k.y + b.y }; }, title);
	return page;
}
const run = async (name, fn) => { if (!only || only === name) await fn(); };

await run('plates', async () => {
	for (const [name, query, w, h] of [['hero-paper', 'walk=1&still=1'], ['hero-negative', 'walk=1&still=1&dark=1'], ['vault-5', 'n=5&still=1&notice=1', 1200, 800], ['vault-2000', 'n=2000&walk=1&still=1', 1200, 800], ['vault-5000-negative', 'n=5000&walk=1&still=1&dark=1', 1200, 800], ['sidebar', 'walk=1&still=1', 320, 760], ['sidebar-negative', 'walk=1&still=1&dark=1', 320, 760]]) {
		const page = await open(query, w, h); await page.idle(); await page.shot(name); check(`plate ${name}, no network`, page.requests.length === 0); await page.close();
	}
	const empty = await open('n=0&still=1', 900, 700); await empty.idle(); check('empty vault renders', await empty.evaluate(() => window.cajal.panel.stage.current.cells.length === 0)); await empty.close();
});

await run('growth', async () => {
	const page = await open('walk=1'); await page.waitForFunction(() => { const g = window.cajal.panel.stage.growth; return g && !g.ink && performance.now() - g.inkStart > 950; }, null, { polling: 30 });
	await page.shot('growing'); await page.idle(); check('growth finishes', await page.evaluate(() => window.cajal.panel.stage.growth === null));
	const frames = await page.evaluate(async () => { let n = 0; const raf = window.requestAnimationFrame; window.requestAnimationFrame = f => { n++; return raf(f); }; await new Promise(r => setTimeout(r, 500)); window.requestAnimationFrame = raf; return n; });
	check('no frames drawn at rest', frames === 0, `${frames} in 500 ms`); await page.close();
});

await run('use', async () => {
	for (const dark of ['', '&dark=1']) {
		const page = await open(`walk=1&notice=1${dark}`); await page.idle();
		let p = await page.cell('Quill Sound'); await page.mouse.move(p.x, p.y); await page.waitForTimeout(900);
		check('hover lights the note under the pointer', await page.evaluate(() => window.cajal.panel.stage.focused?.title === 'Quill Sound'));
		await page.shot(dark ? 'signals-negative' : 'signals');
		const before = await page.evaluate(() => window.cajal.memory().notes['Tidal cartography/Quill Sound.md']?.v ?? 0);
		await page.mouse.down(); await page.mouse.up(); await page.waitForTimeout(100);
		check('click opens the note and strengthens it', await page.evaluate(b => window.cajal.opened.at(-1) === 'Tidal cartography/Quill Sound.md' && window.cajal.memory().notes['Tidal cartography/Quill Sound.md'].v === b + 1, before));
		p = await page.cell('Lead line soundings'); await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.mouse.up(); await page.waitForTimeout(100);
		await page.mouse.move(p.x, p.y); for (let i = 0; i < 7; i++) { await page.mouse.wheel(0, -120); await page.waitForTimeout(30); }
		await page.mouse.move(p.x - 500, p.y + 40); await page.idle(); await page.mouse.move(5, 5); await page.waitForTimeout(400); await page.idle(); await page.shot(dark ? 'region-negative' : 'region');
		const x0 = await page.evaluate(() => window.cajal.panel.stage.camera.x), n0 = await page.evaluate(() => window.cajal.opened.length);
		await page.mouse.move(700, 500); await page.mouse.down(); await page.mouse.move(800, 520, { steps: 6 }); await page.mouse.up();
		check('drag pans without opening anything', await page.evaluate(([x, n]) => Math.abs(window.cajal.panel.stage.camera.x - x - 100) < 1 && window.cajal.opened.length === n, [x0, n0]));
		await page.keyboard.press('/'); await page.keyboard.type('ghost'); await page.waitForTimeout(50);
		check('search lists matches', (await page.locator('.cajal-result').count()) > 0); await page.keyboard.press('Enter'); await page.idle();
		check('search flies to the note', await page.evaluate(() => window.cajal.panel.stage.focused?.title === 'Ghost fern' && document.activeElement === window.cajal.panel.stage.canvas)); await page.shot(dark ? 'neuron-negative' : 'neuron');
		await page.keyboard.press('ArrowRight'); check('arrow keys move focus', await page.evaluate(() => window.cajal.panel.stage.focused?.title !== 'Ghost fern'));
		const n1 = await page.evaluate(() => window.cajal.opened.length); await page.keyboard.press('Enter'); check('Enter opens the focused note', await page.evaluate(n => window.cajal.opened.length === n + 1, n1));
		await page.keyboard.press('0'); await page.keyboard.press('Escape'); await page.idle();
		await page.selectOption('.cajal-regions', { label: 'Lighthouses of Orrin' }); await page.idle(); await page.shot(dark ? 'filter-negative' : 'filter');
		await page.getByRole('button', { name: 'Active note' }).click(); await page.idle(); check('local mode shows the active note', await page.evaluate(() => window.cajal.panel.stage.current.kind === 'local' && window.cajal.panel.stage.current.cells[0].path === window.cajal.opened.at(-1)));
		await page.evaluate(() => window.cajal.panel.setActive('Tidal cartography/Quill Sound.md')); await page.idle(); await page.shot(dark ? 'local-negative' : 'local');
		await page.getByRole('button', { name: 'Whole brain' }).click(); await page.selectOption('.cajal-regions', ''); await page.idle();
		await page.getByRole('button', { name: 'Export' }).click(); await page.waitForFunction(() => window.cajal.saved.length === 1, null, { timeout: 60000 });
		const png = await page.evaluate(async () => { const { blob, name } = window.cajal.saved[0], b = await createImageBitmap(blob), c = new OffscreenCanvas(2250, 1590); c.getContext('2d').drawImage(b, 0, 0, 2250, 1590); const bytes = new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: 0.86 })).arrayBuffer()); let s = ''; for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768)); return { name, data: btoa(s), w: b.width, h: b.height }; });
		check('export plate', png.w === 4500 && png.h === 3180, `${png.name}, ${png.w} x ${png.h}`); writeFileSync(at(`../screenshots/export${dark ? '-negative' : ''}.jpg`), Buffer.from(png.data, 'base64'));
		await page.locator('.cajal-fading').first().click(); await page.idle(); check('fading list flies to a note', await page.evaluate(() => !!window.cajal.panel.stage.focused));
		await page.locator('.cajal-ok').click(); check('first-run note can be dismissed', (await page.locator('.cajal-ok').count()) === 0);
		await page.evaluate(() => window.cajal.panel.destroy()); check('destroy leaves nothing behind', await page.evaluate(() => document.getElementById('view').childElementCount === 0)); await page.close();
	}
});

await browser.close(); console.log(problems.length ? `\n${problems.length} problem(s)` : '\nAll checks passed, no console errors, no network requests'); process.exit(problems.length ? 1 : 0);
