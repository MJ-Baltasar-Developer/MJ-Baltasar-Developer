import { svgDoc, esc } from './svg.mjs';

// The live dials: three retro gauges on a navy card, 900 x 170 (same width as the header).
// Each gauge has a number (Bungee orange) beside it, a cream face with a navy rim, and a needle
// that sweeps from 0 to its value once on load, then rests.
//
// Reduced-motion / first-frame design: the needle's resting rotation is its ordinary style, so
// the SVG is correct with animation off. The animation only has a `from` keyframe (needle at 0)
// and fill-mode `backwards`: the browser animates from 0 to the element's own rotation, and when
// the animation ends, or is switched off by the reduced-motion rule, the rotation left is the
// value. Numbers and labels are never animated, so the first frame already shows all of them.

const W = 900;
const H = 170;

const C = {
  navy: '#0f1b2d',
  teal: '#1f7a8c',
  sky: '#9fd3e0',
  orange: '#e8712b',
  red: '#b8412c',
  cream: '#f3e7cf',
  mustard: '#e0b23c',
  rim: '#6b4a33', // cabinet brown: gives the navy rim an edge against the navy card
};

// Needle travel: 270 degrees, from -135 (bottom left, value 0) to +135 (bottom right, full scale).
const SWEEP_FROM = -135;
const SWEEP = 270;

const GAUGES = [
  { key: 'projects', label: 'PUBLIC PROJECTS', min: 10 },
  { key: 'releases', label: 'RELEASES SHIPPED', min: 10 },
  { key: 'languages', label: 'LANGUAGES', min: 10 },
];

// Layout (user units). Each cell is 270 wide: number on the left, gauge on the right, label below.
// The number + gap + gauge group is centred on the cell's centre, over its centred label.
const CELL_W = 270;
const CELL_CX = [150, 450, 750];
const GAUGE_Y = 72;
const BEZEL_R = 56;
const RIM_R = 52;
const FACE_R = 44;
const NUM_ZONE = 124; // width reserved for the number
const NUM_GAP = 8; // from the number's right edge to the gauge's bezel
const NUM_MAX_SIZE = 64;
const NUM_MIN_SIZE = 24; // a count that would need a smaller number than this is refused
const LABEL_SIZE = 22;
const LABEL_SPACING = 1;
const LABEL_Y = 154;

// Bungee advance widths of the digits, per 1000 em (read with fontTools), to fit the number.
const BUNGEE_DIGIT = [727, 601, 639, 637, 709, 647, 693, 627, 711, 693];

// The smallest "nice" full scale (1, 2 or 5 times a power of ten) at or above the value, never
// below the gauge's own minimum, so the needle always stays inside its arc.
export function fullScale(value, min) {
  for (let p = 1; ; p *= 10) {
    for (const m of [1, 2, 5]) {
      const s = m * p;
      if (s >= min && s >= value) return s;
    }
  }
}

export function restAngle(value, min) {
  return SWEEP_FROM + (SWEEP * value) / fullScale(value, min);
}

const CSS = `
.num{font-family:'Bungee';fill:${C.orange}}
.lab{font-family:'Space Mono';font-size:${LABEL_SIZE}px;letter-spacing:${LABEL_SPACING}px;fill:${C.sky}}
.needle{transform-origin:0 0;animation:sweep 1.8s cubic-bezier(.22,.85,.3,1) backwards}
@keyframes sweep{from{transform:rotate(${SWEEP_FROM}deg)}}
`.trim();

// The pitch / toolbox card: navy, teal outline, rounded 22, faint scan lines.
function card(id) {
  return `
<defs><pattern id="${id}" width="4" height="4" patternUnits="userSpaceOnUse"><rect y="2" width="4" height="2" fill="#000" fill-opacity="0.04"/></pattern></defs>
<rect class="card" x="2.5" y="2.5" width="${W - 5}" height="${H - 5}" rx="22" ry="22" fill="${C.navy}" stroke="${C.teal}" stroke-width="3"/>
<rect class="stripes" x="4" y="4" width="${W - 8}" height="${H - 8}" rx="20.5" ry="20.5" fill="url(#${id})"/>`.trim();
}

function ticks() {
  const out = [];
  for (let i = 0; i <= 10; i++) {
    const major = i % 5 === 0;
    const hot = i >= 9; // the last two marks are mustard, a quiet highlight (red would read as "overloaded")
    const a = SWEEP_FROM + (SWEEP * i) / 10;
    out.push(
      `<line class="tick" x1="0" y1="${major ? -34 : -37}" x2="0" y2="-42" transform="rotate(${a})" stroke="${hot ? C.mustard : C.navy}" stroke-width="${major ? 3.5 : 2}" stroke-linecap="round"/>`,
    );
  }
  return out.join('');
}

function gauge(value, min, cx, cy, delay) {
  const angle = restAngle(value, min).toFixed(2);
  return `
<g class="gauge" transform="translate(${cx} ${cy})">
<circle class="bezel" r="${BEZEL_R}" fill="${C.rim}"/>
<circle class="rim" r="${RIM_R}" fill="${C.navy}"/>
<circle class="face" r="${FACE_R}" fill="${C.cream}"/>
${ticks()}
<g class="needle" style="transform:rotate(${angle}deg);animation-delay:${delay}s"><path class="blade" d="M-3 10L0 -35L3 10Z" fill="${C.red}"/></g>
<circle class="hub" r="6.5" fill="${C.navy}"/><circle class="hubdot" r="2.5" fill="${C.mustard}"/>
</g>`.trim();
}

const isCount = (v) => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;

export function renderDials(stats) {
  if (stats === null || typeof stats !== 'object') throw new TypeError('renderDials needs { projects, releases, languages }');
  for (const { key } of GAUGES) {
    if (!isCount(stats[key])) {
      throw new TypeError(`renderDials: ${key} must be a non-negative integer, got ${typeof stats[key] === 'bigint' ? `${stats[key]}n` : JSON.stringify(stats[key])}`);
    }
  }

  const parts = [];
  GAUGES.forEach(({ key, label, min }, i) => {
    const value = stats[key];
    const cx = CELL_CX[i];
    const text = String(value);
    // Fit the number in its zone: as big as NUM_MAX_SIZE, smaller for very large counts.
    const em = [...text].reduce((sum, d) => sum + BUNGEE_DIGIT[Number(d)], 0) / 1000;
    const size = Math.min(NUM_MAX_SIZE, Math.floor(NUM_ZONE / em));
    if (size < NUM_MIN_SIZE) {
      throw new RangeError(`renderDials: ${key}=${value} has too many digits to show at ${NUM_MIN_SIZE}px or more`);
    }
    // Centre the number + gap + gauge group on the cell's centre, using the number's real width.
    const numW = size * em;
    const groupLeft = cx - (numW + NUM_GAP + 2 * BEZEL_R) / 2;
    const numEnd = groupLeft + numW;
    const gaugeX = numEnd + NUM_GAP + BEZEL_R;
    const baseline = GAUGE_Y + size * 0.36; // Bungee cap height is ~0.72 em
    parts.push(
      `<text class="num" x="${numEnd.toFixed(2)}" y="${baseline.toFixed(1)}" font-size="${size}" text-anchor="end">${esc(text)}</text>`,
      gauge(value, min, Number(gaugeX.toFixed(2)), GAUGE_Y, (0.15 * i).toFixed(2)),
      // letter-spacing adds a trailing gap that text-anchor="middle" counts, so shift by half of it
      `<text class="lab" x="${cx + LABEL_SPACING / 2}" y="${LABEL_Y}" text-anchor="middle">${esc(label)}</text>`,
    );
    if (i) {
      const dx = cx - CELL_W / 2 - 15;
      parts.push(`<line class="rule" x1="${dx}" y1="26" x2="${dx}" y2="${H - 26}" stroke="${C.sky}" stroke-opacity="0.35" stroke-width="2" stroke-dasharray="8 6"/>`);
    }
  });

  return svgDoc({
    width: W,
    height: H,
    title: 'Live dials',
    desc: `Live dials, refreshed daily from GitHub. ${stats.projects} public projects, ${stats.releases} releases shipped, ${stats.languages} languages.`,
    fonts: ['Bungee', 'Space Mono'],
    css: CSS,
    body: `${card('dials-lines')}\n${parts.join('\n')}`,
  });
}
