import { Notice, Plugin, TFile, debounce, type WorkspaceLeaf } from 'obsidian';
import { EMPTY_MEMORY, clearMemory, forgetNote, mergeMemory, parseMemory, recordVisit, renameNote, type Memory } from './core/memory';
import type { VaultGraph } from './core/types';
import { CajalSettingTab, DEFAULT_SETTINGS, parseSettings, type CajalSettings } from './settings';
import { areLinked, readVault, signature } from './vault-graph';
import { CajalView, VIEW_TYPE } from './view';

/** Clicking back into the note you are already reading is not a new visit until an hour has passed. */
const RETURN_MS = 3_600_000;

interface Stored { settings: CajalSettings; memory: Memory; noticeSeen: boolean }

export default class CajalPlugin extends Plugin {
	settings: CajalSettings = DEFAULT_SETTINGS;
	memory: Memory = EMPTY_MEMORY;
	noticeSeen = false;
	activePath: string | null = null;

	private readonly saveSoon = debounce(() => void this.save(), 2000, true);
	private readonly redrawSoon = debounce(() => this.views().forEach(v => v.redraw()), 800, true);

	async onload(): Promise<void> {
		const stored = this.parse(await this.loadData());
		this.settings = stored.settings; this.memory = stored.memory; this.noticeSeen = stored.noticeSeen;
		this.registerView(VIEW_TYPE, leaf => new CajalView(leaf, this));
		this.addSettingTab(new CajalSettingTab(this.app, this));
		this.addRibbonIcon('brain', 'Open brain plate', () => void this.reveal('tab'));
		this.addCommand({ id: 'open-plate', name: 'Open brain plate', callback: () => void this.reveal('tab') });
		this.addCommand({ id: 'open-sidebar', name: 'Open brain plate in the sidebar', callback: () => void this.reveal('sidebar') });
		this.addCommand({ id: 'show-active', name: 'Show the active note under the microscope', checkCallback: checking => {
			if (!this.activePath) return false;
			if (!checking) void this.reveal('tab').then(view => view?.showActive());
			return true;
		} });
		this.app.workspace.onLayoutReady(() => this.listen());
	}

	/** Registered after layout, so start-up neither counts as reading nor triggers redraws. */
	private listen(): void {
		const { workspace, vault, metadataCache } = this.app;
		this.activePath = this.noteOf(workspace.getActiveFile());
		this.registerEvent(workspace.on('file-open', file => this.visit(this.noteOf(file))));
		this.registerEvent(workspace.on('css-change', () => this.views().forEach(v => v.restyle())));
		this.registerEvent(metadataCache.on('resolved', () => this.redrawSoon()));
		this.registerEvent(vault.on('create', () => this.redrawSoon()));
		this.registerEvent(vault.on('rename', (file, from) => {
			if (!(file instanceof TFile)) return;
			if (this.activePath === from) this.activePath = file.path;
			this.remember(renameNote(this.memory, from, file.path)); this.redrawSoon();
		}));
		this.registerEvent(vault.on('delete', file => {
			if (!(file instanceof TFile)) return;
			if (this.activePath === file.path) this.activePath = null;
			this.remember(forgetNote(this.memory, file.path)); this.redrawSoon();
		}));
	}

	onunload(): void { this.saveSoon.cancel(); void this.save(); }

	/** Sync brought another device's data: fold it in instead of overwriting either side. */
	async onExternalSettingsChange(): Promise<void> {
		const other = this.parse(await this.loadData());
		this.settings = other.settings; this.noticeSeen ||= other.noticeSeen; this.memory = mergeMemory(this.memory, other.memory);
		for (const v of this.views()) { v.redraw(); v.restyle(); v.remember(); }
	}

	updateSettings(settings: CajalSettings): void { this.settings = settings; this.saveSoon(); this.redrawSoon(); this.views().forEach(v => v.restyle()); }
	dismissNotice(): void { this.noticeSeen = true; this.saveSoon(); }
	forgetAll(): void { this.remember(clearMemory(Date.now())); this.say('Reading history cleared.'); }
	say(message: string): void { new Notice(message); }

	graph(): { graph: VaultGraph; key: string } { const graph = readVault(this.app, this.settings.ignoredFolders); return { graph, key: signature(graph) }; }

	async openNote(path: string, newTab: boolean, from: WorkspaceLeaf): Promise<void> {
		const file = this.app.vault.getFileByPath(path);
		if (!file) { this.say('That note is no longer in the vault.'); return; }
		// Never replace the plate itself: reuse a note tab beside it if there is one.
		const { workspace } = this.app, beside = workspace.getMostRecentLeaf(), leaf = newTab || !beside || beside === from || !beside.view.navigation || beside.getViewState().pinned ? workspace.getLeaf('tab') : beside;
		try { await leaf.openFile(file); await workspace.revealLeaf(leaf); } catch (error) { console.error('Cajal: could not open note', error); this.say('That note could not be opened.'); }
	}

	private visit(path: string | null): void {
		const from = this.activePath;
		if (!path || (path === from && Date.now() - (this.memory.notes[path]?.t ?? 0) < RETURN_MS)) return;
		const file = this.app.vault.getFileByPath(path);
		if (!file) return;
		this.activePath = path;
		this.remember(recordVisit(this.memory, { path, mtime: file.stat.mtime, now: Date.now(), halfLifeDays: this.settings.halfLifeDays, linkedFrom: from && from !== path && areLinked(this.app, from, path) ? from : undefined }));
	}

	private remember(memory: Memory): void { this.memory = memory; this.saveSoon(); this.views().forEach(v => v.remember()); }
	private noteOf(file: TFile | null): string | null { return file?.extension === 'md' ? file.path : null; }
	private views(): CajalView[] { return this.app.workspace.getLeavesOfType(VIEW_TYPE).flatMap(leaf => (leaf.view instanceof CajalView ? [leaf.view] : [])); }
	private parse(raw: unknown): Stored {
		const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof Stored, unknown>>;
		return { settings: parseSettings(r.settings), memory: parseMemory(r.memory), noticeSeen: r.noticeSeen === true };
	}
	private async save(): Promise<void> {
		const stored: Stored = { settings: this.settings, memory: this.memory, noticeSeen: this.noticeSeen };
		try { await this.saveData(stored); } catch (error) { console.error('Cajal: could not save', error); }
	}

	private async reveal(where: 'tab' | 'sidebar'): Promise<CajalView | null> {
		const { workspace } = this.app, leaf = workspace.getLeavesOfType(VIEW_TYPE)[0] ?? (where === 'tab' ? workspace.getLeaf('tab') : workspace.getRightLeaf(false));
		if (!leaf) return null;
		if (leaf.getViewState().type !== VIEW_TYPE) await leaf.setViewState({ type: VIEW_TYPE, active: true });
		await workspace.revealLeaf(leaf);
		return leaf.view instanceof CajalView ? leaf.view : null;
	}
}
