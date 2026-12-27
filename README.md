![A vault drawn as a brain in ink on aged paper, with folders labelled in the margins](screenshots/hero-paper.jpg)

# Cajal

Your Obsidian vault as a brain drawn in ink, after the neuron drawings Santiago Ramón y Cajal made in the 1890s.

Every note is a neuron. Notes you read stay in dark ink. Notes you neglect fade back to the pencil sketch underneath.

![The same plate as a dark glass negative](screenshots/hero-negative.jpg)

## Reading the plate

| On the plate | In your vault |
| --- | --- |
| A region of the brain | A folder. One folder that holds most of the vault is opened up a level. |
| Size of the cell body | Length of the note |
| Branches | Links coming in |
| Axons | Links going out, bundled along shared tracts |
| Darkness of a cell | How recently and how often you opened the note |
| Darkness of an axon | How often you moved between those two notes |

The same path always draws the same neuron, and the same vault always draws the same plate.

## Using it

Open it from the brain icon in the ribbon, or run **Open brain plate**. There is a sidebar version too.

- **Hover** a cell to light its links. Carmine arrows run in the direction of each link, as Cajal marked them.
- **Click** to open the note. Ctrl or Cmd click opens a new tab.
- **Scroll** to zoom from brain to region to single neuron, and drag to pan.
- **Active note** draws the current note and its neighbours on a plate of their own.
- **Fading** lists a few well-linked notes you have left alone. Click one to find it, double-click to open it.
- **Export** saves a 4500 x 3180 PNG with a title cartouche.

Keyboard: arrows move between notes, Enter opens, `+` and `-` zoom, `0` shows the whole brain, `/` searches, Shift with arrows pans, Escape steps back.

![Hovering a note lights its links across the brain](screenshots/signals-negative.jpg)
![Zoomed into one region, with note titles](screenshots/region.jpg)
![One note and its neighbours](screenshots/local.jpg)

## How the ink works

Opening a note adds ink, with less effect the darker it already is. Moving straight from one note to another that it links with adds ink to that axon. All of it halves every 30 days, or whatever half-life you choose.

Cajal cannot know what you read before you installed it. Until you open a note, its ink comes from the file's last modified date. If your files were all touched at once, by a sync or a git clone for example, the first plate will be evenly dark.

## Install

Cajal needs Obsidian 1.13 or later on desktop.

1. Download `main.js`, `manifest.json` and `styles.css` from the latest release.
2. Put them in `<your vault>/.obsidian/plugins/cajal/`.
3. Reload Obsidian and turn on Cajal under **Settings → Community plugins**.

## Privacy

Cajal makes no network requests. It reads Obsidian's index of paths, sizes, dates and links, and never opens the text of your notes. It never changes, moves or deletes a note. Your reading history stays in the plugin's own `data.json` in your vault, so if you sync or publish your `.obsidian` folder, that file goes with it. You can clear it in settings.

## Should you use this one?

There are several good brain and graph plugins, and most do more than Cajal.

- **[Brain Graph](https://github.com/HernanJr0/brain-graph)** also draws a brain, in 2D or 3D. It finds communities from links and saves its map, so positions hold steadier than they do here.
- **[Brain Atlas](https://github.com/colorpulse6/brain-atlas)**, **[Brainiac](https://github.com/lukejacobsen7/brainiac)** and **[Cerebra](https://github.com/jakecamaj/cerebra)** are glowing 3D brains you can spin.
- **Obsidian's own graph view** is better for filtering by tag or search query, and it works on mobile.

Choose Cajal if you want something calm enough to leave open, and a picture of what you are forgetting as well as what you have.

## Limits

- Desktop only for now. There is no pinch gesture.
- Adding or removing notes shifts their neighbours a little.
- Layout takes about 0.3 s at 2,000 notes and 0.7 s at 5,000, and Obsidian pauses for that long when the plate redraws.
- At 5,000 notes the whole-brain view is texture. Zoom in, or show one region.
- Tags and unresolved links are not drawn.

## Development

```
npm install
npm run build    # typecheck, bundle, fill release/
npm test         # memory, rename and delete, layout
npm run lint     # Obsidian's plugin rules
npm run demo     # then open demo/index.html
npm run shoot    # headless checks and screenshots
npm run smoke    # run the built plugin against a stand-in API
npm run bench    # frame times
```

`shoot` and `bench` need a Chromium: run `npx playwright-core install chromium-headless-shell`, or set `CHROMIUM_PATH`.

`src/core/` is the drawing and knows nothing about Obsidian. `demo/vault/` is an invented vault you can open in Obsidian to try the plugin safely. `tools/grow-brain.mjs` grew the folds.

![A vault of five notes](screenshots/vault-5.jpg)
![Five thousand notes as a glass negative](screenshots/vault-5000-negative.jpg)

## Licence

MIT. The embedded typeface is Old Standard, under the [SIL Open Font License 1.1](src/fonts/OFL.txt).
