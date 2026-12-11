// Dev check, not part of the build: renders README.md roughly the way GitHub does (dark and light,
// 900 and 360 px wide) and takes still frames of every SVG with reduced motion on.
// Usage: node scripts/shoot.mjs [outDir]   (default: <tmp>/profile-shots)
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { marked } from 'marked';
import { chromium } from 'playwright-core';

const root = fileURLToPath(new URL('..', import.meta.url));
const outDir = path.resolve(process.argv[2] ?? path.join(os.tmpdir(), 'profile-shots'));
const assetsDir = path.join(root, 'assets');
const WIDTHS = [900, 360];
const THEMES = {
  dark: { bg: '#0d1117', fg: '#e6edf3' },
  light: { bg: '#ffffff', fg: '#1f2328' },
};
// Let the CSS and SMIL animations run for a moment before each shot.
const SETTLE_MS = 1500;

const pageHtml = (body, { bg, fg }) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<base href="${pathToFileURL(root).href}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
html, body { margin: 0; background: ${bg}; color: ${fg}; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif; font-size: 16px; line-height: 1.5; }
.markdown-body { box-sizing: border-box; max-width: 830px; margin: 0 auto; padding: 16px; }
p { margin: 0 0 16px; }
img { max-width: 100%; height: auto; }
a { color: #2f81f7; }
</style>
</head>
<body>
<main class="markdown-body">
${body}
</main>
</body>
</html>
`;

const browser = await chromium.launch({ channel: 'msedge' });
const written = [];
try {
  await mkdir(outDir, { recursive: true });
  const markdown = await readFile(path.join(root, 'README.md'), 'utf8');
  const body = await marked.parse(markdown);

  for (const [theme, colours] of Object.entries(THEMES)) {
    const htmlPath = path.join(outDir, `readme-${theme}.html`);
    await writeFile(htmlPath, pageHtml(body, colours), 'utf8');
    for (const width of WIDTHS) {
      const page = await browser.newPage({ viewport: { width, height: 800 } });
      await page.goto(pathToFileURL(htmlPath).href, { waitUntil: 'load' });
      await page.waitForTimeout(SETTLE_MS);
      // fullPage screenshots can drop SVG text, so size the viewport to the whole page instead.
      const height = await page.evaluate(() => document.documentElement.scrollHeight);
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(SETTLE_MS);
      const file = path.join(outDir, `${theme}-${width}.png`);
      await page.screenshot({ path: file });
      await page.close();
      written.push(file);
    }
  }

  // Still frames: each SVG on its own, with reduced motion on (this reaches SVGs opened directly,
  // not SVGs inside an <img>).
  const stillDir = path.join(outDir, 'still');
  await mkdir(stillDir, { recursive: true });
  for (const name of (await readdir(assetsDir)).filter((f) => f.endsWith('.svg')).sort()) {
    const svgPath = path.join(assetsDir, name);
    const svg = await readFile(svgPath, 'utf8');
    const [, w, h] = /viewBox="0 0 (\d+) (\d+)"/.exec(svg).map(Number);
    const context = await browser.newContext({
      viewport: { width: w, height: h },
      reducedMotion: 'reduce',
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();
    await page.goto(pathToFileURL(svgPath).href, { waitUntil: 'load' });
    await page.waitForTimeout(SETTLE_MS);
    const file = path.join(stillDir, `${name.replace(/\.svg$/, '')}.png`);
    await page.screenshot({ path: file });
    await context.close();
    written.push(file);
  }
} finally {
  await browser.close();
}

for (const file of written) console.log(file);
