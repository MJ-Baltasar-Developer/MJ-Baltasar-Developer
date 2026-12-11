import { svgDoc, esc, wrapText } from './svg.mjs';

// "Tonight's Programme": a 1960s TV-listings page, one SVG per block. The title and every slot
// share the same cream "paper" (halftone dots, 18-unit side margins) so the stack reads as one
// listings page. Everything is visible in the first frame; the only motion is the title's
// starbursts twinkling (scale, rotate and a dip to 60% opacity, never 0).

const C = {
  navy: '#0f1b2d',
  teal: '#1f7a8c',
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
const BODY_SIZE = 20; // desc and extras: 600-wide blocks shrink to ~0.55x on phones
const BODY_LINE = 28;
const EXTRAS_LINE = 27;
const BODY_CHARS = 44;
const PLAY_SIZE = 22;
const CHIP_SIZE = 15;
const CHIP_LINE = 22;
const CHIP_CHARS = 48; // Space Mono 15 = 9 units per character -> 432 of the 466 available
const PARA_GAP = 8;
const BOTTOM = 18;

// Cream paper plus the faint halftone: two offset dot rows on an 8-unit grid.
const PAPER_DEFS = `<defs><pattern id="dots" width="8" height="8" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1" fill="${C.navy}" fill-opacity="0.07"/><circle cx="6" cy="6" r="1" fill="${C.navy}" fill-opacity="0.07"/></pattern></defs>`;
const paper = (h) =>
  `<rect class="paper" x="0" y="0" width="${W}" height="${h}" fill="${C.cream}"/>\n<rect x="0" y="0" width="${W}" height="${h}" fill="url(#dots)"/>`;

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
${paper(TITLE_H)}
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

const SLOT_CSS = `
.nm{font-family:'Righteous';font-size:${NAME_SIZE}px;fill:${C.navy}}
.tm{font-family:'Space Mono Bold';font-size:${TIME_SIZE}px;fill:${C.mustard}}
.body{font-family:'Josefin Sans';font-size:${BODY_SIZE}px;fill:${C.navy}}
.ex{opacity:.8}
.lb{font-family:'Josefin Sans Bold'}
.play{font-family:'Josefin Sans Bold';font-size:${PLAY_SIZE}px;letter-spacing:1px;fill:${C.red}}
.chip{font-family:'Space Mono';font-size:${CHIP_SIZE}px;fill:${C.teal}}
`.trim();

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
      return `<tspan class="lb">${esc(lead)}</tspan>${esc(line.slice(lead.length))}`;
    }
    return esc(line);
  });
}

export function renderSlot(slot) {
  const { time, name, desc, extras = [], chips = [], play } = slot;
  const rows = [];
  const text = (cls, y, inner, extra = '') =>
    rows.push(`<text class="${cls}" x="${TEXT_X}" y="${y.toFixed(1)}"${extra}>${inner}</text>`);

  // The name shares the time box's vertical centre.
  const nameY = TOP + TIME_H / 2 + NAME_SIZE * 0.35;
  rows.push(`<text class="nm" x="${TEXT_X}" y="${nameY.toFixed(1)}">${esc(name)}</text>`);
  let y = nameY + 8;

  for (const line of wrapText(desc, BODY_CHARS)) {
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
  if (play) {
    // "PLAY IT NOW": a drawn triangle, then the words. The whole slot links to the repo; the
    // README adds the separate text link to the game.
    y += PARA_GAP + PLAY_SIZE + 4;
    const cy = y - PLAY_SIZE * 0.35;
    rows.push(`<polygon class="tri" points="${TEXT_X},${(cy - 9).toFixed(1)} ${TEXT_X + 16},${cy.toFixed(1)} ${TEXT_X},${(cy + 9).toFixed(1)}" fill="${C.red}"/>`);
    rows.push(`<text class="play" x="${TEXT_X + 26}" y="${y.toFixed(1)}">PLAY IT NOW</text>`);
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
${paper(height)}
<line class="rule" x1="${MARGIN}" y1="1.5" x2="${W - MARGIN}" y2="1.5" stroke="${C.navy}" stroke-opacity="0.35" stroke-width="2" stroke-dasharray="8 6"/>
<rect class="time" x="${MARGIN}" y="${TOP}" width="${TIME_W}" height="${TIME_H}" rx="8" ry="8" fill="${C.navy}"/>
<text class="tm" x="${MARGIN + TIME_W / 2}" y="${timeY.toFixed(1)}" text-anchor="middle">${esc(time)}</text>
${rows.join('\n')}`.trim();

  return svgDoc({
    width: W,
    height,
    title: `${time} ${name}`,
    desc: [desc, ...extras.map((x) => `${x.label}: ${x.text}`), play ? 'Play it now.' : ''].filter(Boolean).join(' '),
    fonts: ['Righteous', 'Space Mono Bold', 'Josefin Sans', 'Josefin Sans Bold', 'Space Mono'],
    css: SLOT_CSS,
    body,
  });
}
