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

// ---- Task 1 review fixes ------------------------------------------------

const flagged = (s, problem = 'hidden-first-frame') => checkSvg(s).includes(problem);
const bytes = (s) => new TextEncoder().encode(s).length;

test('esc leaves middle dot, curly quotes, apostrophe-like ’ and em dash unchanged', () => {
  assert.equal(esc('· “ ” ’ —'), '· “ ” ’ —');
});

test('wrapText returns [] for empty text', () => {
  assert.deepEqual(wrapText('', 10), []);
});

test('wrapText collapses repeated spaces', () => {
  assert.deepEqual(wrapText('a    b  c', 10), ['a b c']);
});

test('wrapText gives a long first word its own line', () => {
  assert.deepEqual(wrapText('verylongword a b', 5), ['verylongword', 'a b']);
});

test('wrapText gives a long last word its own line', () => {
  assert.deepEqual(wrapText('a b verylongword', 5), ['a b', 'verylongword']);
});

test('svgDoc emits exactly one <style> element', () => {
  const s = svgDoc({ width: 600, height: 100, title: 'T', fonts: ['Bungee', 'Josefin Sans'], css: '', body: '' });
  assert.equal(s.match(/<style\b/g).length, 1);
});

test('svgDoc emits one @font-face per requested family', () => {
  const s = svgDoc({ width: 600, height: 100, title: 'T', fonts: ['Bungee', 'Josefin Sans'], css: '', body: '' });
  assert.equal(s.match(/@font-face/g).length, 2);
  assert.ok(s.includes("font-family:'Bungee'"));
  assert.ok(s.includes("font-family:'Josefin Sans'"));
});

test('svgDoc carries the reduced-motion rule verbatim', () => {
  const s = svgDoc({ width: 600, height: 100, title: 'T', fonts: [], css: '', body: '' });
  assert.ok(s.includes('@media (prefers-reduced-motion: reduce) { * { animation: none !important; } }'));
});

test('svgDoc sets width, height and viewBox', () => {
  const s = svgDoc({ width: 600, height: 100, title: 'T', fonts: [], css: '', body: '' });
  assert.ok(s.includes('width="600"'));
  assert.ok(s.includes('height="100"'));
  assert.ok(s.includes('viewBox="0 0 600 100"'));
});

test('svgDoc with a data: font is not flagged as an external ref', () => {
  const s = svgDoc({ width: 600, height: 100, title: 'T', fonts: ['Bungee'], css: '', body: '<text x="1" y="5">hi</text>' });
  assert.ok(!checkSvg(s).includes('external-ref'), checkSvg(s).join(','));
});

test('checkSvg flags xlink:href to an external URL as external-ref', () => {
  assert.ok(flagged(wrap('<image xlink:href="https://x" width="1" height="1"/>'), 'external-ref'));
});

test('checkSvg flags the attribute form opacity="0" on a group holding text', () => {
  assert.ok(flagged(wrap('<g opacity="0"><text x="1" y="2">hi</text></g>')));
});

test('checkSvg does not flag opacity="0.5" on a group holding text', () => {
  assert.ok(!flagged(wrap('<g opacity="0.5"><text x="1" y="2">hi</text></g>')));
});

test('checkSvg flags from{opacity:0} applied to text', () => {
  const css = '@keyframes f{from{opacity:0}to{opacity:1}} .t{animation:f 1s}';
  assert.ok(flagged(wrap('<text class="t" x="1" y="2">hi</text>', { css })));
});

test('checkSvg flags a 0%,100% selector list that sets opacity:0', () => {
  const css = '@keyframes f{0%,100%{opacity:0}50%{opacity:1}} .t{animation:f 1s}';
  assert.ok(flagged(wrap('<text class="t" x="1" y="2">hi</text>', { css })));
});

test('checkSvg flags a hidden keyframes name set through animation-name:', () => {
  const css = '@keyframes f{0%{opacity:0}100%{opacity:1}} .t{animation-name:f;animation-duration:1s}';
  assert.ok(flagged(wrap('<text class="t" x="1" y="2">hi</text>', { css })));
});

test('checkSvg flags a hidden keyframes name applied through an inline style animation', () => {
  const css = '@keyframes f{0%{opacity:0}100%{opacity:1}}';
  assert.ok(flagged(wrap('<text style="animation:f 1s" x="1" y="2">hi</text>', { css })));
});

test('checkSvg flags a CSS opacity:0 rule whose selector matches text (case A)', () => {
  const css = '.line{opacity:0;animation:in .6s forwards} @keyframes in{to{opacity:1}}';
  assert.ok(flagged(wrap('<text class="line" x="1" y="2">hi</text>', { css })));
});

test('checkSvg flags a CSS opacity:0 rule whose selector matches a group holding text (case A)', () => {
  const css = '.line{opacity:0;animation:in .6s forwards} @keyframes in{to{opacity:1}}';
  assert.ok(flagged(wrap('<g class="line"><text x="1" y="2">hi</text></g>', { css })));
});

test('checkSvg does not flag a CSS opacity:0 rule on a shape with no text (case A)', () => {
  const css = '.dot{opacity:0}';
  const body = '<rect class="dot" width="5" height="5"/><text x="1" y="50">hi</text>';
  assert.ok(!flagged(wrap(body, { css })));
});

test('checkSvg does not flag a CSS opacity:0.5 rule on text (case A)', () => {
  const css = '.line{opacity:0.5}';
  assert.ok(!flagged(wrap('<text class="line" x="1" y="2">hi</text>', { css })));
});

test('checkSvg strips CSS comments so a keyframe with a leading comment is still found (case B)', () => {
  const css = '@keyframes f{/*c*/ 0%{opacity:0}} .t{animation:f 1s}';
  assert.ok(flagged(wrap('<text class="t" x="1" y="2">hi</text>', { css })));
});

test('checkSvg ignores a commented-out opacity:0 rule (case B)', () => {
  const css = '/* .t{opacity:0} */';
  assert.ok(!flagged(wrap('<text class="t" x="1" y="2">hi</text>', { css })));
});

test('checkSvg flags a SMIL opacity animate with values="0;1" on text (case C)', () => {
  const body = '<text x="1" y="2">hi<animate attributeName="opacity" values="0;1" dur="1s"/></text>';
  assert.ok(flagged(wrap(body)));
});

test('checkSvg flags a SMIL opacity animate with values="0.0;1" on text (case C)', () => {
  const body = '<text x="1" y="2">hi<animate attributeName="opacity" values="0.0;1" dur="1s"/></text>';
  assert.ok(flagged(wrap(body)));
});

test('checkSvg flags a SMIL opacity animate with from="0" on text (case C)', () => {
  const body = '<text x="1" y="2">hi<animate attributeName="opacity" from="0" to="1" dur="1s"/></text>';
  assert.ok(flagged(wrap(body)));
});

test('checkSvg flags a SMIL opacity animate with from="0" on a group that contains text (case C)', () => {
  const body = '<g><text x="1" y="2">hi</text><animate attributeName="opacity" from="0" to="1" dur="1s"/></g>';
  assert.ok(flagged(wrap(body)));
});

test('checkSvg does not flag a SMIL opacity animate with values="1;0" (case C)', () => {
  const body = '<text x="1" y="2">hi<animate attributeName="opacity" values="1;0" dur="1s"/></text>';
  assert.ok(!flagged(wrap(body)));
});

test('checkSvg does not flag a SMIL values="0;1" animate on a rect with no text (case C)', () => {
  const body = '<rect width="5" height="5"><animate attributeName="opacity" values="0;1" dur="1s"/></rect><text x="1" y="50">hi</text>';
  assert.ok(!flagged(wrap(body)));
});

test('checkSvg requires the reduced-motion rule, not just the phrase (case D)', () => {
  const problems = checkSvg(wrap('<text x="1" y="5">hi</text>', { rm: false, css: '/* prefers-reduced-motion */' }));
  assert.ok(problems.includes('no-reduced-motion'));
});

test('checkSvg accepts a reduced-motion rule that sets animation:none (case D)', () => {
  const css = '@media (prefers-reduced-motion: reduce){.a{animation:none}}';
  const problems = checkSvg(wrap('<text x="1" y="5">hi</text>', { rm: false, css }));
  assert.ok(!problems.includes('no-reduced-motion'));
});

test('checkSvg measures too-big in bytes: 60000 em dashes (180000 bytes) is too-big', () => {
  assert.ok(flagged(wrap('<text x="1" y="2">' + '—'.repeat(60000) + '</text>'), 'too-big'));
});

test('checkSvg does not flag a document of exactly 150000 bytes as too-big', () => {
  const head = wrap('<text x="1" y="5">hi</text><!--');
  const pad = 150000 - bytes(head + '-->');
  const s = head + 'a'.repeat(pad) + '-->';
  assert.equal(bytes(s), 150000);
  assert.ok(!flagged(s, 'too-big'));
});
