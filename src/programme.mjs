import { svgDoc, esc, wrapText } from './svg.mjs';

// "Tonight's Programme": a 1960s TV-listings page, one SVG per block. The title and every slot
// share the same cream "paper" (halftone dots, 18-unit side margins) so the stack reads as one
// listings page. Everything is visible in the first frame; the only motion is the title's
// starbursts twinkling (scale, rotate and a dip to 60% opacity, never 0).

const C = {
  navy: '#0f1b2d',
  teal: '#1f7a8c',
  tealDark: '#17606e', // chip text: teal on cream is only ~4.1:1, this is above 4.5:1
  orange: '#e8712b',
  red: '#b8412c',
  cream: '#f3e7cf',
  mustard: '#e0b23c',
};

const W = 600;
const MARGIN = 18; // left and right paper margin, shared by the title rule and every slot
const TIME_W = 84; // navy time box, the same in every slot
const TIME_H = 44;
const GAP = 14;
const TEXT_X = MARGIN + TIME_W + GAP; // 116: left edge of the text column
const TOP = 16; // from the dashed rule to the top of the time box

const NAME_SIZE = 24;
const TIME_SIZE = 24;
const BODY_SIZE = 20; // desc: 600-wide blocks shrink to ~0.55x on phones
const EXTRAS_SIZE = 18;
const BODY_LINE = 28;
const EXTRAS_LINE = 26;
const BODY_CHARS = 46; // measured against the real fonts in tests/programme.test.mjs
const PLAY_SIZE = 22;
const PLAY_H = 44;
const CORNER = 10; // rounded ends of the stacked programme
const CHIP_SIZE = 15;
const CHIP_LINE = 22;
const CHIP_CHARS = 48; // Space Mono 15 = 9 units per character -> 432 of the 466 available
const PARA_GAP = 8;
const BOTTOM = 18;

// Cream paper plus the faint halftone: two offset dot rows on an 8-unit grid. The paper is a path
// so the ends of the stack can have rounded corners; the dots use the same shape, so they never
// spill outside a rounded corner.
const PAPER_DEFS = `<defs><pattern id="dots" width="8" height="8" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1" fill="${C.navy}" fill-opacity="0.07"/><circle cx="6" cy="6" r="1" fill="${C.navy}" fill-opacity="0.07"/></pattern></defs>`;
function paperPath(h, top, bottom) {
  const rt = top ? CORNER : 0;
  const rb = bottom ? CORNER : 0;
  const arc = (r, x, y) => (r ? `A${r} ${r} 0 0 1 ${x} ${y}` : '');
  return [
    `M0 ${rt}`, arc(rt, rt, 0),
    `H${W - rt}`, arc(rt, W, rt),
    `V${h - rb}`, arc(rb, W - rb, h),
    `H${rb}`, arc(rb, 0, h - rb),
    'Z',
  ].join('');
}
const paper = (h, { top = false, bottom = false } = {}) => {
  const d = paperPath(h, top, bottom);
  return `<path class="paper" d="${d}" fill="${C.cream}"/>\n<path d="${d}" fill="url(#dots)"/>`;
};

// ---- title ------------------------------------------------------------------------------

const TITLE_H = 70;
const TITLE_SIZE = 32;

// 8-point starburst centred on the origin: 16 alternating outer / inner vertices.
function starPath(outer, inner) {
  let d = '';
  for (let i = 0; i < 16; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = (Math.PI * i) / 8 - Math.PI / 2;
    d += `${i ? 'L' : 'M'}${(Math.cos(a) * r).toFixed(1)} ${(Math.sin(a) * r).toFixed(1)}`;
  }
  return d + 'Z';
}

const TITLE_CSS = `
.tt{font-family:'Bungee';font-size:${TITLE_SIZE}px;fill:${C.red}}
.star{animation:twinkle 2.4s ease-in-out infinite}
@keyframes twinkle{0%{transform:scale(1) rotate(0deg);opacity:1}50%{transform:scale(.65) rotate(30deg);opacity:.6}100%{transform:scale(1) rotate(0deg);opacity:1}}
`.trim();

export function renderProgrammeTitle() {
  const big = starPath(17, 6.5);
  const small = starPath(10, 4);
  // translate sets the rotation/scale centre portably; do not remove
  const star = (x, y, d, fill, delay) =>
    `<g transform="translate(${x} ${y})"><g class="star" style="animation-delay:${delay}s"><path d="${d}" fill="${fill}"/></g></g>`;
  const body = `
${PAPER_DEFS}
${paper(TITLE_H, { top: true })}
${star(42, 35, big, C.orange, 0)}
${star(558, 35, big, C.orange, -1.2)}
${star(72, 19, small, C.mustard, -0.6)}
${star(528, 51, small, C.mustard, -1.8)}
<text class="tt" x="${W / 2}" y="${TITLE_H / 2 + TITLE_SIZE * 0.36}" text-anchor="middle">${esc("TONIGHT'S PROGRAMME")}</text>`.trim();

  return svgDoc({
    width: W,
    height: TITLE_H,
    title: "Tonight's Programme",
    desc: "Tonight's Programme: my projects, laid out like a 1960s TV listings page.",
    fonts: ['Bungee'],
    css: TITLE_CSS,
    body,
  });
}

// ---- slots ------------------------------------------------------------------------------

// Only the rules a slot actually uses are emitted, so the embedded fonts can match them exactly.
const slotCss = (hasExtras) =>
  [
    `.nm{font-family:'Righteous';font-size:${NAME_SIZE}px;fill:${C.navy}}`,
    `.tm{font-family:'Space Mono Bold';font-size:${TIME_SIZE}px;fill:${C.mustard}}`,
    `.body{font-family:'Josefin Sans';font-size:${BODY_SIZE}px;fill:${C.navy}}`,
    hasExtras && `.ex{font-size:${EXTRAS_SIZE}px;opacity:.8}`,
    hasExtras && `.lb{font-family:'Josefin Sans Bold'}`,
    `.chip{font-family:'Space Mono';font-size:${CHIP_SIZE}px;fill:${C.tealDark}}`,
  ]
    .filter(Boolean)
    .join('\n');

// wrapText that never starts a line with the "·" separator: " ·" sticks to the word before it.
// (The placeholder is one character, like the space it replaces, so line lengths stay exact.)
const GLUE = '\u0000';
const wrapGlued = (text, maxChars) =>
  wrapText(text.replace(/ · /g, `${GLUE}· `), maxChars).map((l) => l.replaceAll(GLUE, ' '));

// One wrapped paragraph: "Label: text" with the label in bold on the first line.
function extrasLines(label, text) {
  const lead = `${label}: `;
  return wrapGlued(lead + text, BODY_CHARS).map((line, i) => {
    if (i === 0 && line.startsWith(lead.trimEnd())) {
      return `<tspan class="lb">${esc(line.slice(0, lead.length))}</tspan>${esc(line.slice(lead.length))}`;
    }
    return esc(line);
  });
}

// renderSlot(slot, { last: true }): `last` rounds the bottom corners (the end of the stack).
// c.slots.map(renderSlot) passes the index as the second argument, so only an object counts.
export function renderSlot(slot, opts) {
  const last = opts !== null && typeof opts === 'object' && opts.last === true;
  const { time, name, desc, extras = [], chips = [] } = slot;
  const rows = [];
  const text = (cls, y, inner) => rows.push(`<text class="${cls}" x="${TEXT_X}" y="${y.toFixed(1)}">${inner}</text>`);

  // The name shares the time box's vertical centre.
  const nameY = TOP + TIME_H / 2 + NAME_SIZE * 0.35;
  rows.push(`<text class="nm" x="${TEXT_X}" y="${nameY.toFixed(1)}">${esc(name)}</text>`);
  let y = nameY + 8;

  for (const line of wrapGlued(desc, BODY_CHARS)) {
    y += BODY_LINE;
    text('body', y, esc(line));
  }
  for (const { label, text: t } of extras) {
    y += PARA_GAP - (BODY_LINE - EXTRAS_LINE);
    for (const inner of extrasLines(label, t)) {
      y += EXTRAS_LINE;
      text('body ex', y, inner);
    }
  }
  y += PARA_GAP + 4;
  for (const line of wrapGlued(chips.join(' · '), CHIP_CHARS)) {
    y += CHIP_LINE;
    text('chip', y, esc(line));
  }
  const height = Math.ceil(y + BOTTOM);

  const timeY = TOP + TIME_H / 2 + TIME_SIZE * 0.35;
  const body = `
${PAPER_DEFS}
${paper(height, { bottom: last })}
<line class="rule" x1="${MARGIN}" y1="1.5" x2="${W - MARGIN}" y2="1.5" stroke="${C.navy}" stroke-opacity="0.35" stroke-width="2" stroke-dasharray="8 6"/>
<rect class="time" x="${MARGIN}" y="${TOP}" width="${TIME_W}" height="${TIME_H}" rx="8" ry="8" fill="${C.navy}"/>
<text class="tm" x="${MARGIN + TIME_W / 2}" y="${timeY.toFixed(1)}" text-anchor="middle">${esc(time)}</text>
${rows.join('\n')}`.trim();

  return svgDoc({
    width: W,
    height,
    title: `${time} ${name}`,
    desc: [desc, ...extras.map((x) => `${x.label}: ${x.text}`)].join(' '),
    fonts: ['Righteous', 'Space Mono Bold', 'Josefin Sans', ...(extras.length ? ['Josefin Sans Bold'] : []), ...(chips.length ? ['Space Mono'] : [])],
    css: slotCss(extras.length > 0),
    body,
  });
}

// ---- play strip -------------------------------------------------------------------------

const PLAY_CSS = `.play{font-family:'Josefin Sans Bold';font-size:${PLAY_SIZE}px;letter-spacing:1px;fill:${C.red}}`;

// "PLAY IT NOW" on its own strip of the same paper, so the README can wrap it in a link to the
// game while the slot above links to the repo.
export function renderPlayStrip(slot) {
  if (!slot || !slot.play) throw new Error('renderPlayStrip needs a slot with a play URL');
  const cy = PLAY_H / 2;
  const baseline = cy + PLAY_SIZE * 0.35;
  const body = `
${PAPER_DEFS}
${paper(PLAY_H)}
<polygon class="tri" points="${TEXT_X},${cy - 9} ${TEXT_X + 16},${cy} ${TEXT_X},${cy + 9}" fill="${C.red}"/>
<text class="play" x="${TEXT_X + 26}" y="${baseline.toFixed(1)}">PLAY IT NOW</text>`.trim();

  return svgDoc({
    width: W,
    height: PLAY_H,
    title: `Play ${slot.name} in your browser`,
    desc: `Play ${slot.name} in your browser.`,
    fonts: ['Josefin Sans Bold'],
    css: PLAY_CSS,
    body,
  });
}
