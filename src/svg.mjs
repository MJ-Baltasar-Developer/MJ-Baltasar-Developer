import { fontFace } from './fonts.mjs';

const MAX_BYTES = 150000;
const REDUCED_MOTION = '@media (prefers-reduced-motion: reduce) { * { animation: none !important; } }';

// XML-escape text for element content and attribute values.
export function esc(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

// Greedy word wrap. Words are never split; a word longer than maxChars gets its own line.
export function wrapText(text, maxChars) {
  const words = String(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const word of words) {
    if (!line) {
      line = word;
    } else if (line.length + 1 + word.length <= maxChars) {
      line += ' ' + word;
    } else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

// Full SVG document: title/desc, one <style> (fonts, reduced-motion rule, css), then body.
export function svgDoc({ width, height, title, desc, fonts = [], css = '', body }) {
  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img">`,
    `<title>${esc(title)}</title>`,
    desc ? `<desc>${esc(desc)}</desc>` : '',
    '<style>',
    ...fonts.map((f) => fontFace(f)),
    REDUCED_MOTION,
    css,
    '</style>',
    body,
    '</svg>',
  ];
  return parts.filter((p) => p !== '').join('\n');
}

// ---- checks -------------------------------------------------------------

// Tags, comments and <style> bodies. Only element structure is needed for the checks.
const TAG_RE = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|<!DOCTYPE[^>]*>|<style\b[^>]*>([\s\S]*?)<\/style\s*>|<(\/?)([a-zA-Z][\w:.-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>/g;
const ATTR_RE = /([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
const HIDDEN_STYLE = /(?<![-\w])opacity\s*:\s*0(?![\d.])/i;

function parse(svg) {
  const root = { name: '#document', attrs: {}, children: [], parent: null };
  const css = [];
  let cur = root;
  for (const m of svg.matchAll(TAG_RE)) {
    const [, styleBody, closing, name, attrText, selfClose] = m;
    if (styleBody !== undefined) {
      css.push(styleBody.replace(/\/\*[\s\S]*?\*\//g, ''));
      continue;
    }
    if (!name) continue;
    if (closing) {
      let n = cur;
      while (n && n.name !== name) n = n.parent;
      if (n && n.parent) cur = n.parent;
      continue;
    }
    const attrs = {};
    for (const a of attrText.matchAll(ATTR_RE)) attrs[a[1]] = a[2] ?? a[3];
    const node = { name, attrs, children: [], parent: cur };
    cur.children.push(node);
    if (!selfClose) cur = node;
  }
  return { root, css: css.join('\n') };
}

function* walk(node) {
  for (const child of node.children) {
    yield child;
    yield* walk(child);
  }
}

const hasText = (node) => node.name === 'text' || node.children.some(hasText);

// CSS with every @keyframes block removed (brace-matched), so only ordinary rules remain.
function stripKeyframes(css) {
  let out = '';
  let last = 0;
  const re = /@keyframes\s+[\w-]+\s*\{/g;
  let m;
  while ((m = re.exec(css))) {
    out += css.slice(last, m.index);
    let depth = 1;
    let i = re.lastIndex;
    for (; i < css.length && depth > 0; i++) {
      if (css[i] === '{') depth++;
      else if (css[i] === '}') depth--;
    }
    last = i;
    re.lastIndex = i;
  }
  return out + css.slice(last);
}

// Animation names whose first (0% / from) frame sets opacity:0.
function hiddenFirstFrameKeyframes(css) {
  const names = new Set();
  const re = /@keyframes\s+([\w-]+)\s*\{/g;
  let m;
  while ((m = re.exec(css))) {
    let depth = 1;
    let i = re.lastIndex;
    for (; i < css.length && depth > 0; i++) {
      if (css[i] === '{') depth++;
      else if (css[i] === '}') depth--;
    }
    const body = css.slice(re.lastIndex, i - 1);
    for (const rule of body.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const selectors = rule[1].split(',').map((s) => s.trim());
      if (selectors.some((s) => s === '0%' || s === 'from') && HIDDEN_STYLE.test(rule[2])) {
        names.add(m[1]);
      }
    }
    re.lastIndex = i;
  }
  return names;
}

function animationNames(decls) {
  const out = [];
  const m = /animation(?:-name)?\s*:\s*([^;]+)/i.exec(decls);
  if (!m) return out;
  for (const part of m[1].split(',')) out.push(...part.trim().split(/\s+/));
  return out;
}

// Does a simple selector (.class, #id, tag, *, or a compound of these) match the node?
function matchesCompound(node, compound) {
  const s = compound.replace(/::?[\w-]+(\([^)]*\))?/g, '');
  const tag = /^[\w*]+/.exec(s)?.[0];
  if (tag && tag !== '*' && tag !== node.name) return false;
  const classes = (node.attrs.class || '').split(/\s+/);
  for (const c of s.matchAll(/\.([\w-]+)/g)) if (!classes.includes(c[1])) return false;
  for (const id of s.matchAll(/#([\w-]+)/g)) if (node.attrs.id !== id[1]) return false;
  return true;
}

function matchesSelector(node, selector) {
  const last = selector.trim().split(/[\s>+~]+/).filter(Boolean).pop();
  return last !== undefined && matchesCompound(node, last);
}

function hasHiddenFirstFrame(svg) {
  const { root, css } = parse(svg);
  const all = [...walk(root)];

  // Static opacity:0 on anything that holds text.
  for (const node of all) {
    const hidden = HIDDEN_STYLE.test(node.attrs.style || '') || node.attrs.opacity === '0';
    if (hidden && hasText(node)) return true;
  }

  // SMIL opacity animations whose first value is 0, on an element that holds text.
  for (const node of all) {
    if (node.name !== 'animate' || node.attrs.attributeName !== 'opacity') continue;
    if (!node.parent || !hasText(node.parent)) continue;
    const first = node.attrs.values !== undefined ? node.attrs.values.split(';')[0] : node.attrs.from;
    if (first !== undefined && first.trim() !== '' && Number(first) === 0) return true;
  }

  // Ordinary CSS rules (not keyframes) that set opacity:0 on a selector matching text.
  const rules = [...stripKeyframes(css).matchAll(/([^{}]+)\{([^{}]*)\}/g)];
  const hiddenSelectors = [];
  for (const rule of rules) {
    if (HIDDEN_STYLE.test(rule[2])) hiddenSelectors.push(...rule[1].split(','));
  }

  // Animations that start at opacity 0 and are applied to text (or a group holding text).
  const hiddenNames = hiddenFirstFrameKeyframes(css);
  for (const rule of rules) {
    if (animationNames(rule[2]).some((n) => hiddenNames.has(n))) hiddenSelectors.push(...rule[1].split(','));
  }
  for (const node of all) {
    if (!hasText(node)) continue;
    if (animationNames(node.attrs.style || '').some((n) => hiddenNames.has(n))) return true;
    if (hiddenSelectors.some((sel) => matchesSelector(node, sel))) return true;
  }
  return false;
}

function hasExternalRef(svg) {
  for (const m of svg.matchAll(/\b(?:href|src)\s*=\s*(["'])(.*?)\1/gi)) {
    const val = m[2].trim();
    if (!val.startsWith('#') && !val.startsWith('data:image/')) return true;
  }
  if (/url\(\s*["']?\s*(?:https?:|\/\/)/i.test(svg)) return true;
  if (/@import\b/i.test(svg)) return true;
  return false;
}

// Returns the list of problems; an empty list means the SVG passes.
export function checkSvg(svg) {
  const problems = [];
  if (/<script\b/i.test(svg)) problems.push('script');
  if (/<foreignObject\b/i.test(svg)) problems.push('foreignObject');
  if (hasExternalRef(svg)) problems.push('external-ref');
  if (!/<title>\s*[^<\s][^<]*<\/title>/i.test(svg)) problems.push('no-title');
  if (!/prefers-reduced-motion\s*:\s*reduce[\s\S]*?animation\s*:\s*none/.test(svg)) problems.push('no-reduced-motion');
  if (new TextEncoder().encode(svg).length > MAX_BYTES) problems.push('too-big');
  if (hasHiddenFirstFrame(svg)) problems.push('hidden-first-frame');
  return problems;
}
