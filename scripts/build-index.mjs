// Формує public/decks/index.json — перелік презентацій для стартової сторінки.
import fs from 'node:fs';
import path from 'node:path';
import { decksDir, listDecks } from './lib/deck.mjs';

const decks = listDecks().map(({ id, meta }) => ({
  id,
  title: meta.title || id,
  author: meta.author || '',
  date: meta.date || '',
  lang: meta.lang || 'uk',
}));
fs.mkdirSync(decksDir, { recursive: true });
fs.writeFileSync(path.join(decksDir, 'index.json'), JSON.stringify(decks, null, 2));
console.log(`✔ Знайдено презентацій: ${decks.length}`);
