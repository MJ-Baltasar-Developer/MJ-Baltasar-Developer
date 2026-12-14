// Writes every page block to assets/ (except dials.svg, which the daily dials job owns).
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { content } from '../src/content.mjs';
import { renderHeader, renderSlimHeader } from '../src/header.mjs';
import { renderPitch, renderPill } from '../src/pitch.mjs';
import { renderProgrammeTitle, renderSlot, renderPlayStrip } from '../src/programme.mjs';
import { renderToolbox, renderSignoff } from '../src/toolbox.mjs';
import { renderProjectCard } from '../src/cards.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const assetsDir = path.join(root, 'assets');

// Map of file name -> SVG text for every generated block.
export function renderAll() {
  const files = {
    'header.svg': renderHeader(content),
    'header-slim.svg': renderSlimHeader(content),
    'pitch.svg': renderPitch(content.pitch),
    'pill-open.svg': renderPill({ label: 'OPEN TO POSITIONS', variant: 'live' }),
    'pill-email.svg': renderPill({ label: 'Email', variant: 'plain', icon: 'email' }),
    'pill-linkedin.svg': renderPill({ label: 'LinkedIn', variant: 'plain', icon: 'linkedin' }),
    'pill-portfolio.svg': renderPill({ label: 'Portfolio', variant: 'plain', icon: 'portfolio' }),
    'programme-title.svg': renderProgrammeTitle(),
  };
  content.slots.forEach((slot, i) => {
    files[`slot-${slot.slug}.svg`] = renderSlot(slot, { last: i === content.slots.length - 1 });
    files[`card-${slot.slug}.svg`] = renderProjectCard(slot);
    if (slot.play) files[`slot-${slot.slug}-play.svg`] = renderPlayStrip(slot);
  });
  files['toolbox.svg'] = renderToolbox(content.toolbox);
  files['signoff.svg'] = renderSignoff(content.signoff);
  return files;
}

export async function build() {
  const files = renderAll();
  await mkdir(assetsDir, { recursive: true });
  const paths = [];
  for (const [name, svg] of Object.entries(files)) {
    const file = path.join(assetsDir, name);
    await writeFile(file, svg.endsWith('\n') ? svg : svg + '\n', 'utf8');
    paths.push(file);
  }
  return paths;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const written = await build();
  for (const p of written) console.log(path.relative(root, p));
}
