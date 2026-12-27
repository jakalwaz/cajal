// node tools/shot.mjs <out.png> "<query>" [width] [height] [script run in the page]
import { fileURLToPath } from 'node:url';
import { launch } from './browser.mjs';
const [out, query = '', w = 1440, h = 900, script] = process.argv.slice(2);
const browser = await launch(), page = await browser.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1.5 });
page.on('console', m => console.log(m.type(), m.text())); page.on('pageerror', e => console.log('ERROR', e.message));
await page.goto(`file:///${fileURLToPath(new URL('../demo/index.html', import.meta.url)).replaceAll('\\', '/')}?${query}`);
const idle = () => page.waitForFunction(() => window.cajal && !window.cajal.panel.stage.busy, null, { timeout: 60000 });
await page.waitForTimeout(300); await idle();
if (script) { await page.evaluate(script); await page.waitForTimeout(700); await idle(); }
await page.screenshot({ path: out }); await browser.close();
