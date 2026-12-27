import { ItemView, type WorkspaceLeaf } from 'obsidian';
import { Panel } from './core/panel';
import type CajalPlugin from './main';

export const VIEW_TYPE = 'cajal-plate';

export class CajalView extends ItemView {
	private panel: Panel | null = null;
	private drawn = '';
	private waiting = false;
	navigation = false;

	constructor(leaf: WorkspaceLeaf, private readonly plugin: CajalPlugin) { super(leaf); }
	getViewType(): string { return VIEW_TYPE; }
	getDisplayText(): string { return 'Brain plate'; }
	getIcon(): string { return 'brain'; }

	async onOpen(): Promise<void> {
		this.contentEl.empty(); this.contentEl.addClass('cajal-view');
		const { plugin } = this, host = this.contentEl.createDiv();
		this.panel = new Panel(host, {
			graph: { notes: [], links: [] }, memory: plugin.memory, vaultName: this.app.vault.getName(), active: plugin.activePath,
			dark: this.dark(), still: this.still(), halfLifeDays: plugin.settings.halfLifeDays, showNotice: !plugin.noticeSeen,
		}, {
			open: (path, newTab) => void plugin.openNote(path, newTab, this.leaf), save: (blob, name) => this.download(blob, name),
			dismissNotice: () => plugin.dismissNotice(), fail: message => plugin.say(message),
		});
		this.register(this.contentEl.onWindowMigrated(() => this.panel?.rehome()));
		const motion = this.contentEl.win.matchMedia('(prefers-reduced-motion: reduce)'), changed = () => this.restyle();
		motion.addEventListener('change', changed); this.register(() => motion.removeEventListener('change', changed));
		this.app.workspace.onLayoutReady(() => this.redraw());
	}

	async onClose(): Promise<void> { this.panel?.destroy(); this.panel = null; this.drawn = ''; }
	onResize(): void { this.panel?.resize(); if (this.waiting) this.redraw(); }

	/** Lay out again only if notes or links changed, and only while on screen: a hidden plate must not slow down typing. */
	redraw(): void {
		if (!this.panel) return;
		this.waiting = !this.contentEl.isShown();
		if (this.waiting) return;
		const { graph, key } = this.plugin.graph();
		if (key === this.drawn) return;
		this.drawn = key; this.panel.setGraph(graph);
	}
	restyle(): void { this.panel?.setLook({ dark: this.dark(), still: this.still(), halfLifeDays: this.plugin.settings.halfLifeDays, showNotice: !this.plugin.noticeSeen }); }
	remember(): void { this.panel?.setActive(this.plugin.activePath); this.panel?.setMemory(this.plugin.memory); }
	showActive(): void { this.panel?.setLocal(true); }

	private dark(): boolean { const { appearance } = this.plugin.settings; return appearance === 'auto' ? this.contentEl.doc.body.hasClass('theme-dark') : appearance === 'dark'; }
	private still(): boolean { return !this.plugin.settings.animate || this.contentEl.win.matchMedia('(prefers-reduced-motion: reduce)').matches; }

	/** Hands the PNG to the system's save dialog; nothing is written into the vault. */
	private download(blob: Blob, name: string): void {
		const { win } = this.contentEl, url = URL.createObjectURL(blob), a = this.contentEl.createEl('a', { href: url, attr: { download: name } });
		a.click(); a.remove(); win.setTimeout(() => URL.revokeObjectURL(url), 60_000);
	}
}
