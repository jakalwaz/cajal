import { PluginSettingTab, type App, type SettingDefinitionItem } from 'obsidian';
import type CajalPlugin from './main';

export interface CajalSettings { halfLifeDays: number; appearance: 'auto' | 'light' | 'dark'; animate: boolean; ignoredFolders: string }
export const DEFAULT_SETTINGS: CajalSettings = { halfLifeDays: 30, appearance: 'auto', animate: true, ignoredFolders: '' };

/** data.json may be old, synced or hand-edited, so check every field. */
export function parseSettings(raw: unknown): CajalSettings {
	const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>, d = DEFAULT_SETTINGS;
	return {
		halfLifeDays: typeof r.halfLifeDays === 'number' && r.halfLifeDays >= 1 && r.halfLifeDays <= 365 ? r.halfLifeDays : d.halfLifeDays,
		appearance: r.appearance === 'light' || r.appearance === 'dark' ? r.appearance : d.appearance,
		animate: typeof r.animate === 'boolean' ? r.animate : d.animate,
		ignoredFolders: typeof r.ignoredFolders === 'string' ? r.ignoredFolders : d.ignoredFolders,
	};
}

const CONFIRM_MS = 4000;

export class CajalSettingTab extends PluginSettingTab {
	private armedAt = 0;
	constructor(app: App, private readonly cajal: CajalPlugin) { super(app, cajal); }

	getControlValue(key: string): unknown { return this.cajal.settings[key as keyof CajalSettings]; }
	setControlValue(key: string, value: unknown): void { this.cajal.updateSettings(parseSettings({ ...this.cajal.settings, [key]: value })); }

	getSettingDefinitions(): SettingDefinitionItem[] {
		return [
			{ name: 'Half-life', desc: 'Days until an unopened note loses half its ink.', control: { type: 'slider', key: 'halfLifeDays', min: 5, max: 180, step: 5, defaultValue: DEFAULT_SETTINGS.halfLifeDays } },
			{ name: 'Plate', desc: 'Aged paper or a dark glass negative.', control: { type: 'dropdown', key: 'appearance', defaultValue: 'auto', options: { auto: 'Match Obsidian', light: 'Paper', dark: 'Negative' } } },
			{ name: 'Animate', desc: 'Ink grows in and signals travel. Always off when your system asks for reduced motion.', control: { type: 'toggle', key: 'animate', defaultValue: true } },
			{ name: 'Ignored folders', desc: 'Separate several with commas.', control: { type: 'text', key: 'ignoredFolders', placeholder: 'Templates, Archive' } },
			{ name: 'Forget reading history', desc: 'Click twice to clear which notes and links you have used. Your notes are not touched.', action: () => this.forget() },
		];
	}

	private forget(): void {
		if (Date.now() - this.armedAt < CONFIRM_MS) { this.armedAt = 0; this.cajal.forgetAll(); return; }
		this.armedAt = Date.now(); this.cajal.say('Click again to clear Cajal’s reading history. This cannot be undone.');
	}
}
