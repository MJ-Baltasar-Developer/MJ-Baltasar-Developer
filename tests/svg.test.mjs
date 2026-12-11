import { test } from 'node:test';
import assert from 'node:assert/strict';
import { esc, wrapText, svgDoc, checkSvg } from '../src/svg.mjs';

const RM = '@media (prefers-reduced-motion: reduce) { * { animation: none !important; } }';

// A minimal svg wrapper; flags let each test drop one required piece.
const wrap = (body, { title = 'T', css = '', rm = true } = {}) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 100" role="img">` +
  (title ? `<title>${title}</title>` : '') +
  `<style>${rm ? RM : ''}${css}</style>${body}</svg>`;

test('esc escapes & < > " and apostrophes', () => {
  assert.equal(esc('A & "B"'), 'A &amp; &quot;B&quot;');
  assert.equal(esc(`it's <b>`), 'it&apos;s &lt;b&gt;');
});

test('wrapText wraps greedily without splitting words', () => {
  assert.deepEqual(wrapText('one two three four', 9), ['one two', 'three', 'four']);
});

test('wrapText puts a word longer than maxChars on its own line', () => {
  assert.deepEqual(wrapText('a verylongword b', 5), ['a', 'verylongword', 'b']);
});

test('svgDoc output passes checkSvg and carries the reduced-motion rule', () => {
  const s = svgDoc({
    width: 600,
    height: 100,
    title: 'T & "x"',
    fonts: ['Bungee', 'Josefin Sans'],
    css: '',
    body: '<text x="10" y="50">hi</text>',
  });
  assert.deepEqual(checkSvg(s), []);
  assert.match(s, /prefers-reduced-motion/);
  assert.match(s, /role="img"/);
  assert.match(s, /viewBox="0 0 600 100"/);
});

test('svgDoc escapes the title', () => {
  const s = svgDoc({ width: 10, height: 10, title: 'T & "x"', fonts: [], css: '', body: '' });
  assert.match(s, /<title>T &amp; &quot;x&quot;<\/title>/);
});

test('svgDoc includes desc when given and escapes it', () => {
  const s = svgDoc({ width: 10, height: 10, title: 'T', desc: 'a < b', fonts: [], css: '', body: '' });
  assert.match(s, /<desc>a &lt; b<\/desc>/);
});

test('checkSvg flags script', () => {
  assert.ok(checkSvg('<svg><script/></svg>').includes('script'));
});

test('checkSvg flags foreignObject', () => {
  assert.ok(checkSvg(wrap('<foreignObject></foreignObject>')).includes('foreignObject'));
});

test('checkSvg flags an external href on an image', () => {
  assert.ok(checkSvg(wrap('<image href="https://x" width="1" height="1"/>')).includes('external-ref'));
});

test('checkSvg flags a url(http...) in CSS', () => {
  assert.ok(checkSvg(wrap('<rect width="1" height="1"/>', { css: '.a{fill:url(https://x/y.svg#z)}' })).includes('external-ref'));
});

test('checkSvg flags @import', () => {
  assert.ok(checkSvg(wrap('<rect width="1" height="1"/>', { css: '@import "https://x/f.css";' })).includes('external-ref'));
});

test('checkSvg does not flag href="#id"', () => {
  const problems = checkSvg(wrap('<defs><circle id="dot" r="2"/></defs><use href="#dot"/>'));
  assert.ok(!problems.includes('external-ref'), problems.join(','));
});

test('checkSvg flags a static opacity:0 group that contains text', () => {
  assert.ok(checkSvg(wrap('<g style="opacity:0"><text x="1" y="2">hi</text></g>')).includes('hidden-first-frame'));
});

test('checkSvg does not flag fill-opacity:0 on text as an opacity problem', () => {
  // fill-opacity is not the first-frame opacity rule; only opacity itself counts
  assert.ok(!checkSvg(wrap('<text x="1" y="2" style="fill-opacity:0">hi</text>')).includes('hidden-first-frame'));
});

test('checkSvg flags a keyframes rule that starts at opacity 0 when applied to a text group', () => {
  const css = '@keyframes fade{0%{opacity:0}100%{opacity:1}} .line{animation:fade 1s}';
  const body = '<g class="line"><text x="1" y="2">hi</text></g>';
  assert.ok(checkSvg(wrap(body, { css })).includes('hidden-first-frame'));
});

test('checkSvg does not flag a keyframes rule that starts at opacity 0 when applied to a shape with no text', () => {
  const css = '@keyframes fade{0%{opacity:0}100%{opacity:1}} .dot{animation:fade 1s}';
  const body = '<g class="dot"><rect width="5" height="5"/></g><text x="1" y="50">hi</text>';
  assert.ok(!checkSvg(wrap(body, { css })).includes('hidden-first-frame'));
});

test('checkSvg does not flag a keyframes rule that starts visible', () => {
  const css = '@keyframes rise{from{opacity:1}to{opacity:1}} .line{animation:rise 1s}';
  const body = '<g class="line"><text x="1" y="2">hi</text></g>';
  assert.ok(!checkSvg(wrap(body, { css })).includes('hidden-first-frame'));
});

test('checkSvg flags a file over 150000 bytes as too-big', () => {
  const s = wrap('<text x="1" y="2">' + 'a'.repeat(150001) + '</text>');
  assert.ok(checkSvg(s).includes('too-big'));
});

test('checkSvg flags a missing title as no-title', () => {
  const problems = checkSvg(wrap('<text x="1" y="5">hi</text>', { title: '' }));
  assert.ok(problems.includes('no-title'));
  assert.ok(!problems.includes('no-reduced-motion'));
});

test('checkSvg flags a missing reduced-motion rule as no-reduced-motion', () => {
  const problems = checkSvg(wrap('<text x="1" y="5">hi</text>', { rm: false }));
  assert.ok(problems.includes('no-reduced-motion'));
  assert.ok(!problems.includes('no-title'));
});
