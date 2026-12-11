import { writeFileSync, renameSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { collectStats, makeFetchJson } from '../src/stats.mjs';
import { renderDials } from '../src/dials.mjs';
import { checkSvg } from '../src/svg.mjs';

const USER = 'MJ-Baltasar-Developer';
const OUT = fileURLToPath(new URL('../assets/dials.svg', import.meta.url));

// Fetch -> render -> check -> write. Any failure rejects before the file is touched.
export async function updateDials({ fetchJson, user = USER, outFile = OUT, render = renderDials } = {}) {
  const stats = await collectStats(fetchJson, user, { exclude: [user] });
  const svg = render(stats);
  const problems = checkSvg(svg);
  if (problems.length) throw new Error(`dials.svg failed checkSvg: ${problems.join(', ')}`);
  const tmp = `${outFile}.tmp`;
  writeFileSync(tmp, svg);
  renameSync(tmp, outFile); // atomic swap: readers never see a half-written file
  return stats;
}

// Run only when executed directly (npm run dials), not when imported by tests.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const stats = await updateDials({ fetchJson: makeFetchJson(process.env.GITHUB_TOKEN) });
    console.log(`dials updated: ${JSON.stringify(stats)}`);
  } catch (err) {
    console.error(`dials NOT updated: ${err.message}`);
    process.exit(1);
  }
}