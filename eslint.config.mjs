import obsidianmd from 'eslint-plugin-obsidianmd';
import tseslint from 'typescript-eslint';

export default tseslint.config(
	{ ignores: ['node_modules', 'main.js', 'release', 'demo', 'tools', 'test', '*.mjs'] },
	...obsidianmd.configs.recommended,
	// The drawing core also runs in a plain page, where Obsidian's createEl helpers do not exist.
	{ files: ['src/core/**/*.ts'], rules: { 'obsidianmd/prefer-create-el': 'off' } },
	{ files: ['src/**/*.ts'], languageOptions: { parserOptions: { project: './tsconfig.json' } } },
);
