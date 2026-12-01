// Fails when a translation is missing a key, has an extra one, is not valid ICU, or uses different
// placeholders/tags than English. Run: npm run i18n:check
import { readFileSync } from 'node:fs';
import { parse } from '@formatjs/icu-messageformat-parser';

const LOCALES = ['am', 'ti', 'om'];
/** Namespaces that exist only in English: the admin workspace is English-only by design. */
const ENGLISH_ONLY = ['admin'];
const englishOnly = (key) => ENGLISH_ONLY.some((ns) => key === ns || key.startsWith(`${ns}.`));
const load = (l) => JSON.parse(readFileSync(new URL(`../messages/${l}.json`, import.meta.url), 'utf8'));
const flat = (o, p = '') => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? flat(v, `${p}${k}.`) : [[`${p}${k}`, v]]));

/** Argument names ({name}, {n, plural…}) and tag names (<b>) used by a message, via the real ICU parser. */
function tokens(message) {
  const out = new Set();
  const walk = (nodes) => {
    for (const n of nodes) {
      if (n.type >= 1 && n.type <= 6) out.add(`{${n.value}}`); // argument, number, date, time, select, plural
      if (n.type === 8) { out.add(`<${n.value}>`); walk(n.children); } // tag
      if (n.options) for (const o of Object.values(n.options)) walk(o.value);
    }
  };
  walk(parse(message, { ignoreTag: false }));
  return [...out].sort().join(' ');
}

const en = new Map(flat(load('en')));
let problems = 0;
const report = (msg) => { console.error(msg); problems++; };
for (const [k, v] of en) { try { tokens(v); } catch (e) { report(`en: ${k} is not valid ICU: ${e.message}`); } }
for (const l of LOCALES) {
  const tr = new Map(flat(load(l)));
  for (const [k, v] of en) {
    if (englishOnly(k)) continue;
    if (!tr.has(k)) { report(`${l}: missing ${k}`); continue; }
    let a, b;
    try { a = tokens(v); b = tokens(tr.get(k)); } catch (e) { report(`${l}: ${k} is not valid ICU: ${e.message}`); continue; }
    if (a !== b) report(`${l}: ${k} placeholders differ: [${a}] vs [${b}]`);
  }
  for (const k of tr.keys()) {
    if (englishOnly(k)) report(`${l}: ${k} must not be translated (English-only area)`);
    else if (!en.has(k)) report(`${l}: extra key ${k}`);
  }
}
if (problems) { console.error(`\n${problems} problem(s) in translations.`); process.exit(1); }
const translatable = [...en.keys()].filter((k) => !englishOnly(k)).length;
console.log(`Translations complete: ${translatable} keys × ${LOCALES.length} languages (${en.size - translatable} admin keys are English-only).`);
