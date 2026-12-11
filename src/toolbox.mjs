import { svgDoc, esc } from './svg.mjs';

// The toolbox (grouped retro badges) and the sign-off line, both 600 wide on the same navy card
// as the pitch. Everything is visible in the first frame. The toolbox is still; the only motion
// is the sign-off's two diamonds pulsing (scale and a dip to 55% opacity, never 0).

const C = {
  navy: '#0f1b2d',
  teal: '#1f7a8c',
  sky: '#9fd3e0',
  red: '#b8412c',
  cream: '#f3e7cf',
  mustard: '#e0b23c',
};

const W = 600;
const LEFT = 20; // badges start here and never end past RIGHT
const RIGHT = 580; // 560 units of row, 20 units from the card edge on each side

// Space Mono's advance is 612/1000 em for every glyph (read with fontTools); the tests measure
// the real font, so a change of font file shows up there.
export const ADVANCE = 0.612;

const BADGE_SIZE = 18; // 600-wide blocks shrink to ~0.55x on phones, so the plan's 16 is too small
const BADGE_H = 34;
const BADGE_PAD = 14; // each side of the text
const BADGE_GAP = 10;
const ROW_GAP = 10;
const INSET = 1; // half the 2-unit border: the outline stays inside the badge's own box
// Same corners as the mockup's border-radius: 6px 18px 6px 18px (top-left, top-right, bottom-right, bottom-left).
const R = { tl: 6, tr: 18, br: 6, bl: 18 };

const LABEL_SIZE = 18;
const LABEL_SPACING = 1.2;
const LABEL_H = 24;
const LABEL_GAP = 12; // label to its first row
const GROUP_GAP = 22;
const PAD_TOP = 26;
const PAD_BOTTOM = 26;

const BADGE_FILLS = [
  { fill: C.teal },
  { fill: C.red },
  { fill: C.navy, stroke: C.sky }, // navy sits on the navy card, so it gets the sky border
];

const CSS = `
.bt{font-family:'Space Mono';font-size:${BADGE_SIZE}px;fill:${C.cream}}
.gl{font-family:'Space Mono';font-size:${LABEL_SIZE}px;letter-spacing:${LABEL_SPACING}px;fill:${C.mustard}}
`.trim();

const textWidth = (text, size, spacing = 0) => [...text].length * (size * ADVANCE + spacing);

// The pitch card's look: navy, teal outline, rounded 22, faint scan lines. Inset by 1 unit so the
// stroke's outer edge stays inside the viewBox when scaled.
function card(height, id) {
  return `
<defs><pattern id="${id}" width="4" height="4" patternUnits="userSpaceOnUse"><rect y="2" width="4" height="2" fill="#000" fill-opacity="0.04"/></pattern></defs>
<rect class="card" x="2.5" y="2.5" width="${W - 5}" height="${height - 5}" rx="22" ry="22" fill="${C.navy}" stroke="${C.teal}" stroke-width="3"/>
<rect class="stripes" x="4" y="4" width="${W - 8}" height="${height - 8}" rx="20.5" ry="20.5" fill="url(#${id})"/>`.trim();
}

// Rounded badge outline, clockwise from the top-left, absolute commands only.
function badgePath(w, h) {
  const i = INSET;
  const { tl, tr, br, bl } = R;
  return [
    `M${i} ${i + tl}`, `A${tl} ${tl} 0 0 1 ${i + tl} ${i}`,
    `H${w - i - tr}`, `A${tr} ${tr} 0 0 1 ${w - i} ${i + tr}`,
    `V${h - i - br}`, `A${br} ${br} 0 0 1 ${w - i - br} ${h - i}`,
    `H${i + bl}`, `A${bl} ${bl} 0 0 1 ${i} ${h - i - bl}`,
    'Z',
  ].join('');
}

const badgeWidth = (item) => Math.ceil(textWidth(String(item), BADGE_SIZE) + 2 * BADGE_PAD);

// ---- toolbox ----------------------------------------------------------------------------

const ROW_W = RIGHT - LEFT; // 560

// Split widths into rows, in order, within ROW_W. First a greedy pass finds how many rows the group
// needs; then the best split into that many rows is chosen. The DP guarantees the narrowest widest
// row. Ties on the widest row are broken by the smallest sum of squared row widths, a heuristic that
// tends to even the rows out (e.g. no stray single badge at the end when a more even split fits); it
// is not a guaranteed minimum. Returns the number of badges in each row.
function splitRows(widths) {
  const n = widths.length;
  const rowWidth = (a, b) => widths.slice(a, b).reduce((sum, w) => sum + w, 0) + BADGE_GAP * (b - a - 1);
  let rows = 1;
  let used = -BADGE_GAP;
  for (const w of widths) {
    if (used + BADGE_GAP + w > ROW_W) {
      rows++;
      used = w;
    } else used += BADGE_GAP + w;
  }
  if (rows === 1) return [n];
  // best[k][i]: best way to put the first i badges in k rows, as { max, sq, cut }
  const best = Array.from({ length: rows + 1 }, () => Array(n + 1).fill(null));
  best[0][0] = { max: 0, sq: 0, cut: 0 };
  for (let k = 1; k <= rows; k++) {
    for (let i = k; i <= n; i++) {
      for (let j = k - 1; j < i; j++) {
        const prev = best[k - 1][j];
        const rw = rowWidth(j, i);
        if (!prev || rw > ROW_W) continue;
        const cand = { max: Math.max(prev.max, rw), sq: prev.sq + rw * rw, cut: j };
        const cur = best[k][i];
        // lower widest row wins outright; on a tie, the heuristic sum of squares decides (not a guarantee)
        if (!cur || cand.max < cur.max || (cand.max === cur.max && cand.sq < cur.sq)) best[k][i] = cand;
      }
    }
  }
  const counts = [];
  for (let k = rows, i = n; k >= 1; k--) {
    const { cut } = best[k][i];
    counts.unshift(i - cut);
    i = cut;
  }
  return counts;
}

export function renderToolbox(groups) {
  const parts = [];
  let y = PAD_TOP;
  let n = 0; // colour cycles across the whole toolbox, so neighbours always differ

  for (const [gi, { group, items }] of groups.entries()) {
    if (gi) y += GROUP_GAP;
    const labelY = y + LABEL_H / 2 + LABEL_SIZE * 0.35;
    const labelEnd = LEFT + textWidth(group, LABEL_SIZE, LABEL_SPACING);
    parts.push(`<text class="gl" x="${LEFT}" y="${labelY.toFixed(1)}">${esc(group)}</text>`);
    // a dashed rule runs from the label to the right edge, like a listings divider
    if (labelEnd + 16 < RIGHT) {
      const ry = y + LABEL_H / 2;
      parts.push(`<line class="rule" x1="${(labelEnd + 10).toFixed(1)}" y1="${ry}" x2="${RIGHT}" y2="${ry}" stroke="${C.sky}" stroke-opacity="0.35" stroke-width="2" stroke-dasharray="8 6"/>`);
    }
    y += LABEL_H + LABEL_GAP;

    const widths = items.map(badgeWidth);
    for (const [i, w] of widths.entries()) {
      if (w > ROW_W) throw new Error(`toolbox badge "${items[i]}" is ${w} wide, more than the ${ROW_W} a row holds`);
    }
    const rowCounts = splitRows(widths);
    let x = LEFT;
    let left = rowCounts[0]; // badges still to place on the current row
    let row = 0;
    for (const [i, item] of items.entries()) {
      const w = widths[i];
      if (left === 0) {
        row++;
        left = rowCounts[row];
        x = LEFT;
        y += BADGE_H + ROW_GAP;
      }
      left--;
      const { fill, stroke } = BADGE_FILLS[n++ % BADGE_FILLS.length];
      const ty = BADGE_H / 2 + BADGE_SIZE * 0.35;
      parts.push(
        `<g class="badge" transform="translate(${x} ${y})">` +
          `<path class="bd" d="${badgePath(w, BADGE_H)}" fill="${fill}"${stroke ? ` stroke="${stroke}" stroke-width="2" stroke-linejoin="round"` : ''}/>` +
          `<text class="bt" x="${w / 2}" y="${ty.toFixed(1)}" text-anchor="middle">${esc(item)}</text>` +
          `</g>`,
      );
      x += w + BADGE_GAP;
    }
    y += BADGE_H;
  }
  const height = Math.ceil(y + PAD_BOTTOM);

  return svgDoc({
    width: W,
    height,
    title: 'Toolbox',
    desc: 'Toolbox. ' + groups.map((g) => `${g.group}: ${g.items.join(', ')}.`).join(' '),
    fonts: ['Space Mono'],
    css: CSS,
    body: `${card(height, 'tb-lines')}\n${parts.join('\n')}`,
  });
}

// ---- sign-off ---------------------------------------------------------------------------

const SIGN_H = 60;
const SIGN_SIZE = 18;
const SIGN_SPACING = 2.4;
const DIAMOND_X = 36; // centre, from each side
const DIAMOND_R = 10; // half the diamond's width and height

const SIGN_CSS = `
.so{font-family:'Space Mono';font-size:${SIGN_SIZE}px;letter-spacing:${SIGN_SPACING}px;fill:${C.mustard}}
.pulse{animation:pulse 2.4s ease-in-out infinite}
@keyframes pulse{0%{transform:scale(1);opacity:1}50%{transform:scale(.7);opacity:.55}100%{transform:scale(1);opacity:1}}
`.trim();

export function renderSignoff(text) {
  // The diamonds are drawn, never font glyphs: strip every ◆ from the copy.
  const line = String(text).replaceAll('◆', '').replace(/\s+/g, ' ').trim();
  const d = `M0 ${-DIAMOND_R}L${DIAMOND_R} 0L0 ${DIAMOND_R}L${-DIAMOND_R} 0Z`;
  // translate sets the scale centre portably; do not remove
  const diamond = (x) =>
    `<g transform="translate(${x} ${SIGN_H / 2})"><g class="pulse"><path class="dia" fill="${C.mustard}" d="${d}"/></g></g>`;
  // letter-spacing adds a trailing gap that text-anchor="middle" counts, so shift by half of it
  const tx = W / 2 + SIGN_SPACING / 2;
  const ty = SIGN_H / 2 + SIGN_SIZE * 0.35;

  const body = `
${card(SIGN_H, 'so-lines')}
${diamond(DIAMOND_X)}
${diamond(W - DIAMOND_X)}
<text class="so" x="${tx}" y="${ty.toFixed(1)}" text-anchor="middle">${esc(line)}</text>`.trim();

  return svgDoc({
    width: W,
    height: SIGN_H,
    title: line,
    desc: line,
    fonts: ['Space Mono'],
    css: SIGN_CSS,
    body,
  });
}
