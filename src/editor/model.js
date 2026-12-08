// Модель презентації для редактора: Markdown ⇄ список слайдів.

import { parseFrontMatter } from '../frontmatter.js';
import { splitSlides } from '../lint.js';

export const LAYOUTS = [
  ['', 'Автоматично'],
  ['layout-title', 'Титульний'],
  ['layout-section', 'Розділ'],
  ['layout-content', 'Текст'],
  ['layout-media', 'Текст і зображення'],
  ['layout-image', 'Зображення'],
  ['layout-quote', 'Цитата'],
];

const LAYOUT_RE = /^<!--\s*\.slide:\s*class="(layout-[a-z]+)"\s*-->\s*$/;

/** @returns {{ meta: object, slides: { content: string, notes: string, layout: string, vertical: boolean }[] }} */
export function parseDeck(markdown) {
  const { meta, body } = parseFrontMatter(markdown);
  const slides = splitSlides(body).map((s) => {
    const lines = s.lines.map((l) => l.text);
    const noteAt = lines.findIndex((l) => /^Notes?:/i.test(l));
    const contentLines = noteAt >= 0 ? lines.slice(0, noteAt) : lines;
    const notes = noteAt >= 0 ? [lines[noteAt].replace(/^Notes?:\s*/i, ''), ...lines.slice(noteAt + 1)].join('\n') : '';
    let layout = '';
    const idx = contentLines.findIndex((l) => LAYOUT_RE.test(l.trim()));
    if (idx >= 0) {
      layout = contentLines[idx].trim().match(LAYOUT_RE)[1];
      contentLines.splice(idx, 1);
    }
    return { content: contentLines.join('\n').trim(), notes: notes.trim(), layout, vertical: s.vertical };
  });
  return { meta, slides: slides.length ? slides : [{ content: '', notes: '', layout: '', vertical: false }] };
}

export function serializeDeck({ meta, slides }) {
  const order = ['title', 'author', 'date', 'lang'];
  const keys = [...order.filter((k) => meta[k] !== undefined), ...Object.keys(meta).filter((k) => !order.includes(k))];
  const fm = `---\n${keys.map((k) => `${k}: ${String(meta[k]).replace(/\n/g, ' ')}`).join('\n')}\n---\n\n`;
  const body = slides
    .map((s, i) => {
      const parts = [];
      if (s.layout) parts.push(`<!-- .slide: class="${s.layout}" -->`);
      parts.push(s.content.trim());
      if (s.notes.trim()) parts.push(`Note:\n${s.notes.trim()}`);
      const text = parts.join('\n\n');
      return i === 0 ? text : `\n\n${s.vertical ? '--' : '---'}\n\n${text}`;
    })
    .join('');
  return fm + body + '\n';
}

/** Короткий підпис слайда для списку: перший заголовок або початок тексту. */
export function slideLabel(slide) {
  const h = slide.content.match(/^#{1,6}\s+(.+)$/m);
  if (h) return h[1].replace(/[*_`]/g, '').trim();
  const text = slide.content
    .replace(/<!--.*?-->/g, '')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '🖼 $1')
    .replace(/[#>*_`-]/g, '')
    .trim();
  return text.split('\n')[0].slice(0, 40) || 'Порожній слайд';
}
