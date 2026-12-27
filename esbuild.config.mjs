import esbuild from 'esbuild';
import { builtinModules } from 'node:module';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const mode = process.argv[2] ?? 'dev';
const RANGES = {
	latin: 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
	'latin-ext': 'U+0100-0130, U+0132-0151, U+0154-02BA, U+02BD-02C5, U+02C7-02CC, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2C60-2C7F, U+A720-A7FF',
	cyrillic: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
};

/** Fonts are embedded so the plugin never fetches anything. */
function styles() {
	const faces = Object.entries(RANGES).flatMap(([subset, range]) => ['normal', 'italic'].map(style => `@font-face { font-family: "Cajal Old Standard"; font-style: ${style}; font-weight: 400; src: url(data:font/woff2;base64,${readFileSync(`src/fonts/${subset}-${style}.woff2`, 'base64')}) format("woff2"); unicode-range: ${range}; }`));
	writeFileSync('styles.css', `/* Generated from src/styles.css. Old Standard is (c) 2011 The Old Standard Project Authors, SIL Open Font License 1.1. */\n${readFileSync('src/styles.css', 'utf8')}\n${faces.join('\n')}\n`);
}

const shared = { bundle: true, target: 'es2021', logLevel: 'info', treeShaking: true };
styles();
if (mode === 'test') await esbuild.build({ ...shared, entryPoints: ['test/core.test.ts'], platform: 'node', format: 'esm', outfile: 'test/.out/core.test.mjs' });
else if (mode === 'demo') await esbuild.build({ ...shared, entryPoints: ['demo/harness.ts'], format: 'iife', minify: true, outfile: 'demo/.out/harness.js' });
else {
	const context = await esbuild.context({
		...shared, entryPoints: ['src/main.ts'], external: ['obsidian', 'electron', '@codemirror/*', '@lezer/*', ...builtinModules], format: 'cjs',
		sourcemap: mode === 'production' ? false : 'inline', minify: mode === 'production', outfile: 'main.js',
		banner: { js: '/* Cajal for Obsidian. Bundled by esbuild; readable source is in src/ of the repository. */' },
	});
	if (mode === 'production') {
		await context.rebuild(); await context.dispose();
		mkdirSync('release', { recursive: true });
		for (const file of ['main.js', 'manifest.json', 'styles.css']) copyFileSync(file, `release/${file}`);
	} else await context.watch();
}
