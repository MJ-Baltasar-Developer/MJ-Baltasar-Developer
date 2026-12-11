import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { fontFace } from '../src/fonts.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const FAMILIES = {
  'Bungee': 'bungee.woff2',
  'Righteous': 'righteous.woff2',
  'Space Mono': 'space-mono.woff2',
  'Space Mono Bold': 'space-mono-bold.woff2',
  'Josefin Sans': 'josefin-sans.woff2',
  'Josefin Sans Bold': 'josefin-sans-bold.woff2',
};
// Characters the copy needs (see spec); every font file must contain all of them.
const CHARS = 'MJ BALTASAR·“”’—&/';

test('fontFace embeds each of the six families as base64 woff2 with the right bytes', () => {
  for (const [family, file] of Object.entries(FAMILIES)) {
    const css = fontFace(family);
    assert.ok(css.startsWith(`@font-face{font-family:'${family}'`), family);
    const m = /url\(data:font\/woff2;base64,([A-Za-z0-9+/=]+)\) format\('woff2'\)/.exec(css);
    assert.ok(m, `no embedded woff2 for ${family}`);
    const onDisk = readFileSync(path.join(root, 'assets', 'fonts', file));
    assert.ok(Buffer.from(m[1], 'base64').equals(onDisk), `bytes differ for ${family}`);
  }
});

test('fontFace with an unknown family throws', () => {
  assert.throws(() => fontFace('Comic Sans'), /unknown font/i);
});

const venvPython = path.join(root, '.venv', 'bin', 'python');
const PY = `
import json, sys
from fontTools.ttLib import TTFont
paths = json.loads(sys.argv[1])
chars = [chr(c) for c in json.loads(sys.argv[2])]
out = {}
for p in paths:
    cmap = TTFont(p).getBestCmap()
    out[p.rsplit('/', 1)[-1]] = [c for c in chars if ord(c) not in cmap]
print(json.dumps(out))
`;

test(
  'glyph coverage: every woff2 font contains every character the copy needs',
  { skip: existsSync(venvPython) ? false : 'skipped: .venv missing (create it with scripts/subset-fonts.sh)' },
  () => {
    const paths = Object.values(FAMILIES).map((f) => path.join(root, 'assets', 'fonts', f));
    const codes = [...CHARS].map((c) => c.codePointAt(0));
    const out = execFileSync(
      venvPython,
      ['-I', '-c', PY, JSON.stringify(paths), JSON.stringify(codes)],
      { encoding: 'utf8' },
    );
    const missing = JSON.parse(out);
    for (const file of Object.values(FAMILIES)) {
      assert.deepEqual(missing[file], [], `${file} lacks glyphs`);
    }
  },
);
