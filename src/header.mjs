import { svgDoc, esc } from './svg.mjs';

// "The Broadcast": a 1960s TV title card, 900 x 300. Text is always visible (no fades);
// only the starburst, scan lines, ON AIR blink and the grain seed move.

const W = 900;
const H = 300;
const CX = W / 2;

const C = {
  navy: '#0f1b2d',
  cream: '#f3e7cf',
  mustard: '#e0b23c',
  orange: '#e8712b',
  red: '#b8412c',
  cabinet: '#3a2a20',
  rim: '#6b4a33',
};

// Average advance width as a fraction of the font size, measured in Chromium. Used only
// to size the title pill around its text (there is no layout engine in a build script).
const RIGHTEOUS_EM = 0.515;
const KICKER_SIZE = 24;
const KICKER_SPACING = 0.3 * KICKER_SIZE;
const NAME_SIZE = 80;
const TITLE_SIZE = 30;

// 30 cream wedges (6 degrees on, 6 degrees off) radiating from the origin.
function burstPath(radius = 560, rays = 30) {
  const step = (Math.PI * 2) / rays;
  const pt = (a) => `${(Math.cos(a) * radius).toFixed(1)} ${(Math.sin(a) * radius).toFixed(1)}`;
  let d = '';
  for (let i = 0; i < rays; i++) {
    d += `M0 0L${pt(i * step)}L${pt(i * step + step / 2)}Z`;
  }
  return d;
}

const CSS = `
.burst{animation:spin 40s linear infinite}
.scan{animation:roll 6s linear infinite}
.air{animation:blink 1.2s step-end infinite}
@keyframes spin{to{transform:rotate(360deg)}}
@keyframes roll{to{transform:translateY(300px)}}
@keyframes blink{70%{opacity:1}71%,100%{opacity:0}}
.kick{font-family:'Space Mono Bold';font-size:${KICKER_SIZE}px;letter-spacing:${KICKER_SPACING}px;fill:${C.mustard}}
.nm{font-family:'Bungee';font-size:${NAME_SIZE}px}
.ttl{font-family:'Righteous';font-size:${TITLE_SIZE}px;fill:${C.navy}}
.onair{font-family:'Space Mono';font-weight:400;font-size:20px;letter-spacing:1px;fill:${C.cream}}
`.trim();

export function renderHeader({ name, kicker, title }) {
  const n = esc(name);
  const k = esc(kicker);
  const t = esc(title);

  const pillW = Math.round(String(title).length * TITLE_SIZE * RIGHTEOUS_EM + 52);
  const pillH = 48;
  const pillY = 186;
  const nameY = 162;
  const kickY = 84;
  // letter-spacing adds a trailing gap after the last letter; shift to keep the line centred
  const kickX = CX + KICKER_SPACING / 2;

  const body = `
<defs>
<radialGradient id="screen" cx="50%" cy="45%" r="75%" fx="50%" fy="45%">
<stop offset="0" stop-color="#2a8fa3"/><stop offset="0.45" stop-color="#1f6c7d"/><stop offset="1" stop-color="#0f2f3d"/>
</radialGradient>
<radialGradient id="vignette" cx="50%" cy="50%" r="72%">
<stop offset="0.55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.6"/>
</radialGradient>
<pattern id="lines" width="4" height="4" patternUnits="userSpaceOnUse"><rect y="2" width="4" height="2" fill="#000" fill-opacity="0.2"/></pattern>
<filter id="grain" x="0" y="0" width="100%" height="100%">
<feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="1" result="n"><animate attributeName="seed" values="1;2;3" dur="1.2s" calcMode="discrete" repeatCount="indefinite"/></feTurbulence>
<feColorMatrix type="saturate" values="0"/>
</filter>
<clipPath id="glass"><rect x="14" y="14" width="${W - 28}" height="${H - 28}" rx="38" ry="30"/></clipPath>
</defs>
<rect x="2" y="2" width="${W - 4}" height="${H - 4}" rx="44" ry="38" fill="${C.cabinet}" stroke="${C.rim}" stroke-width="4"/>
<g clip-path="url(#glass)">
<rect x="14" y="14" width="${W - 28}" height="${H - 28}" fill="url(#screen)"/>
<!-- translate sets the rotation centre portably; do not remove -->
<g transform="translate(${CX} ${H / 2})"><g class="burst"><path d="${burstPath()}" fill="${C.cream}" fill-opacity="0.06"/></g></g>
<text class="kick" x="${kickX}" y="${kickY}" text-anchor="middle">${k}</text>
<text class="nm" aria-hidden="true" x="${CX + 8}" y="${nameY + 8}" text-anchor="middle" fill="#000" fill-opacity="0.4">${n}</text>
<text class="nm" aria-hidden="true" x="${CX + 4}" y="${nameY + 4}" text-anchor="middle" fill="${C.red}">${n}</text>
<text class="nm" x="${CX}" y="${nameY}" text-anchor="middle" fill="${C.cream}">${n}</text>
<rect x="${CX - pillW / 2}" y="${pillY}" width="${pillW}" height="${pillH}" rx="${pillH / 2}" fill="${C.orange}"/>
<text class="ttl" x="${CX}" y="${pillY + 33}" text-anchor="middle">${t}</text>
<g class="air"><circle cx="752" cy="48" r="7" fill="${C.red}"/><text class="onair" x="768" y="55">ON AIR</text></g>
<rect x="0" y="-300" width="${W}" height="600" fill="url(#lines)" class="scan"/>
<rect x="14" y="14" width="${W - 28}" height="${H - 28}" fill="#fff" filter="url(#grain)" opacity="0.22" style="mix-blend-mode:overlay"/>
<rect x="14" y="14" width="${W - 28}" height="${H - 28}" fill="url(#vignette)"/>
</g>`.trim();

  return svgDoc({
    width: W,
    height: H,
    title: `${name}: ${title}`,
    desc: `Animated 1960s TV title card. ${kicker}, ${name}, ${title}. ON AIR.`,
    fonts: ['Bungee', 'Righteous', 'Space Mono', 'Space Mono Bold'],
    css: CSS,
    body,
  });
}

// Slim widescreen 900 x 124 TV banner for the zero-scroll GitHub profile README.
export function renderSlimHeader({ name, kicker, title }) {
  const SW = 900;
  const SH = 124;
  const n = esc(name);
  const k = esc(kicker);
  const t = esc(title);

  const slimNameSize = 46;
  const slimTitleSize = 18;
  const pillW = Math.round(String(title).length * slimTitleSize * RIGHTEOUS_EM + 34);
  const pillH = 32;
  const pillX = 398;
  const pillY = 47;

  const slimCss = `
.burst{animation:spin 40s linear infinite}
.scan{animation:roll 6s linear infinite}
.air{animation:blink 1.2s step-end infinite}
@keyframes spin{to{transform:rotate(360deg)}}
@keyframes roll{to{transform:translateY(124px)}}
@keyframes blink{70%{opacity:1}71%,100%{opacity:0}}
.kick{font-family:'Space Mono Bold';font-size:13px;letter-spacing:3px;fill:${C.mustard}}
.nm{font-family:'Bungee';font-size:${slimNameSize}px}
.ttl{font-family:'Righteous';font-size:${slimTitleSize}px;fill:${C.navy}}
.onair{font-family:'Space Mono';font-weight:400;font-size:15px;letter-spacing:1px;fill:${C.cream}}
`.trim();

  const body = `
<defs>
<radialGradient id="screen" cx="50%" cy="45%" r="75%" fx="50%" fy="45%">
<stop offset="0" stop-color="#2a8fa3"/><stop offset="0.45" stop-color="#1f6c7d"/><stop offset="1" stop-color="#0f2f3d"/>
</radialGradient>
<radialGradient id="vignette" cx="50%" cy="50%" r="72%">
<stop offset="0.55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.55"/>
</radialGradient>
<pattern id="lines" width="4" height="4" patternUnits="userSpaceOnUse"><rect y="2" width="4" height="2" fill="#000" fill-opacity="0.2"/></pattern>
<filter id="grain" x="0" y="0" width="100%" height="100%">
<feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="1" result="n"><animate attributeName="seed" values="1;2;3" dur="1.2s" calcMode="discrete" repeatCount="indefinite"/></feTurbulence>
<feColorMatrix type="saturate" values="0"/>
</filter>
<clipPath id="glass"><rect x="10" y="10" width="${SW - 20}" height="${SH - 20}" rx="22" ry="18"/></clipPath>
</defs>
<rect x="2" y="2" width="${SW - 4}" height="${SH - 4}" rx="26" ry="22" fill="${C.cabinet}" stroke="${C.rim}" stroke-width="4"/>
<g clip-path="url(#glass)">
<rect x="10" y="10" width="${SW - 20}" height="${SH - 20}" fill="url(#screen)"/>
<g transform="translate(${SW / 2} ${SH / 2})"><g class="burst"><path d="${burstPath(500, 30)}" fill="${C.cream}" fill-opacity="0.06"/></g></g>
<text class="nm" aria-hidden="true" x="42" y="83" fill="#000" fill-opacity="0.4">${n}</text>
<text class="nm" aria-hidden="true" x="39" y="80" fill="${C.red}">${n}</text>
<text class="nm" x="36" y="77" fill="${C.cream}">${n}</text>
<rect x="${pillX}" y="${pillY}" width="${pillW}" height="${pillH}" rx="${pillH / 2}" fill="${C.orange}"/>
<text class="ttl" x="${pillX + pillW / 2}" y="${pillY + 22}" text-anchor="middle">${t}</text>
<g class="air"><circle cx="776" cy="48" r="5.5" fill="${C.red}"/><text class="onair" x="789" y="53">ON AIR</text></g>
<text class="kick" x="862" y="82" text-anchor="end">${k}</text>
<rect x="0" y="-124" width="${SW}" height="248" fill="url(#lines)" class="scan"/>
<rect x="10" y="10" width="${SW - 20}" height="${SH - 20}" fill="#fff" filter="url(#grain)" opacity="0.2" style="mix-blend-mode:overlay"/>
<rect x="10" y="10" width="${SW - 20}" height="${SH - 20}" fill="url(#vignette)"/>
</g>`.trim();

  return svgDoc({
    width: SW,
    height: SH,
    title: `${name}: ${title}`,
    desc: `Slim animated 1960s TV broadcast banner. ${kicker}, ${name}, ${title}. ON AIR.`,
    fonts: ['Bungee', 'Righteous', 'Space Mono', 'Space Mono Bold'],
    css: slimCss,
    body,
  });
}
