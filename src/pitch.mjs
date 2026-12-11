import { svgDoc, esc, wrapText } from './svg.mjs';

// The one-line pitch card (600 wide) and the contact pills (44 high). Everything is visible in
// the first frame; the only motion is the green dot on the live pill.

const C = {
  navy: '#0f1b2d',
  teal: '#1f7a8c',
  cream: '#f3e7cf',
  orange: '#e8712b',
  green: '#1a7a2a', // from the approved mockup; palette exception
};

// ---- pitch ------------------------------------------------------------------------------

const PITCH_W = 600;
const PITCH_SIZE = 22;
const PITCH_LINE = 34;
const PITCH_PAD = 26; // top and bottom
const PITCH_CHARS = 46;

export function renderPitch(text) {
  const lines = wrapText(text, PITCH_CHARS);
  const height = PITCH_PAD * 2 + lines.length * PITCH_LINE;
  const firstY = PITCH_PAD + PITCH_LINE / 2 + PITCH_SIZE * 0.35;
  const rows = lines
    .map((l, i) => `<text class="p" x="${PITCH_W / 2}" y="${(firstY + i * PITCH_LINE).toFixed(1)}" text-anchor="middle">${esc(l)}</text>`)
    .join('\n');

  // Card inset by 1 unit so the stroke's outer edge stays inside the viewBox when scaled.
  // The scan-line stripe is the header's 4-unit pattern at ~4% opacity: static, drawn as the
  // fill of the card's own rounded shape (inside the stroke), so it is clipped to that shape.
  const cardW = PITCH_W - 5;
  const cardH = height - 5;
  const body = `
<defs><pattern id="lines" width="4" height="4" patternUnits="userSpaceOnUse"><rect y="2" width="4" height="2" fill="#000" fill-opacity="0.04"/></pattern></defs>
<rect class="card" x="2.5" y="2.5" width="${cardW}" height="${cardH}" rx="22" ry="22" fill="${C.navy}" stroke="${C.teal}" stroke-width="3"/>
<rect class="stripes" x="4" y="4" width="${PITCH_W - 8}" height="${height - 8}" rx="20.5" ry="20.5" fill="url(#lines)"/>
${rows}`.trim();

  return svgDoc({
    width: PITCH_W,
    height,
    title: 'Pitch',
    desc: text,
    fonts: ['Josefin Sans'],
    css: `.p{font-family:'Josefin Sans';font-size:${PITCH_SIZE}px;fill:${C.cream}}`,
    body,
  });
}

// ---- pills ------------------------------------------------------------------------------

const PILL_H = 44;
const SHADOW = 4; // hard offset shadow, drawn inside the viewBox
const BORDER = 3;
const PILL_SIZE = 17;
// Average Righteous advance per character (fraction of font size), measured in Chromium:
// OPEN TO ROLES 0.60, Email 0.48, LinkedIn 0.48, Portfolio 0.46. Only used to centre
// icon + label. At 17 px the live pill (the widest per character) still has ~16 units of
// padding each side inside its label.length x 11 + 48 width; 18 px would clip it.
const EM_MIXED = 0.47;
const EM_UPPER = 0.6;
const DOT_R = 6.5;
const ICON_W = 22;
const ICON_GAP = 9;

const CSS_LIVE = '.dot{animation:blink 1.2s step-end infinite}\n@keyframes blink{70%{opacity:1}71%,100%{opacity:0}}';
const CSS_BASE = `.l{font-family:'Righteous';font-size:${PILL_SIZE}px;fill:${C.navy}}\n.in{font-family:'Righteous';font-size:15px;fill:${C.cream}}`;

// Icons are drawn shapes, 22 wide, centred on y = cy, left edge at x.
function icon(kind, x, cy) {
  const t = (inner) => `<g transform="translate(${x.toFixed(1)} ${cy})">${inner}</g>`;
  if (kind === 'email') {
    return t(
      `<rect x="1" y="-7" width="20" height="14" rx="2.5" fill="none" stroke="${C.navy}" stroke-width="2.4" stroke-linejoin="round"/>` +
        `<path d="M2 -6 L11 1.5 L20 -6" fill="none" stroke="${C.navy}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>`,
    );
  }
  if (kind === 'linkedin') {
    return t(
      `<rect x="0" y="-11" width="22" height="22" rx="4.5" fill="${C.navy}"/>` +
        `<text class="in" x="11" y="5.2" text-anchor="middle">in</text>`,
    );
  }
  if (kind === 'portfolio') {
    return t(`<path d="M11 -11 L22 0 L11 11 L0 0 Z" fill="${C.orange}" stroke="${C.navy}" stroke-width="2.4" stroke-linejoin="round"/>`);
  }
  throw new Error(`unknown pill icon: ${kind}`);
}

export function renderPill({ label, variant = 'plain', icon: iconKind } = {}) {
  const live = variant === 'live';
  const width = String(label).length * 11 + 48;
  const bodyW = width - SHADOW;
  const bodyH = PILL_H - SHADOW;
  const cy = bodyH / 2;

  // text width estimate -> centre [icon, gap, text] as one block
  const textW = String(label).length * PILL_SIZE * (live ? EM_UPPER : EM_MIXED);
  const leadW = live ? DOT_R * 2 + 2 : iconKind ? ICON_W : 0;
  const lead = leadW ? leadW + ICON_GAP : 0;
  const blockW = lead + textW;
  const left = (bodyW - blockW) / 2;
  const textX = left + lead + textW / 2;

  let lead_svg = '';
  if (live) {
    lead_svg = `<circle class="dot" cx="${(left + leadW / 2).toFixed(1)}" cy="${cy}" r="${DOT_R}" fill="${C.green}" stroke="${C.navy}" stroke-width="2"/>`;
  } else if (iconKind) {
    lead_svg = icon(iconKind, left, cy);
  }

  const body = `
<rect class="shadow" x="${SHADOW}" y="${SHADOW}" width="${width - SHADOW}" height="${PILL_H - SHADOW}" rx="${bodyH / 2}" fill="${C.orange}"/>
<rect x="${BORDER / 2}" y="${BORDER / 2}" width="${bodyW - BORDER}" height="${bodyH - BORDER}" rx="${(bodyH - BORDER) / 2}" fill="${live ? C.orange : C.cream}" stroke="${C.navy}" stroke-width="${BORDER}"/>
${lead_svg}
<text class="l" x="${textX.toFixed(1)}" y="${(cy + PILL_SIZE * 0.35).toFixed(1)}" text-anchor="middle">${esc(label)}</text>`.trim();

  return svgDoc({
    width,
    height: PILL_H,
    title: label,
    desc: live ? `${label}: open to roles right now` : `${label} contact button`,
    fonts: ['Righteous'],
    css: CSS_BASE + (live ? '\n' + CSS_LIVE : ''),
    body,
  });
}
