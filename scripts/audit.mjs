// Автоматизований аудит доступності кожного слайда в кожній колірній темі (axe-core + Playwright).
//   npm run audit            — усі презентації
//   npm run audit -- demo    — одна
// Звіти: reports/a11y-<id>.md та reports/a11y-<id>.json

import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { AxeBuilder } from '@axe-core/playwright';
import { listDecks, root } from './lib/deck.mjs';
import { startServer } from './lib/server.mjs';

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const THEMES = [
  ['brand', 'фірмова'],
  ['dark', 'темна'],
  ['contrast', 'висока контрастність'],
];

const only = process.argv[2];
const decks = listDecks().filter((d) => !only || d.id === only);
if (!decks.length) {
  console.error('Презентацій не знайдено.');
  process.exit(1);
}

const server = await startServer();
const browser = await chromium.launch();
let totalProblems = 0;

try {
  for (const deck of decks) {
    const findings = [];
    for (const [theme, themeLabel] of THEMES) {
      const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' });
      await context.addInitScript((t) => {
        localStorage.setItem('univer-a11y', JSON.stringify({ theme: t, scale: 1, readable: false, reducedMotion: true }));
      }, theme);
      const page = await context.newPage();
      await page.goto(`${server.url}?deck=${deck.id}`);
      await page.waitForSelector('html[data-deck-ready]');

      // Елементи інтерфейсу поза слайдами (керування, панель доступності)
      const ui = await new AxeBuilder({ page }).withTags(TAGS).exclude('.reveal .slides').analyze();
      for (const v of ui.violations) findings.push({ theme: themeLabel, slide: 'інтерфейс', v });

      const indices = await page.evaluate(() => window.deck.getSlides().map((s) => window.deck.getIndices(s)));
      for (const { h, v: vi } of indices) {
        await page.evaluate(([h, v]) => window.deck.slide(h, v, -1), [h, vi]);
        await page.waitForTimeout(120);
        const label = await page.evaluate(() => window.deck.getCurrentSlide().getAttribute('aria-label'));
        // Показуємо всі фрагменти, щоб перевірити весь вміст
        await page.evaluate(() => window.deck.getCurrentSlide().querySelectorAll('.fragment').forEach((f) => f.classList.add('visible')));
        const res = await new AxeBuilder({ page }).withTags(TAGS).include('.reveal .slides section.present:not(.stack)').analyze();
        for (const v of res.violations) findings.push({ theme: themeLabel, slide: label, v });

        // Власна перевірка контрасту. axe-core через CSS-трансформації Reveal часто не може
        // визначити фон і відносить такі випадки до «incomplete» — тут фон шукаємо вгору по DOM.
        const lowContrast = await page.evaluate(contrastProbe);
        if (lowContrast.length && !res.violations.some((v) => v.id === 'color-contrast')) {
          findings.push({
            theme: themeLabel,
            slide: label,
            v: {
              id: 'brand-contrast',
              impact: 'serious',
              help: 'Недостатній контраст тексту (перевірка фактичних кольорів)',
              helpUrl: 'https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html',
              nodes: lowContrast.map((n) => ({ target: [n.sel], failureSummary: `\n${n.ratio}:1 (потрібно ${n.need}:1) — ${n.fg} на ${n.bg}` })),
            },
          });
        }

        const { overflow, tooSmall } = await page.evaluate(() => {
          const s = window.deck.getCurrentSlide();
          const r = s.getBoundingClientRect();
          return {
            overflow: s.scrollHeight > s.clientHeight + 2,
            // Слайд має займати помітну частину екрана — інакше axe «нічого не бачить» і пропускає помилки
            tooSmall: r.width < window.innerWidth * 0.5 || r.height < window.innerHeight * 0.5,
          };
        });
        if (tooSmall) {
          findings.push({
            theme: themeLabel,
            slide: label,
            v: { id: 'slide-not-rendered', impact: 'critical', help: 'Слайд не відображається у повному розмірі (помилка верстки)', helpUrl: '', nodes: [] },
          });
        }
        if (overflow) {
          findings.push({
            theme: themeLabel,
            slide: label,
            v: { id: 'slide-overflow', impact: 'moderate', help: 'Вміст не вміщується у слайд навіть після автоматичного ущільнення', helpUrl: '', nodes: [] },
          });
        }
      }
      await context.close();
    }

    totalProblems += findings.length;
    const md = [
      `# Аудит доступності: ${deck.meta.title || deck.id}`,
      '',
      `Дата: ${new Date().toISOString()}  `,
      `Стандарт: WCAG 2.2, рівні A та AA (axe-core). Перевірено слайдів: ${listSlidesCount(deck)} × ${THEMES.length} теми.`,
      '',
      findings.length ? '| Тема | Слайд | Правило | Вплив | Опис | Елементів |\n|---|---|---|---|---|---|' : '**Порушень не виявлено.**',
      ...findings.map(({ theme, slide, v }) => `| ${theme} | ${slide} | ${v.helpUrl ? `[${v.id}](${v.helpUrl})` : v.id} | ${v.impact ?? ''} | ${v.help} | ${v.nodes.length} |`),
      '',
      '> Автоматичні інструменти знаходять приблизно третину проблем доступності. Обов’язково доповніть ручною перевіркою з клавіатурою та екранним читачем (NVDA / VoiceOver).',
      '',
    ].join('\n');
    fs.mkdirSync(path.join(root, 'reports'), { recursive: true });
    fs.writeFileSync(path.join(root, `reports/a11y-${deck.id}.md`), md);
    fs.writeFileSync(
      path.join(root, `reports/a11y-${deck.id}.json`),
      JSON.stringify(findings.map(({ theme, slide, v }) => ({ theme, slide, id: v.id, impact: v.impact, help: v.help, targets: v.nodes.map((n) => n.target) })), null, 2)
    );

    console.log(`${findings.length ? '✖' : '✔'} ${deck.id}: ${findings.length ? `проблем: ${findings.length}` : 'порушень не виявлено'}  → reports/a11y-${deck.id}.md`);
    for (const { theme, slide, v } of findings) {
      console.log(`  [${theme}] ${slide}: ${v.id} (${v.impact}) — ${v.help}`);
      for (const n of v.nodes.slice(0, 3)) console.log(`      ${n.target.join(' ')}  ${n.failureSummary?.split('\n')[1]?.trim() ?? ''}`);
    }
  }

  // Інтерфейс: головна сторінка та редактор у кожній темі
  const uiFindings = [];
  for (const [theme, themeLabel] of THEMES) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    await context.addInitScript((t) => localStorage.setItem('univer-a11y', JSON.stringify({ theme: t, reducedMotion: true })), theme);
    const page = await context.newPage();
    await page.goto(server.url);
    await page.waitForSelector('.deck-list');
    for (const v of (await new AxeBuilder({ page }).withTags(TAGS).analyze()).violations) uiFindings.push({ theme: themeLabel, page: 'головна', v });
    await page.locator('[data-action="copy-sample"]').first().click();
    await page.waitForSelector('.ed-slide-btn');
    await page.waitForTimeout(800);
    for (const v of (await new AxeBuilder({ page }).withTags(TAGS).analyze()).violations) uiFindings.push({ theme: themeLabel, page: 'редактор', v });
    await context.close();
  }
  totalProblems += uiFindings.length;
  console.log(`${uiFindings.length ? '✖' : '✔'} інтерфейс (головна, редактор): ${uiFindings.length ? `проблем: ${uiFindings.length}` : 'порушень не виявлено'}`);
  for (const { theme, page, v } of uiFindings) {
    console.log(`  [${theme}] ${page}: ${v.id} (${v.impact}) — ${v.help}`);
    for (const n of v.nodes.slice(0, 3)) console.log(`      ${n.target.join(' ')}`);
  }
} finally {
  await browser.close();
  await server.close();
}

// Виконується в браузері: знаходить текстові елементи поточного слайда з контрастом нижче норми.
function contrastProbe() {
  const parse = (c) => {
    const m = c.match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    const [r, g, b, a = 1] = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
    return { r, g, b, a };
  };
  const lum = ({ r, g, b }) => {
    const f = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const bgOf = (el) => {
    for (let e = el; e; e = e.parentElement) {
      const c = parse(getComputedStyle(e).backgroundColor);
      if (c && c.a > 0.5) return c;
    }
    return { r: 255, g: 255, b: 255, a: 1 };
  };
  const slide = window.deck.getCurrentSlide();
  const out = [];
  const walker = document.createTreeWalker(slide, NodeFilter.SHOW_TEXT);
  const seen = new Set();
  while (walker.nextNode()) {
    const el = walker.currentNode.parentElement;
    if (!walker.currentNode.textContent.trim() || seen.has(el) || el.closest('aside.notes, [aria-hidden="true"]')) continue;
    seen.add(el);
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || Number(cs.opacity) === 0) continue;
    const fg = parse(cs.color);
    const bg = bgOf(el);
    const [l1, l2] = [lum(fg), lum(bg)].sort((a, b) => b - a);
    const ratio = (l1 + 0.05) / (l2 + 0.05);
    const size = parseFloat(cs.fontSize) / (window.deck.getScale?.() || 1);
    const large = size >= 24 || (size >= 18.66 && Number(cs.fontWeight) >= 700);
    const need = large ? 3 : 4.5;
    if (ratio < need) {
      out.push({ sel: el.tagName.toLowerCase() + (el.className ? '.' + [...el.classList].join('.') : ''), ratio: ratio.toFixed(2), need, fg: cs.color, bg: `rgb(${bg.r}, ${bg.g}, ${bg.b})` });
    }
  }
  return out.slice(0, 10);
}

function listSlidesCount(deck) {
  return deck.body.split(/\r?\n(?:---|--)\r?\n/).length;
}

if (totalProblems) process.exitCode = 1;
