// Експорт презентацій у PDF (з тегами та закладками для доступності).
//   npm run pdf            — усі
//   npm run pdf -- demo    — одна
// Результат: exports/<id>.pdf

import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { listDecks, root } from './lib/deck.mjs';
import { startServer } from './lib/server.mjs';

const brand = JSON.parse(fs.readFileSync(path.join(root, 'brand/tokens.json'), 'utf8'));
const { width, height } = brand.layout;

const only = process.argv[2];
const decks = listDecks().filter((d) => !only || d.id === only);
if (!decks.length) {
  console.error('Презентацій не знайдено.');
  process.exit(1);
}

const server = await startServer();
const browser = await chromium.launch();
fs.mkdirSync(path.join(root, 'exports'), { recursive: true });
try {
  for (const deck of decks) {
    const page = await browser.newPage({ viewport: { width, height } });
    await page.addInitScript(() => localStorage.setItem('univer-a11y', JSON.stringify({ theme: 'brand', reducedMotion: true })));
    await page.goto(`${server.url}?deck=${deck.id}&print-pdf`);
    await page.waitForSelector('html[data-pdf-ready]', { timeout: 30000 });
    await page.evaluate(() => document.fonts.ready);
    const out = path.join(root, 'exports', `${deck.id}.pdf`);
    await page.pdf({ path: out, width: `${width}px`, height: `${height}px`, printBackground: true, preferCSSPageSize: true, tagged: true, outline: true });
    await page.close();
    console.log(`✔ ${path.relative(root, out)}`);
  }
} finally {
  await browser.close();
  await server.close();
}
