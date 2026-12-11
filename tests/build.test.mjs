import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { build } from '../scripts/build.mjs';
import { content } from '../src/content.mjs';
import { checkSvg } from '../src/svg.mjs';
import { venvPython } from './venv.mjs';
import { forbiddenPattern } from './forbidden.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (rel) => readFileSync(path.join(root, rel), 'utf8');

// Every block build() writes. dials.svg is not in this list: the daily job owns it.
const LISTED = [
  'header.svg',
  'pitch.svg',
  'pill-open.svg',
  'pill-email.svg',
  'pill-linkedin.svg',
  'pill-portfolio.svg',
  'programme-title.svg',
  'slot-dagui.svg',
  'slot-agentcompgui.svg',
  'slot-moss-run.svg',
  'slot-moss-run-play.svg',
  'slot-kaioken-ag.svg',
  'toolbox.svg',
  'signoff.svg',
];

// Same escaping as the README alt text: & < " only.
const attr = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&');

const readme = read('README.md');
const imgTag = (file) => {
  const m = new RegExp(`<img\\s[^>]*src="assets/${escapeRe(file)}"[^>]*>`).exec(readme);
  assert.ok(m, `README has no <img> for ${file}`);
  return m[0];
};
const altOf = (file) => /\balt="([^"]*)"/.exec(imgTag(file))[1];

let built;
before(async () => {
  built = await build();
});

test('build writes every listed file, and each one passes checkSvg and the size limit', () => {
  assert.deepEqual(built.map((p) => path.basename(p)).sort(), [...LISTED].sort());
  for (const name of LISTED) {
    const file = path.join(root, 'assets', name);
    assert.ok(existsSync(file), `missing ${name}`);
    const svg = readFileSync(file, 'utf8');
    assert.deepEqual(checkSvg(svg), [], name);
    assert.ok(Buffer.byteLength(svg, 'utf8') < 150000, `${name} is too big`);
  }
});

test('every built SVG is well-formed XML (parsed by Python minidom)', (t) => {
  if (!existsSync(venvPython)) {
    t.skip('skipped: .venv missing (create it with scripts/subset-fonts.sh)');
    return;
  }
  const paths = LISTED.map((n) => path.join(root, 'assets', n));
  execFileSync(
    venvPython,
    ['-I', '-c', 'import sys,xml.dom.minidom as m; [m.parse(p) for p in sys.argv[1:]]', ...paths],
    { encoding: 'utf8' },
  );
});

test('README references every listed asset except pill-portfolio.svg, plus dials.svg', () => {
  for (const name of LISTED) {
    if (name === 'pill-portfolio.svg') continue;
    assert.ok(readme.includes(`assets/${name}`), `README lacks assets/${name}`);
  }
  assert.ok(readme.includes('assets/dials.svg'));
});

test('README contains content.aiLine verbatim', () => {
  assert.ok(readme.includes(content.aiLine));
});

test('the email address appears only inside mailto: hrefs, and in no SVG under assets/', () => {
  const address = content.links.email.replace(/^mailto:/, '');
  const withoutMailto = readme.replace(/href="mailto:[^"]*"/g, '');
  assert.ok(!withoutMailto.includes(address), 'address outside a mailto: href');
  assert.ok(readme.includes(`href="${content.links.email}"`));
  const svgs = readdirSync(path.join(root, 'assets')).filter((f) => f.endsWith('.svg'));
  for (const name of svgs) {
    assert.ok(!readFileSync(path.join(root, 'assets', name), 'utf8').includes(address), `${name} contains the address`);
  }
});

test('every slot description appears in its image alt text, with its extras', () => {
  for (const slot of content.slots) {
    const alt = altOf(`slot-${slot.slug}.svg`);
    assert.ok(alt.includes(attr(slot.desc)), `${slot.name}: desc missing from alt`);
    for (const x of slot.extras) {
      assert.ok(alt.includes(attr(`${x.label}: ${x.text}`)), `${slot.name}: extra "${x.label}" missing from alt`);
    }
    assert.ok(alt.startsWith(slot.name), `${slot.name}: alt does not start with the name`);
  }
});

test('the toolbox alt text names every group and every item', () => {
  const alt = altOf('toolbox.svg');
  for (const { group, items } of content.toolbox) {
    assert.ok(alt.includes(attr(`${group}: ${items.join(', ')}`)), group);
  }
});

test('README links each slot image to its repo, the play strip to the play URL, and the pills to their targets', () => {
  for (const slot of content.slots) {
    assert.ok(readme.includes(`<a href="${slot.repo}"><img src="assets/slot-${slot.slug}.svg"`), `${slot.name}: wrong link`);
  }
  const play = content.slots.find((s) => s.play).play;
  assert.ok(readme.includes(`<a href="${play}"><img src="assets/slot-moss-run-play.svg"`), 'play strip not linked to play URL');
  assert.ok(readme.includes(`<a href="${content.links.email}"><img src="assets/pill-email.svg"`), 'email pill not linked');
  assert.ok(readme.includes(`<a href="${content.links.linkedin}"><img src="assets/pill-linkedin.svg"`), 'linkedin pill not linked');
  const openAt = readme.indexOf('<img src="assets/pill-open.svg"');
  assert.ok(openAt >= 0, 'no pill-open img');
  assert.ok(!/<a href="[^"]*">\s*$/.test(readme.slice(0, openAt)), 'pill-open is linked but should not be');
});

test('every README <img> has a non-empty alt, the pitch alt is content.pitch, and the pills sit in two natural-size rows', () => {
  const tags = readme.match(/<img\s[^>]*>/g) ?? [];
  assert.ok(tags.length > 0);
  for (const tag of tags) {
    const m = /\balt="([^"]*)"/.exec(tag);
    assert.ok(m && m[1].trim() !== '', `no alt: ${tag}`);
  }
  assert.equal(altOf('pitch.svg'), attr(content.pitch));
  // Pills stay at natural size (shrinking them to fit one phone row made them tiny on desktop).
  // Two deliberate rows instead: the status pill, a <br>, then the two contact pills together.
  for (const pill of ['pill-open.svg', 'pill-email.svg', 'pill-linkedin.svg']) {
    assert.doesNotMatch(imgTag(pill), /\s(width|height)=/, `${pill} should be natural size`);
  }
  const row = readme.slice(readme.indexOf('pill-open.svg'), readme.indexOf('pill-email.svg'));
  assert.match(row, /<br>/, 'OPEN TO ROLES should sit on its own row above Email and LinkedIn');
  const contacts = readme.slice(readme.indexOf('pill-email.svg'), readme.indexOf('pill-linkedin.svg'));
  assert.doesNotMatch(contacts, /<br>/, 'Email and LinkedIn should share a row');
});

test('README has no portfolio pill', () => {
  assert.ok(!readme.includes('pill-portfolio.svg'));
  assert.equal(content.links.portfolio, null);
});

// Base64 font payloads are binary, not copy: they are blanked before the scan, so a chance run of
// letters inside them cannot trip it. Everything else in each file is scanned as written.
const FONT_PAYLOAD = /base64,[A-Za-z0-9+/=]+/g;
// Subresource integrity hashes (sha384-...) are binary too.
const INTEGRITY = /sha\d+-[A-Za-z0-9+/=]+/g;

test('no forbidden word in any tracked or new text file, the README or the build output', () => {
  const listed = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], {
    cwd: root,
    encoding: 'utf8',
  })
    .split('\n')
    .filter((f) => f && !f.endsWith('.woff2'));
  const rels = [...listed, 'README.md', ...built.map((p) => path.relative(root, p))].map((f) => f.split(path.sep).join('/'));
  const files = [...new Set(rels)];
  const hits = [];
  for (const rel of files) {
    const abs = path.join(root, rel);
    if (!existsSync(abs)) continue;
    const text = readFileSync(abs, 'utf8').replace(FONT_PAYLOAD, 'base64,').replace(INTEGRITY, '');
    text.split('\n').forEach((line, i) => {
      const m = forbiddenPattern.exec(line);
      if (m) hits.push(`${rel}:${i + 1}: "${m[0]}"`);
    });
  }
  assert.deepEqual(hits, []);
});
