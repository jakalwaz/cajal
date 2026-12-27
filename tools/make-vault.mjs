// Writes the invented demo vault as Markdown, so the plugin can be tried without touching real notes.
import { mkdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeVault } from '../demo/fiction.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '../demo/vault');
rmSync(root, { recursive: true, force: true });
const { notes, links } = makeVault(250);
notes.forEach((note, i) => {
	const out = links.filter(([a]) => a === i).map(([, b]) => `[[${notes[b].path.slice(0, -3)}|${notes[b].title}]]`);
	const filler = 'This note belongs to an invented vault used to demonstrate Cajal. ';
	const body = `# ${note.title}\n\n${out.length ? `See also ${out.join(', ')}.` : 'Nothing linked yet.'}\n\n`;
	const file = join(root, note.path);
	mkdirSync(dirname(file), { recursive: true });
	writeFileSync(file, body + filler.repeat(Math.max(1, Math.round((note.size - body.length) / filler.length))));
	utimesSync(file, note.mtime / 1000, note.mtime / 1000);
});
console.log(`demo/vault: ${notes.length} notes, ${links.length} links`);
