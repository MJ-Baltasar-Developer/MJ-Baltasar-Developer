import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const FONT_DIR = fileURLToPath(new URL('../assets/fonts/', import.meta.url));

const FILES = {
  'Bungee': 'bungee.woff2',
  'Righteous': 'righteous.woff2',
  'Space Mono': 'space-mono.woff2',
  'Space Mono Bold': 'space-mono-bold.woff2',
  'Josefin Sans': 'josefin-sans.woff2',
  'Josefin Sans Bold': 'josefin-sans-bold.woff2',
};

const cache = new Map();

// @font-face rule with the subset WOFF2 embedded as base64, so the SVG needs no external font.
export function fontFace(family) {
  if (!Object.hasOwn(FILES, family)) {
    throw new Error(`unknown font family: ${family}`);
  }
  if (!cache.has(family)) {
    const b64 = readFileSync(FONT_DIR + FILES[family]).toString('base64');
    cache.set(family, `@font-face{font-family:'${family}';src:url(data:font/woff2;base64,${b64}) format('woff2')}`);
  }
  return cache.get(family);
}
