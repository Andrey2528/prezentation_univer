// Оновлення вбудованого плагіна revealjs-a11y (Mickaël Canouil, MIT) з українським перекладом.
//
//   node scripts/vendor-revealjs-a11y.mjs <тека з a11y.js, a11y.css, LICENSE> <версія>
//
// Оригінальні файли беруться з https://github.com/mcanouil/quarto-revealjs-a11y/tree/<версія>/_extensions/a11y
// Рядки інтерфейсу замінюються за словником src/vendor/revealjs-a11y/uk.json (лише точні рядки в лапках).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [srcDir, version = 'unknown'] = process.argv.slice(2);
if (!srcDir) {
  console.error('Вкажіть теку з оригінальними файлами плагіна.');
  process.exit(1);
}

const outDir = path.join(root, 'src/vendor/revealjs-a11y');
const { strings } = JSON.parse(fs.readFileSync(path.join(outDir, 'uk.json'), 'utf8'));

let js = fs.readFileSync(path.join(srcDir, 'a11y.js'), 'utf8');
const missing = [];
for (const [en, uk] of Object.entries(strings)) {
  const needle = `"${en}"`;
  if (!js.includes(needle)) {
    missing.push(en);
    continue;
  }
  js = js.split(needle).join(JSON.stringify(uk));
}

const header = `/* Вбудована копія revealjs-a11y ${version} (https://github.com/mcanouil/quarto-revealjs-a11y),
   MIT © Mickaël Canouil — див. LICENSE. Змінено лише рядки інтерфейсу (переклад: uk.json).
   Не редагуйте вручну: npm-скрипт scripts/vendor-revealjs-a11y.mjs перезаписує цей файл. */\n`;

fs.writeFileSync(path.join(outDir, 'a11y.js'), header + js);
fs.copyFileSync(path.join(srcDir, 'a11y.css'), path.join(outDir, 'a11y.css'));
fs.copyFileSync(path.join(srcDir, 'LICENSE'), path.join(outDir, 'LICENSE'));

console.log(`✔ revealjs-a11y ${version}: перекладено ${Object.keys(strings).length - missing.length} рядків`);
if (missing.length) console.log(`  Не знайдено в цій версії (можна прибрати зі словника): ${missing.join(' | ')}`);
