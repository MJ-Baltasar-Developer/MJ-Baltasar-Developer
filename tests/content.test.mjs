import { test } from 'node:test';
import assert from 'node:assert/strict';
import { content } from '../src/content.mjs';
import { forbiddenPattern } from './forbidden.mjs';

const EMAIL = 'mjbaltasar0428@gmail.com';

function allStrings(value, out = []) {
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) value.forEach((v) => allStrings(v, out));
  else if (value && typeof value === 'object') Object.values(value).forEach((v) => allStrings(v, out));
  return out;
}

test('header wording is exact', () => {
  assert.equal(content.name, 'MJ BALTASAR');
  assert.equal(content.kicker, 'NOW PRESENTING');
  assert.equal(content.title, 'Software Developer / Programmer');
  assert.doesNotMatch(content.title, /rust/i);
});

test('pitch and AI line are exact', () => {
  assert.equal(
    content.pitch,
    'I build side projects that solve everyday problems for small communities. Whatever I build or join, I care most about choosing the right architecture and frameworks.',
  );
  assert.equal(
    content.aiLine,
    'I use AI coding agents as tools, and partners in crime for every system I make. I design, review and can explain every change.',
  );
});

test('sign-off is exact', () => {
  assert.equal(content.signoff, '◆ STAY TUNED · MORE BROADCASTS COMING ◆');
});

test('links are exact and portfolio is live', () => {
  assert.equal(content.links.email, 'mailto:mjbaltasar0428@gmail.com');
  assert.equal(content.links.linkedin, 'https://www.linkedin.com/in/manuel-james-baltasar-8b3575352/');
  assert.equal(content.links.portfolio, 'https://mj-baltasar-developer.github.io/');
});

test('email appears only inside a mailto link', () => {
  const json = JSON.stringify(content);
  const plain = json.split(EMAIL).length - 1;
  const mailto = json.split(`mailto:${EMAIL}`).length - 1;
  assert.equal(plain, mailto);
  assert.equal(mailto, 1);
});

test('slots are the six approved projects in order', () => {
  assert.deepEqual(content.slots.map((s) => s.name), [
    'DAGUI',
    'AgentCompGUI',
    'Moss-Run',
    'Kaioken-AG',
    'Pondo',
    'BrannyGoose',
  ]);
  assert.deepEqual(content.slots.map((s) => s.time), ['8:00', '8:30', '9:00', '9:30', '10:00', '10:30']);
  assert.deepEqual(content.slots.map((s) => s.slug), [
    'dagui',
    'agentcompgui',
    'moss-run',
    'kaioken-ag',
    'pondo',
    'brannygoose',
  ]);
});

test('every slot repo is a public MJ-Baltasar-Developer repo', () => {
  for (const s of content.slots) {
    assert.ok(s.repo.startsWith('https://github.com/MJ-Baltasar-Developer/'), s.name);
  }
  assert.deepEqual(content.slots.map((s) => s.repo), [
    'https://github.com/MJ-Baltasar-Developer/DAGUI',
    'https://github.com/MJ-Baltasar-Developer/agentcompgui',
    'https://github.com/MJ-Baltasar-Developer/moss-runner',
    'https://github.com/MJ-Baltasar-Developer/Kaioken-AG',
    'https://github.com/MJ-Baltasar-Developer/pondo',
    'https://github.com/MJ-Baltasar-Developer/brannygoose-downloads',
  ]);
});

test('Mini-RPG is left out of the programme', () => {
  assert.ok(!JSON.stringify(content.slots).includes('Mini-RPG'));
});

test('Moss-Run description keeps the curly-quoted pun', () => {
  const moss = content.slots.find((s) => s.name === 'Moss-Run');
  assert.ok(moss.desc.includes('“Moss-Run”'));
  assert.ok(moss.desc.endsWith('so I made “Moss-Run”.'));
});

test('only Moss-Run has a play link, and it is the approved URL', () => {
  const withPlay = content.slots.filter((s) => 'play' in s);
  assert.deepEqual(withPlay.map((s) => s.name), ['Moss-Run']);
  assert.equal(withPlay[0].play, 'https://mj-baltasar-developer.github.io/moss-runner/');
});

test('slot chips are the approved lists', () => {
  assert.deepEqual(content.slots[0].chips, ['TAURI', 'REACT', 'THREE.JS WEBGPU', 'SQLITE']);
  assert.deepEqual(content.slots[1].chips, ['EGUI', 'LOG PARSING', 'DATA VIZ']);
  assert.deepEqual(content.slots[2].chips, ['WASM', 'PWA', 'GAME LOOP']);
  assert.deepEqual(content.slots[3].chips, ['AI AGENTS', 'PROMPT ENGINEERING', 'TOOLING']);
  assert.deepEqual(content.slots[4].chips, ['REACT', 'ELECTRON', 'CAPACITOR', 'PWA']);
  assert.deepEqual(content.slots[5].chips, ['ELECTRON', 'LLAMA.CPP', 'LLAMA.RN', 'LOCAL RAG']);
});

test('toolbox has the five approved groups with exact items', () => {
  assert.deepEqual(content.toolbox, [
    { group: 'Languages', items: ['Rust', 'TypeScript', 'JavaScript', 'Python', 'C++', 'SQL'] },
    { group: 'Front end', items: ['React', 'Vite', 'Material UI', 'Three.js', 'WebAssembly'] },
    {
      group: 'Back end and real-time',
      items: ['Node.js', 'Express', 'PostgreSQL', 'SQLite', 'WebRTC', 'Yjs (real-time collaboration)'],
    },
    { group: 'Desktop', items: ['Tauri', 'Electron', 'egui'] },
    { group: 'Testing and ops', items: ['Jest', 'Playwright', 'Docker', 'Linux'] },
  ]);
});

test('toolbox includes the approved languages and excludes the removed ones', () => {
  const flat = content.toolbox.flatMap((g) => g.items);
  for (const item of ['Python', 'JavaScript', 'Vite', 'Node.js']) assert.ok(flat.includes(item), item);
  assert.ok(!flat.includes('Nostr'));
});

test('no banned terms anywhere in the content', () => {
  assert.doesNotMatch(JSON.stringify(content), forbiddenPattern);
});

test('no string has a newline or a double space', () => {
  for (const s of allStrings(content)) {
    assert.ok(!s.includes('\n'), `newline in: ${s}`);
    assert.ok(!s.includes('  '), `double space in: ${s}`);
  }
});
