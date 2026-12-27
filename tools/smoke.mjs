// Runs release/main.js against a small stand-in for the Obsidian API. Catches wiring mistakes; it is not a test inside Obsidian.
import { readFileSync } from 'node:fs';
import { launch } from './browser.mjs';
import { makeVault } from '../demo/fiction.mjs';

const read = p => readFileSync(new URL(p, import.meta.url), 'utf8'), browser = await launch(), page = await browser.newPage({ viewport: { width: 1000, height: 700 } }), errors = [];
page.on('pageerror', e => errors.push(e.message)); page.on('console', m => m.type() === 'error' && errors.push(m.text()));
await page.setContent(`<style>body{margin:0}${read('../release/styles.css')}</style><body class="theme-light"><div id="leaf" style="height:700px"></div>`);
const report = await page.evaluate(async ({ code, vault }) => {
	const P = HTMLElement.prototype, define = (k, get) => Object.defineProperty(P, k, { get, configurable: true });
	define('doc', function () { return this.ownerDocument; }); define('win', function () { return this.ownerDocument.defaultView; });
	Object.assign(P, { empty() { this.replaceChildren(); }, addClass(c) { this.classList.add(c); }, hasClass(c) { return this.classList.contains(c); }, isShown() { return this.offsetParent !== null || this.getClientRects().length > 0; }, onWindowMigrated() { return () => undefined; },
		createEl(tag, o = {}) { const e = document.createElement(tag); if (o.href) e.href = o.href; for (const [k, v] of Object.entries(o.attr ?? {})) e.setAttribute(k, v); this.appendChild(e); return e; }, createDiv() { return this.createEl('div'); } });
	class Emitter { h = {}; on(n, f) { (this.h[n] ??= []).push(f); return { off: () => { this.h[n] = this.h[n].filter(x => x !== f); } }; } fire(n, ...a) { for (const f of this.h[n] ?? []) f(...a); } get size() { return Object.values(this.h).flat().length; } }
	class TFile { constructor(n) { this.path = n.path; this.basename = n.title; this.extension = 'md'; this.stat = { size: n.size, mtime: n.mtime }; } }
	class Component { offs = []; register(f) { this.offs.push(f); } registerEvent(r) { this.offs.push(r.off); } unload() { this.offs.splice(0).forEach(f => f()); } }
	class ItemView extends Component { constructor(leaf) { super(); this.leaf = leaf; this.app = app; this.contentEl = document.getElementById('leaf'); this.contentEl.classList.add('view-content'); } }
	const notices = [], opened = [], saves = [], factories = {}, commands = [];
	class Plugin extends Component { constructor() { super(); this.app = app; } async loadData() { return { memory: { notes: { broken: 1 } }, settings: { halfLifeDays: -4 } }; } async saveData(d) { saves.push(JSON.parse(JSON.stringify(d))); } registerView(t, f) { factories[t] = f; } addSettingTab(t) { this.tab = t; } addRibbonIcon() {} addCommand(c) { commands.push(c); } }
	const obsidian = { Plugin, ItemView, TFile, Notice: class { constructor(m) { notices.push(m); } }, PluginSettingTab: class {}, debounce: (f, ms) => { let t; const d = () => { clearTimeout(t); t = setTimeout(f, Math.min(ms, 60)); }; d.cancel = () => clearTimeout(t); return d; } };
	const files = vault.notes.map(n => new TFile(n)), resolvedLinks = {}; for (const [a, b] of vault.links) (resolvedLinks[files[a].path] ??= {})[files[b].path] = 1;
	let live = null, type = 'empty'; const plate = { get view() { return live; }, getViewState: () => ({ type }), setViewState: async s => { type = s.type; live = factories[type](plate); await live.onOpen(); live.onResize(); } };
	const other = { view: { navigation: true }, getViewState: () => ({}), openFile: async f => { opened.push(f.path); app.workspace.fire('file-open', f); } };
	const app = { workspace: Object.assign(new Emitter(), { onLayoutReady: f => f(), getActiveFile: () => files[0], getLeavesOfType: () => (live ? [plate] : []), getLeaf: () => plate, getMostRecentLeaf: () => other, revealLeaf: async () => undefined }), vault: Object.assign(new Emitter(), { getName: () => 'Smoke', getMarkdownFiles: () => [...files], getFileByPath: p => files.find(f => f.path === p) ?? null }), metadataCache: Object.assign(new Emitter(), { resolvedLinks }) };
	const module = { exports: {} }; new Function('module', 'exports', 'require', code)(module, module.exports, () => obsidian);
	const wait = ms => new Promise(r => setTimeout(r, ms)), Cajal = module.exports.default, plugin = new Cajal(), out = {};
	await plugin.onload(); out['bad stored data falls back'] = plugin.settings.halfLifeDays === 30 && Object.keys(plugin.memory.notes).length === 0;
	await commands.find(c => c.id === 'open-plate').callback(); await wait(600);
	const { stage } = live.panel; out['view draws the vault'] = stage.current.cells.length === files.length;
	const [a, b] = vault.links[0]; app.workspace.fire('file-open', files[a]); app.workspace.fire('file-open', files[b]); out['walking a link is remembered'] = Object.keys(plugin.memory.links).length === 1;
	const old = files[b].path; files[b].path = 'Reading/Renamed.md'; for (const m of Object.values(resolvedLinks)) if (m[old]) { delete m[old]; m[files[b].path] = 1; } app.vault.fire('rename', files[b], old); await wait(400);
	out['rename carries over'] = !!plugin.memory.notes['Reading/Renamed.md'] && !plugin.memory.notes[old] && stage.current.cells.some(c => c.path === 'Reading/Renamed.md');
	const gone = files.splice(a, 1)[0]; app.vault.fire('delete', gone); await wait(400); out['delete is forgotten'] = !plugin.memory.notes[gone.path] && Object.keys(plugin.memory.links).length === 0 && stage.current.cells.length === files.length;
	await plugin.openNote(files[5].path, false, plate); out['open uses the note tab'] = opened[0] === files[5].path;
	document.body.className = 'theme-dark'; app.workspace.fire('css-change'); out['follows dark mode'] = !!document.querySelector('.cajal.is-dark');
	plugin.tab.setControlValue('halfLifeDays', 60); out['settings have five entries and apply'] = plugin.tab.getSettingDefinitions().length === 5 && plugin.settings.halfLifeDays === 60;
	commands.find(c => c.id === 'show-active').checkCallback(false); await wait(300); out['active note plate'] = live.panel.stage.current.kind === 'local';
	await wait(200); out['saved with saveData only'] = saves.length > 0 && Object.keys(saves.at(-1)).sort().join() === 'memory,noticeSeen,settings';
	await live.onClose(); live.unload(); plugin.onunload(); plugin.unload(); out['unload removes every listener and element'] = app.workspace.size + app.vault.size + app.metadataCache.size === 0 && !document.querySelector('.cajal');
	await wait(300); return out;
}, { code: read('../release/main.js'), vault: makeVault(250) });
await browser.close();
for (const [k, v] of Object.entries(report)) console.log(v ? 'ok  ' : 'FAIL', k); errors.forEach(e => console.log('FAIL', e));
process.exit(errors.length || Object.values(report).includes(false) ? 1 : 0);
