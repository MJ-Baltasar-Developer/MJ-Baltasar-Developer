import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { svgDoc, esc } from './svg.mjs';

const shotsDir = fileURLToPath(new URL('../assets/screenshots', import.meta.url));

const W = 220;
const H = 216;

const C = {
  navy: '#0f1b2d',
  teal: '#1f7a8c',
  sky: '#9fd3e0',
  orange: '#e8712b',
  red: '#b8412c',
  cream: '#f3e7cf',
  mustard: '#e0b23c',
  cabinet: '#3a2a20',
  rim: '#6b4a33',
};

const CARD_META = {
  dagui: { ch: 'CH 01', tagline: '3D WebGPU dep auditor', stack: 'TAURI · REACT · SQLITE' },
  agentcompgui: { ch: 'CH 02', tagline: 'AI agent log comparator', stack: 'RUST · EGUI · 143 TESTS' },
  'moss-run': { ch: 'CH 03', tagline: 'Rust-WASM offline runner', stack: 'RUST · WASM · PWA' },
  'kaioken-ag': { ch: 'CH 04', tagline: 'Antigravity prompt booster', stack: 'AI AGENTS · TOOLING' },
  pondo: { ch: 'CH 05', tagline: 'Offline family money app', stack: 'ELECTRON · CAPACITOR · PWA' },
  brannygoose: { ch: 'CH 06', tagline: 'Offline local AI IT helper', stack: 'ELECTRON · LLAMA.CPP · RAG' },
};

const CSS = `
.ch{font-family:'Space Mono Bold';font-size:10px;letter-spacing:0.8px;fill:${C.mustard}}
.ttl{font-family:'Righteous';font-size:18px;fill:${C.cream}}
.sub{font-family:'Josefin Sans';font-size:13px;fill:${C.sky}}
.stk{font-family:'Space Mono';font-size:10px;letter-spacing:0.4px;fill:${C.mustard}}
`.trim();

export function renderProjectCard(slot) {
  const meta = CARD_META[slot.slug] ?? {
    ch: 'CH',
    tagline: slot.name,
    stack: slot.chips.slice(0, 3).join(' · '),
  };
  const b64 = readFileSync(path.join(shotsDir, `${slot.slug}.webp`)).toString('base64');
  const clipId = `screen-${slot.slug}`;
  const patId = `lines-${slot.slug}`;

  const body = `
<defs>
<pattern id="${patId}" width="4" height="4" patternUnits="userSpaceOnUse"><rect y="2" width="4" height="2" fill="#000" fill-opacity="0.05"/></pattern>
<clipPath id="${clipId}"><rect x="13" y="13" width="194" height="121" rx="9" ry="9"/></clipPath>
</defs>
<rect x="2" y="2" width="${W - 4}" height="${H - 4}" rx="18" ry="18" fill="${C.navy}" stroke="${C.teal}" stroke-width="3"/>
<rect x="4" y="4" width="${W - 8}" height="${H - 8}" rx="16" ry="16" fill="url(#${patId})"/>
<rect x="10" y="10" width="200" height="127" rx="12" ry="12" fill="${C.cabinet}" stroke="${C.rim}" stroke-width="2.5"/>
<g clip-path="url(#${clipId})">
<image href="data:image/webp;base64,${b64}" x="13" y="13" width="194" height="121" preserveAspectRatio="xMidYMid slice"/>
<rect x="13" y="13" width="194" height="121" fill="url(#${patId})"/>
</g>
<rect x="18" y="18" width="48" height="18" rx="5" fill="${C.navy}" fill-opacity="0.9" stroke="${C.mustard}" stroke-width="1"/>
<text class="ch" x="42" y="30.5" text-anchor="middle">${esc(meta.ch)}</text>
<text class="ttl" x="${W / 2}" y="160" text-anchor="middle">${esc(slot.name)}</text>
<text class="sub" x="${W / 2}" y="179" text-anchor="middle">${esc(meta.tagline)}</text>
<text class="stk" x="${W / 2}" y="199" text-anchor="middle">${esc(meta.stack)}</text>`.trim();

  return svgDoc({
    width: W,
    height: H,
    title: `${slot.name}: ${meta.tagline}`,
    desc: `${slot.name} (${meta.ch}). ${slot.desc}`,
    fonts: ['Righteous', 'Josefin Sans', 'Space Mono', 'Space Mono Bold'],
    css: CSS,
    body,
  });
}
