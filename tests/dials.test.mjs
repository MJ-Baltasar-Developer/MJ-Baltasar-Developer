import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderDials, fullScale, restAngle } from '../src/dials.mjs';
import { checkSvg } from '../src/svg.mjs';

const bytes = (s) => new TextEncoder().encode(s).length;
const unesc = (s) =>
  s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const textEls = (svg) =>
  [...svg.matchAll(/<text\b([^>]*)>([\s\S]*?)<\/text>/g)].map((m) => ({
    attrs: m[1],
    cls: /class="([^"]+)"/.exec(m[1])?.[1].split(/\s+/) ?? [],
    text: unesc(m[2].replace(/<[^>]+>/g, '')),
  }));
const css = (svg) => svg.match(/<style>([\s\S]*?)<\/style>/)[1];
const faces = (svg) => [...svg.matchAll(/font-family:'([^']+)';src/g)].map((m) => m[1]);
const needleAngles = (svg) =>
  [...svg.matchAll(/class="needle" style="transform:rotate\((-?[\d.]+)deg\)/g)].map((m) => Number(m[1]));

// Bungee digit advances per 1000 em, read with fontTools from assets/fonts/bungee.woff2
const BUNGEE_DIGIT = [727, 601, 639, 637, 709, 647, 693, 627, 711, 693];

const CELL_CX = [150, 450, 750];
const BEZEL_R = 56;

const stats = { projects: 4, releases: 7, languages: 9 };
const svg = renderDials(stats);

test('plan test: shows 4, 7, 9 and the three labels, and passes checkSvg', () => {
  const texts = textEls(svg).map((t) => t.text);
  for (const t of ['4', '7', '9', 'PUBLIC PROJECTS', 'RELEASES SHIPPED', 'LANGUAGES']) {
    assert.ok(texts.includes(t), `missing text ${t}`);
  }
  assert.deepEqual(checkSvg(svg), []);
});

test('900 x 170, under 150 KB, only the fonts it uses', () => {
  assert.match(svg, /viewBox="0 0 900 170"/);
  assert.ok(bytes(svg) < 150000, `${bytes(svg)} bytes`);
  assert.deepEqual(faces(svg).sort(), ['Bungee', 'Space Mono']);
  assert.ok(!/Righteous|Josefin|Space Mono Bold/.test(css(svg).replace(/base64,[^)]*/g, '')));
});

test('numbers are Bungee orange and big, labels are Space Mono sky and at least 18', () => {
  const nums = textEls(svg).filter((t) => t.cls.includes('num'));
  assert.deepEqual(nums.map((t) => t.text), ['4', '7', '9']);
  for (const n of nums) assert.ok(Number(/font-size="(\d+)"/.exec(n.attrs)[1]) >= 48, 'number size');
  assert.match(css(svg), /\.num\{font-family:'Bungee';fill:#e8712b\}/);
  const lab = /\.lab\{([^}]*)\}/.exec(css(svg))[1];
  assert.match(lab, /font-family:'Space Mono'/);
  assert.match(lab, /fill:#9fd3e0/);
  assert.ok(Number(/font-size:(\d+)px/.exec(lab)[1]) >= 18);
  assert.equal(textEls(svg).filter((t) => t.cls.includes('lab')).length, 3);
});

test('every number fits its zone, including 3 and 4 digits', () => {
  for (const v of [0, 8, 88, 888, 8888]) {
    const out = renderDials({ projects: v, releases: v, languages: v });
    const size = Number(/class="num"[^>]*font-size="(\d+)"/.exec(out)[1]);
    const em = [...String(v)].reduce((sum, d) => sum + BUNGEE_DIGIT[Number(d)], 0) / 1000;
    assert.ok(size * em <= 124, `${v} at size ${size} is ${size * em} wide`);
    assert.deepEqual(checkSvg(out), []);
  }
});

test('input validation throws on missing, negative, fractional and non-number values', () => {
  const bad = [
    undefined, null, -1, 1.5, NaN, Infinity, -Infinity, '4', 2 ** 60, {}, [],
    true, 5n, Number.MAX_SAFE_INTEGER + 1,
  ];
  for (const key of Object.keys(stats)) {
    const msg = /must be a non-negative integer/;
    assert.throws(() => renderDials({ ...stats, [key]: undefined }), { name: 'TypeError', message: msg }, `${key} missing`);
    for (const v of bad) {
      assert.throws(() => renderDials({ ...stats, [key]: v }), { name: 'TypeError', message: msg }, `${key}=${String(v)}`);
    }
    const absent = { ...stats };
    delete absent[key];
    assert.throws(() => renderDials(absent), { name: 'TypeError', message: msg }, `${key} absent`);
  }
  for (const input of [undefined, null, 5, 'x']) assert.throws(() => renderDials(input), TypeError);
  assert.doesNotThrow(() => renderDials({ projects: 0, releases: 0, languages: 0 }));
});

test('-0 is accepted as 0: it shows "0" and rests at the start of the arc', () => {
  const out = renderDials({ projects: -0, releases: -0, languages: -0 });
  assert.deepEqual(textEls(out).filter((t) => t.cls.includes('num')).map((t) => t.text), ['0', '0', '0']);
  assert.deepEqual(needleAngles(out), [-135, -135, -135]);
  assert.match(out, /<desc>[^<]* 0 public projects, 0 releases shipped, 0 languages/);
  assert.deepEqual(checkSvg(out), []);
});

test('a count too long to show at 24px or more is refused with a RangeError (not shrunk to nothing)', () => {
  const max = Number.MAX_SAFE_INTEGER;
  for (const key of Object.keys(stats)) {
    assert.throws(() => renderDials({ ...stats, [key]: max }), RangeError, `${key}=${max}`);
  }
  // the boundary: seven of the widest digit still fit at 24 or more, eight do not
  const seven = renderDials({ projects: 8888888, releases: 8888888, languages: 8888888 });
  for (const m of seven.matchAll(/class="num"[^>]*font-size="(\d+)"/g)) assert.ok(Number(m[1]) >= 24);
  assert.throws(() => renderDials({ ...stats, projects: 88888888 }), RangeError);
});

test('a large value keeps the needle inside its arc', () => {
  for (const v of [0, 1, 10, 11, 20, 21, 99, 250, 5000]) {
    const out = renderDials({ projects: v, releases: v, languages: v });
    const angles = needleAngles(out);
    assert.equal(angles.length, 3);
    for (const a of angles) assert.ok(a >= -135 && a <= 135, `${v}: needle at ${a}`);
    for (const min of [10, 20]) assert.ok(fullScale(v, min) >= v && fullScale(v, min) >= min);
    assert.ok(restAngle(v, 10) <= 135);
  }
  const big = renderDials({ projects: 250, releases: 250, languages: 250 });
  assert.ok(textEls(big).some((t) => t.text === '250'), 'actual number still shown');
  assert.ok(needleAngles(big)[0] > -135, 'needle moved off zero');
});

test('needle angle follows the value: zero rests at the start, full scale at the end', () => {
  assert.deepEqual(needleAngles(renderDials({ projects: 0, releases: 0, languages: 0 })), [-135, -135, -135]);
  assert.deepEqual(needleAngles(renderDials({ projects: 10, releases: 10, languages: 10 })), [135, 135, 135]);
  assert.deepEqual(needleAngles(renderDials({ projects: 10, releases: 20, languages: 10 })), [135, 135, 135]);
});

test('the real numbers 5 / 5 / 8 read up / up / four-fifths (releases scale starts at 10, not 20)', () => {
  const [a, b, c] = needleAngles(renderDials({ projects: 5, releases: 5, languages: 8 }));
  assert.equal(a, 0); // 5 of 10
  assert.equal(b, 0); // 5 of 10
  assert.equal(c, 81); // 8 of 10: -135 + 270 * 0.8
});

test('the edge scales 50 and 100 put the needle at exactly 135 degrees', () => {
  for (const v of [50, 100]) {
    assert.equal(fullScale(v, 10), v, `scale for ${v}`);
    assert.equal(restAngle(v, 10), 135);
    assert.deepEqual(needleAngles(renderDials({ projects: v, releases: v, languages: v })), [135, 135, 135], `${v}`);
  }
  // one past an edge jumps to the next 1-2-5 step and the needle falls back
  assert.equal(fullScale(11, 10), 20);
  assert.equal(fullScale(51, 10), 100);
  assert.equal(fullScale(101, 10), 200);
  assert.equal(fullScale(5, 10), 10);
  assert.equal(fullScale(0, 10), 10);
});

test('the resting rotation is the needle\'s own style; the keyframes only say where it starts', () => {
  const style = css(svg);
  const kfMatch = /@keyframes sweep\{([\s\S]*)\}\s*$/m.exec(style);
  assert.ok(kfMatch, 'keyframes found');
  const kf = kfMatch[1];
  assert.ok(kf.trim().length > 0, 'keyframes not empty');
  assert.match(kf, /from\{transform:rotate\(-135deg\)\}/);
  assert.ok(!/\bto\b|\d+%/.test(kf), 'no end keyframe: the end is the resting rotation');
  assert.match(style, /\.needle\{[^}]*\bbackwards\b/);
  assert.ok(!/infinite/.test(style), 'sweeps once');
  assert.ok(!/<animate/.test(svg), 'no SMIL');
  assert.match(svg, /prefers-reduced-motion: reduce\) \{ \* \{ animation: none !important; \} \}/);
});

test('the keyframes do not hide any text: nothing animates opacity and text is never animated', () => {
  assert.ok(!/opacity\s*:\s*0(?![\d.])/.test(css(svg)));
  const kf = [...css(svg).matchAll(/@keyframes[^{]+\{([\s\S]*?\}\s*)\}/g)].map((m) => m[1]).join('\n');
  assert.ok(kf.trim().length > 0, 'keyframes captured');
  assert.ok(!/opacity|visibility|display/.test(kf));
  for (const t of svg.match(/<text\b[^>]*>/g)) assert.ok(!/style=|animation/.test(t), t);
  assert.ok(!/<g[^>]*class="(?:num|lab)/.test(svg));
  assert.deepEqual(checkSvg(svg), []);
});

test('well-formed XML: tags balance, <text> holds no raw & or <, and the fixed labels appear literally', () => {
  const opens = (svg.match(/<(?!\/|!|\?)[a-zA-Z][^>]*[^/]>/g) ?? []).length;
  const closes = (svg.match(/<\/[a-zA-Z]+>/g) ?? []).length;
  assert.equal(opens, closes);
  assert.ok(!/&(?!amp;|lt;|gt;|quot;|apos;)/.test(svg.replace(/base64,[^)]*/g, '')));
  const rawInner = [...svg.matchAll(/<text\b[^>]*>([\s\S]*?)<\/text>/g)].map((m) => m[1]);
  assert.equal(rawInner.length, 6);
  for (const inner of rawInner) assert.ok(!/[<&]/.test(inner), `raw & or < inside <text>: ${inner}`);
  for (const label of ['PUBLIC PROJECTS', 'RELEASES SHIPPED', 'LANGUAGES']) {
    assert.ok(svg.includes(`>${label}</text>`), `label ${label} appears literally`);
  }
  assert.match(svg, /role="img"/);
  assert.match(svg, /<title>[^<]+<\/title>/);
  assert.match(svg, /<desc>[^<]*4 public projects, 7 releases shipped, 9 languages/);
});

// ---- layout ----

const numEls = (out) =>
  [...out.matchAll(/<text class="num" x="([\d.]+)"[^>]*font-size="(\d+)"[^>]*>(\d+)<\/text>/g)].map((m) => ({
    end: Number(m[1]),
    size: Number(m[2]),
    text: m[3],
  }));
const gaugeXs = (out) => [...out.matchAll(/class="gauge" transform="translate\(([\d.]+) /g)].map((m) => Number(m[1]));
const labelXs = (out) => [...out.matchAll(/<text class="lab" x="([\d.]+)"/g)].map((m) => Number(m[1]));

test('each number + gap + gauge group is centred on its cell, over the centred label', () => {
  const cases = [
    { projects: 5, releases: 5, languages: 8 },
    { projects: 0, releases: 11, languages: 888 },
    { projects: 1234, releases: 7, languages: 25 },
    stats,
  ];
  for (const c of cases) {
    const out = renderDials(c);
    const nums = numEls(out);
    const gx = gaugeXs(out);
    const lx = labelXs(out);
    assert.equal(nums.length, 3);
    assert.equal(gx.length, 3);
    CELL_CX.forEach((cx, i) => {
      const em = [...nums[i].text].reduce((sum, d) => sum + BUNGEE_DIGIT[Number(d)], 0) / 1000;
      const left = nums[i].end - nums[i].size * em; // the number's left edge
      const right = gx[i] + BEZEL_R; // the gauge's right edge
      assert.ok(Math.abs((left + right) / 2 - cx) < 0.1, `${JSON.stringify(c)} cell ${i}: group centre ${(left + right) / 2}, cell ${cx}`);
      assert.ok(gx[i] - BEZEL_R > nums[i].end, 'the gauge does not overlap its number');
      assert.ok(Math.abs(lx[i] - cx) <= 1, `label x ${lx[i]} over cell ${cx}`);
    });
  }
});

test('the needle pivots on its own origin and the last two ticks are mustard, not red', () => {
  assert.match(css(svg), /\.needle\{[^}]*transform-origin:0 0[;}]/);
  const ticks = [...svg.matchAll(/<line class="tick"[^>]*stroke="(#[0-9a-f]{6})"/g)].map((m) => m[1]);
  assert.equal(ticks.length, 33); // 11 per gauge
  for (let g = 0; g < 3; g++) {
    const t = ticks.slice(g * 11, g * 11 + 11);
    assert.deepEqual(t.slice(0, 9), Array(9).fill('#0f1b2d'));
    assert.deepEqual(t.slice(9), ['#e0b23c', '#e0b23c']);
  }
});

// ---- label fit, measured with the real Space Mono (skipped without the venv, like the other font tests) ----

const root = fileURLToPath(new URL('..', import.meta.url));
const venvPython = path.join(root, '.venv', 'bin', 'python');
const PY = `
import json, sys
from fontTools.ttLib import TTFont
f = TTFont(sys.argv[1])
hm = f['hmtx']
print(json.dumps({'upem': f['head'].unitsPerEm, 'adv': {str(cp): hm[g][0] for cp, g in f.getBestCmap().items()}}))
`;

test(
  'every label fits its 270-wide cell at its real Space Mono width, letter-spacing included',
  { skip: existsSync(venvPython) ? false : 'skipped: .venv missing (create it with scripts/subset-fonts.sh)' },
  () => {
    const m = JSON.parse(
      execFileSync(venvPython, ['-I', '-c', PY, path.join(root, 'assets', 'fonts', 'space-mono.woff2')], { encoding: 'utf8' }),
    );
    const lab = /\.lab\{([^}]*)\}/.exec(css(svg))[1];
    const size = Number(/font-size:([\d.]+)px/.exec(lab)[1]);
    const spacing = Number(/letter-spacing:([\d.]+)px/.exec(lab)[1]);
    assert.equal(size, 22);
    for (const label of ['PUBLIC PROJECTS', 'RELEASES SHIPPED', 'LANGUAGES']) {
      let units = 0;
      for (const ch of label) {
        const adv = m.adv[String(ch.codePointAt(0))];
        assert.ok(adv !== undefined, `Space Mono has no glyph for ${ch}`);
        units += adv;
      }
      const width = (units * size) / m.upem + spacing * label.length;
      assert.ok(width <= 270, `${label} is ${width} wide at ${size}px`);
    }
  },
);
