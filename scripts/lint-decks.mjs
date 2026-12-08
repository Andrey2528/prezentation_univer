// Статична перевірка презентацій-зразків (public/decks) на доступність і відповідність брендбуку.
// Правила — у src/lint.js (ті самі використовує вебредактор).
//   npm run lint            — усі
//   npm run lint -- demo    — одна

import fs from 'node:fs';
import path from 'node:path';
import { listDecks, root } from './lib/deck.mjs';
import { lintDeck, splitSlides } from '../src/lint.js';

const tokens = JSON.parse(fs.readFileSync(path.join(root, 'brand/tokens.json'), 'utf8'));
const palette = Object.values(tokens.color);

const only = process.argv[2];
const decks = listDecks().filter((d) => !only || d.id === only);
if (!decks.length) {
  console.error(only ? `Презентацію «${only}» не знайдено.` : 'Презентацій не знайдено в public/decks/.');
  process.exit(1);
}

let errors = 0;
let warnings = 0;
for (const deck of decks) {
  const rel = path.relative(root, deck.file);
  const issues = lintDeck({
    meta: deck.meta,
    body: deck.body,
    offset: deck.offset,
    palette,
    fileExists: (src) => fs.existsSync(path.join(path.dirname(deck.file), src)),
  });
  const e = issues.filter((i) => i.level === 'error').length;
  errors += e;
  warnings += issues.length - e;
  console.log(`${e ? '✖' : '✔'} ${deck.id}  (${splitSlides(deck.body).length} слайдів, помилок: ${e}, попереджень: ${issues.length - e})`);
  for (const i of issues) console.log(`  ${i.level === 'error' ? '✖' : '⚠'} ${rel}:${i.line}  ${i.msg}`);
}
console.log(`\nУсього: помилок ${errors}, попереджень ${warnings}`);
if (errors) process.exitCode = 1;
