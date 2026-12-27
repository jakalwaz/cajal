// An invented vault. Every place, person and institution in it is made up.
const SUBJECTS = {
	'Lighthouses of Orrin': [['Skerrow Light', 'The Tamsel lens', 'Keeper Odalys Brandt', 'Fog signal log', 'Paraffin burners', 'Grey Pillar Rock', 'The winter of nine storms', 'Clockwork rotation', 'Relief boat Marrow'], ['', 'construction', 'incidents', 'open questions']],
	'Bell founding': [['The Vantry foundry', 'Tin and copper ratios', 'Strickle boards', 'Loam moulds', 'Tuning on the lathe', 'Cracked tenor of Aldmoor', 'Hum note and tierce'], ['', 'worked example', 'sources']],
	'Tidal cartography': [['Quill Sound', 'Lead line soundings', 'Drowned village of Pell', 'Neap and spring tides', 'Sandbank drift', 'The Harrowgate survey', 'Datum levels', 'Ink recipes for charts'], ['', 'corrections', 'field notes', 'summary']],
	'Glasshouse botany': [['Ghost fern', 'Sleep movements in leaves', 'The Ilvane orchid house', 'Moss propagation', 'Steam heating', 'Pitcher plants', 'Seed bank rota', 'Night-flowering cactus', 'Epiphytes'], ['', 'observations', 'care', 'history']],
	'Apiary': [['Swarm season', 'Queen marking', 'Heather honey', 'Skep weaving', 'Wax moth', 'Waggle dance', 'Winter cluster'], ['', 'log', 'reading']],
	'Night trains': [['The Corvane sleeper', 'Berth allocation', 'Snow sheds at Tolm', 'Signal lamps', 'Dining car menus', 'Gauge break at Ostry'], ['', 'timetable', 'anecdotes']],
	'Natural dyes': [['Madder', 'Weld', 'Woad vat', 'Iron mordant', 'Lichen purple', 'Lightfastness'], ['', 'swatches', 'recipe', 'failures']],
	'Reading': [['The Patience of Tides', 'A Grammar of Bells', 'Letters from Skerrow', 'On Slow Machines', 'The Moss Library', 'Cities Without Clocks', 'An Atlas of Weather'], ['', 'quotations', 'argument']],
	'': [['Index', 'Things to look up', 'How to take a note', 'Recurring ideas'], ['']],
};

const random = seed => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const DAY = 86_400_000;

/** `count` linked notes, the same every time apart from dates, which are relative to `now`. */
export function makeVault(count = 250, now = Date.now(), seed = 1888) {
	const r = random(seed), notes = [], hubs = {};
	const add = (folder, title, hub) => {
		const taken = notes.length >= count; if (taken) return;
		const warm = { 'Glasshouse botany': 14, 'Tidal cartography': 22, 'Reading': 45, Apiary: 160, 'Night trains': 210 }[folder] ?? 80;
		notes.push({ path: `${folder ? folder + '/' : ''}${title}.md`, title, folder, hub, size: Math.round(240 * 10 ** (r() * (hub ? 2 : 1.4))), mtime: now - Math.round(-Math.log(1 - r() * 0.98) * warm * DAY) });
		if (hub) (hubs[folder] ??= []).push(notes.length - 1);
	};
	const small = count < 20;
	for (let round = 0; notes.length < count && round < 400; round++) for (const [folder, [heads, aspects]] of Object.entries(SUBJECTS)) {
		if (round && !folder) continue;
		if (small) { add(folder, heads[0], true); continue; }
		const suffix = round ? ` ${1860 + round}` : '';
		for (const aspect of aspects) for (const head of heads) add(folder, `${head}${aspect ? ', ' + aspect : ''}${suffix}`, !aspect);
	}
	const byHead = new Map(notes.map((n, i) => [n.path, i])), links = [], seen = new Set();
	const link = (a, b) => { if (a !== b && a != null && b != null && !seen.has(`${a}>${b}`)) { seen.add(`${a}>${b}`); links.push([a, b]); } };
	const pick = list => list[Math.floor(r() ** 1.7 * list.length)];
	notes.forEach((n, i) => {
		const family = hubs[n.folder];
		if (!n.hub) link(i, byHead.get(`${n.folder}/${n.title.split(',')[0]}.md`));
		if (r() < 0.06) return;
		const near = family.slice(0, 60), extra = n.hub ? 2 + Math.floor(r() * 4) : Math.floor(r() * 2.4);
		for (let k = 0; k < extra; k++) link(i, pick(near));
		if (r() < (n.folder ? 0.24 : 1)) for (let k = 0; k < (n.folder ? 1 : 6); k++) { const all = Object.values(hubs), other = all[Math.floor(r() * all.length)]; link(i, pick(other.slice(0, 60))); }
	});
	return { notes: notes.map(({ path, title, size, mtime }) => ({ path, title, size, mtime })), links };
}
