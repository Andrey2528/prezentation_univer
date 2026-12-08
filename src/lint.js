// Перевірка презентації на доступність і відповідність брендбуку.
// Спільний модуль: використовується у редакторі (у браузері) і в `npm run lint`.

const MAX_WORDS = 80;
const MAX_BULLETS = 7;
const VAGUE_LINKS = /^(тут|сюди|посилання|детальніше|натисніть тут|here|click here|link|more)$/i;

/**
 * @param {object} o
 * @param {object} o.meta       front matter
 * @param {string} o.body       Markdown без front matter
 * @param {number} [o.offset]   кількість рядків front matter (для номерів рядків)
 * @param {string[]} o.palette  дозволені кольори брендбуку (#RRGGBB)
 * @param {(src: string) => boolean} [o.fileExists]  чи існує локальне зображення
 * @returns {{ level: 'error'|'warn', line: number, slide: number, msg: string }[]}
 */
export function lintDeck({ meta, body, offset = 0, palette = [], fileExists }) {
  const allowed = new Set([...palette, '#FFFFFF', '#000000'].map((c) => c.toUpperCase()));
  const issues = [];
  const add = (level, line, slide, msg) => issues.push({ level, line, slide, msg });

  if (!meta.title) add('error', 1, 0, 'Не вказано назву презентації (WCAG 2.4.2).');
  if (!meta.lang) add('error', 1, 0, 'Не вказано мову презентації, напр. «uk» (WCAG 3.1.1).');

  const slides = splitSlides(body, offset);

  slides.forEach((slide, idx) => {
    const n = idx + 1;
    const noteAt = slide.lines.findIndex((l) => /^Notes?:/i.test(l.text));
    const content = noteAt >= 0 ? slide.lines.slice(0, noteAt) : slide.lines;
    if (!content.some((l) => l.text.trim())) {
      add('warn', slide.start, n, `Слайд ${n} порожній.`);
      return;
    }

    let inCode = false;
    const headings = [];
    let words = 0;
    let bullets = 0;
    const block = content.map((l) => l.text).join('\n');

    for (const { text, lineNo } of content) {
      if (/^```/.test(text)) {
        inCode = !inCode;
        continue;
      }
      if (inCode) continue;

      const h = text.match(/^(#{1,6})\s+\S/);
      if (h) headings.push({ level: h[1].length, lineNo });

      for (const m of text.matchAll(/!\[([^\]]*)\]\(([^)\s]+)/g)) {
        const [, alt, src] = m;
        const decorative = /aria-hidden="true"|role="presentation"/.test(text);
        if (!alt.trim() && !decorative) {
          add('error', lineNo, n, `Слайд ${n}: зображення без опису (альтернативного тексту) (WCAG 1.1.1).`);
        }
        if (/^(img\.|image|картинка|зображення|фото|picture|screenshot)/i.test(alt.trim())) {
          add('warn', lineNo, n, `Слайд ${n}: опис «${alt}» не пояснює, що зображено.`);
        }
        if (fileExists && !/^(https?:|data:|\/|blob:)/.test(src) && !fileExists(src)) {
          add('error', lineNo, n, `Слайд ${n}: файл зображення не знайдено: ${src}`);
        }
      }
      for (const m of text.matchAll(/<img\b[^>]*>/gi)) {
        if (!/\balt\s*=/.test(m[0])) add('error', lineNo, n, `Слайд ${n}: <img> без атрибута alt (WCAG 1.1.1).`);
      }
      if (/<video\b/i.test(text)) {
        if (!/<track\b[^>]*kind="(captions|subtitles)"/i.test(block)) {
          add('error', lineNo, n, `Слайд ${n}: відео без субтитрів (WCAG 1.2.2).`);
        }
        if (/\bautoplay\b/i.test(text) && !/\bmuted\b/i.test(text)) {
          add('warn', lineNo, n, `Слайд ${n}: відео автоматично відтворюється зі звуком (WCAG 1.4.2).`);
        }
      }
      if (/<(blink|marquee)\b/i.test(text)) add('error', lineNo, n, `Слайд ${n}: блимаючий або рухомий текст (WCAG 2.2.2).`);
      for (const m of text.matchAll(/(?<!!)\[([^\]]+)\]\(([^)]+)\)/g)) {
        if (VAGUE_LINKS.test(m[1].trim())) add('warn', lineNo, n, `Слайд ${n}: текст посилання «${m[1]}» не пояснює, куди воно веде (WCAG 2.4.4).`);
      }
      if (/style=|color|background/i.test(text)) {
        for (const m of text.matchAll(/#[0-9a-f]{6}\b|#[0-9a-f]{3}\b/gi)) {
          let hex = m[0].toUpperCase();
          if (hex.length === 4) hex = '#' + [...hex.slice(1)].map((c) => c + c).join('');
          if (!allowed.has(hex)) add('warn', lineNo, n, `Слайд ${n}: колір ${m[0]} не з брендбуку.`);
        }
      }
      if (/font-family\s*:/i.test(text)) add('warn', lineNo, n, `Слайд ${n}: власний шрифт замість шрифту брендбуку.`);

      if (/^\s*([-*+]|\d+\.)\s+/.test(text)) bullets++;
      if (!/^\s*</.test(text)) {
        words += text
          .replace(/<!--.*?-->/g, '')
          .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
          .split(/\s+/)
          .filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
      }
    }

    if (!headings.length) add('warn', slide.start, n, `Слайд ${n}: немає заголовка — людям з екранними читачами важко орієнтуватися (WCAG 2.4.6).`);
    for (let i = 1; i < headings.length; i++) {
      if (headings[i].level - headings[i - 1].level > 1) {
        add('warn', headings[i].lineNo, n, `Слайд ${n}: пропущено рівень заголовка (WCAG 1.3.1).`);
      }
    }
    if (words > MAX_WORDS) add('warn', slide.start, n, `Слайд ${n}: ${words} слів — забагато тексту для одного слайда (рекомендовано до ${MAX_WORDS}).`);
    if (bullets > MAX_BULLETS) add('warn', slide.start, n, `Слайд ${n}: ${bullets} пунктів списку (рекомендовано до ${MAX_BULLETS}).`);
  });

  return issues.sort((a, b) => a.line - b.line);
}

/** Ділить Markdown на слайди за роздільниками --- та -- (поза блоками коду). */
export function splitSlides(body, offset = 0) {
  const slides = [];
  let cur = { start: offset + 1, lines: [], vertical: false };
  let inCode = false;
  body.split(/\r?\n/).forEach((text, i) => {
    const lineNo = offset + i + 1;
    if (/^```/.test(text)) inCode = !inCode;
    const sep = !inCode && text.match(/^(---|--)\s*$/);
    if (sep) {
      slides.push(cur);
      cur = { start: lineNo + 1, lines: [], vertical: sep[1] === '--' };
    } else cur.lines.push({ text, lineNo });
  });
  slides.push(cur);
  return slides;
}
