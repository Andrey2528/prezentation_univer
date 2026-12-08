// Створює нову презентацію з шаблону:  npm run new -- <id> "Назва презентації"
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { decksDir, root } from './lib/deck.mjs';

const [id, ...titleParts] = process.argv.slice(2);
if (!id || !/^[a-z0-9][a-z0-9-]*$/.test(id)) {
  console.error('Використання: npm run new -- <id-латиницею> "Назва презентації"');
  console.error('Приклад:      npm run new -- lecture-01 "Вступ до дисципліни"');
  process.exit(1);
}
const dir = path.join(decksDir, id);
if (fs.existsSync(dir)) {
  console.error(`Презентація «${id}» вже існує: ${path.relative(root, dir)}`);
  process.exit(1);
}
const title = titleParts.join(' ') || 'Нова презентація';
const today = new Date().toISOString().slice(0, 10);

fs.mkdirSync(path.join(dir, 'img'), { recursive: true });
fs.writeFileSync(
  path.join(dir, 'slides.md'),
  `---
title: ${title}
author: Прізвище Ім'я
date: ${today}
lang: uk
---

# ${title}

Прізвище Ім'я, посада

---

## План

1. Перший пункт
2. Другий пункт
3. Третій пункт

Note:
Нотатки доповідача — їх видно в режимі доповідача (клавіша S).

---

## Розділ 1

---

## Слайд із текстом

- Теза перша
- Теза друга

---

## Дякую за увагу!

Запитання?
`
);
execFileSync(process.execPath, [path.join(root, 'scripts/build-index.mjs')], { stdio: 'inherit' });
console.log(`✔ Створено ${path.relative(root, dir)}/slides.md`);
console.log(`  Відкрити: npm run dev, далі  http://localhost:5173/?deck=${id}`);
