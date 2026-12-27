// Launches headless Chromium: the build Playwright expects, else any already installed, else $CHROMIUM_PATH.
import { existsSync, globSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

export async function launch(args = []) {
	const cache = process.env.PLAYWRIGHT_BROWSERS_PATH ?? join(homedir(), { win32: 'AppData/Local/ms-playwright', darwin: 'Library/Caches/ms-playwright' }[process.platform] ?? '.cache/ms-playwright');
	const found = existsSync(chromium.executablePath()) ? undefined
		: globSync('chromium_headless_shell-*/*/{chrome-headless-shell,headless_shell}{,.exe}', { cwd: cache }).sort().map(p => join(cache, p)).pop();
	return chromium.launch({ args, executablePath: process.env.CHROMIUM_PATH ?? found });
}
