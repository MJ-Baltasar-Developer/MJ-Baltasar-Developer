// Words that must never appear in the repo. They are stored base64-encoded so that this file
// (and so the public repo) never spells them out in plain text; they are decoded at runtime.
// To add a word: base64-encode it in a shell and append the string below.
const ENCODED = [
  'Ymljb2wtdQ==',
  'Yml0Y29pbg==',
  'bGlnaHRuaW5n',
  'eGJ0',
  'cGF5bWVudA==',
  'bW9yZWlubGF3',
  'YmFydXR6dQ==',
  'bWFydmVs',
  'ZmFudGFzdGljIGZvdXI=',
  'ZHJhZ29uIGJhbGw=',
  'aGVyYmll',
];

export const forbiddenWords = ENCODED.map((x) => Buffer.from(x, 'base64').toString('utf8'));

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&');

// Case-insensitive; matches any forbidden word.
export const forbiddenPattern = new RegExp(forbiddenWords.map(escapeRe).join('|'), 'i');
