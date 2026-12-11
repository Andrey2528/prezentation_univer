// Показ презентації (повноекранний режим, друк у PDF) і живий перегляд для редактора.

import Reveal from 'reveal.js';
import RevealMarkdown from 'reveal.js/plugin/markdown';
import RevealNotes from 'reveal.js/plugin/notes';
import RevealA11y from './vendor/reveal-a11y/index.js';
import './vendor/reveal-a11y/reveal-a11y.css';
// Розширена панель доступності (revealjs-a11y, MIT © Mickaël Canouil) з українським перекладом
import './vendor/revealjs-a11y/a11y.js';
import './vendor/revealjs-a11y/a11y.css';
// Додаткові шрифти для панелі (з кирилицею; завантажуються лише коли їх обрано)
import '@fontsource/noto-sans/400.css';
import '@fontsource/noto-sans/700.css';
import '@fontsource/noto-serif/400.css';
import '@fontsource/noto-serif/700.css';

import brand from './theme/brand.json';
import { parseFrontMatter } from './frontmatter.js';
import { applyBrand, createBrandPlugin, fitSlide } from './brand-plugin.js';
import { applyPrefs, initDeckA11y, loadPrefs } from './a11y-panel.js';
import { assetUrls, getDeck } from './store.js';

const params = new URLSearchParams(location.search);

const baseConfig = () => ({
  width: brand.layout.width,
  height: brand.layout.height,
  margin: 0,
  center: false,
  display: 'flex',
  slideNumber: 'c/t',
  showSlideNumber: 'all',
  backgroundTransition: 'none',
  // У PDF — одна сторінка на слайд (без окремих сторінок для кожного кроку «появи по кліку»)
  pdfSeparateFragments: false,
});

/** Замінює шляхи до зображень у Markdown за допомогою resolve(path) → URL. */
export function resolvePaths(md, resolve) {
  return md
    .replace(/(!\[[^\]]*\]\()([^)\s]+)/g, (m, pre, src) => pre + resolve(src))
    .replace(/(\s(?:src|poster)=")([^"]+)/g, (m, pre, src) => pre + resolve(src));
}

const isAbsolute = (src) => /^(https?:|data:|blob:|\/|#)/.test(src);

/**
 * Завантажує текст презентації.
 *  - «demo»        → зразок з public/decks/demo/slides.md
 *  - «local:<id>»  → презентація, створена у редакторі (IndexedDB)
 */
export async function loadDeckSource(id) {
  if (id.startsWith('local:')) {
    const deck = await getDeck(id.slice(6));
    if (!deck) throw new Error('not found');
    const urls = await assetUrls(deck.id);
    return { text: deck.markdown, resolve: (src) => (isAbsolute(src) ? src : urls[src] ?? src) };
  }
  const res = await fetch(`decks/${encodeURIComponent(id)}/slides.md`);
  if (!res.ok) throw new Error(String(res.status));
  const base = `decks/${id}/`;
  return { text: await res.text(), resolve: (src) => (isAbsolute(src) ? src : base + src) };
}

function buildRevealDom(meta) {
  const revealEl = document.createElement('div');
  revealEl.className = 'reveal';
  revealEl.setAttribute('aria-label', `Презентація: ${meta.title || ''}`);
  const slides = document.createElement('div');
  slides.className = 'slides';
  revealEl.append(slides);
  // Reveal.js розраховує масштаб від батьківського елемента — ним має бути <body>
  document.getElementById('app')?.remove();
  document.body.append(revealEl);
  return { revealEl, slides };
}

function markdownSection(body) {
  const section = document.createElement('section');
  section.setAttribute('data-markdown', '');
  section.setAttribute('data-separator', '\\r?\\n---\\r?\\n');
  section.setAttribute('data-separator-vertical', '\\r?\\n--\\r?\\n');
  const template = document.createElement('textarea');
  template.setAttribute('data-template', '');
  template.textContent = body;
  section.append(template);
  return section;
}

/** Українські підписи для елементів керування Reveal.js. */
function localizeControls(root) {
  const labels = {
    '.navigate-left': 'Попередній слайд',
    '.navigate-right': 'Наступний слайд',
    '.navigate-up': 'Слайд вище',
    '.navigate-down': 'Слайд нижче',
  };
  for (const [sel, label] of Object.entries(labels)) {
    root.querySelector(`.controls ${sel}`)?.setAttribute('aria-label', label);
  }
  root.querySelector('.progress')?.setAttribute('aria-hidden', 'true');
}

// ---------- Показ презентації ----------

export async function renderDeck(id, { onError }) {
  let source;
  try {
    source = await loadDeckSource(id);
  } catch {
    return onError(`Презентацію не знайдено. Можливо, її створено в іншому браузері або на іншому комп'ютері.`);
  }
  const { meta, body } = parseFrontMatter(source.text);
  document.documentElement.lang = meta.lang || 'uk';
  document.title = `${meta.title || 'Презентація'} — ${brand.meta.shortName}`;

  const printing = /print-pdf/.test(location.search);
  const a11y = printing
    ? null
    : initDeckA11y({
        getDeck: () => Reveal,
        onChange(p) {
          Reveal.configure({ transition: p.reducedMotion ? 'none' : 'slide' });
          requestAnimationFrame(() => {
            Reveal.layout();
            fitSlide(Reveal.getCurrentSlide());
          });
        },
      });
  const prefs = a11y?.prefs ?? loadPrefs();
  if (printing) applyPrefs({ ...prefs, theme: 'brand', scale: 1, readable: false });

  const { revealEl, slides } = buildRevealDom(meta);
  slides.append(markdownSection(resolvePaths(body, source.resolve)));

  Reveal.on('pdf-ready', () => {
    document.querySelectorAll('.reveal .slides section').forEach(fitSlide);
    document.documentElement.dataset.pdfReady = 'true';
    // Друк з браузера: кнопка «PDF» відкриває цю сторінку з параметром autoprint
    if (params.has('autoprint')) document.fonts.ready.then(() => setTimeout(() => window.print(), 300));
  });

  await Reveal.initialize({
    ...baseConfig(),
    hash: true,
    controls: true,
    progress: true,
    transition: prefs.reducedMotion ? 'none' : 'slide',
    scrollActivationWidth: 600,
    ...(params.get('view') === 'scroll' ? { view: 'scroll' } : {}),
    // Плагіни доступності — після brand-plugin, щоб використати вже готові підписи слайдів:
    //  - reveal-a11y (Marcy Sutton): «Перейти до змісту» і кнопка «Зміст слайдів»;
    //  - revealjs-a11y (Mickaël Canouil): панель налаштувань, текстова версія, оголошення,
    //    фокус на новому слайді та ізоляція неактивних слайдів (тому в reveal-a11y вона вимкнена).
    plugins: [
      RevealMarkdown,
      createBrandPlugin({ brand, deckMeta: meta }),
      RevealA11y({ hideInactiveSlides: false }),
      window.RevealjsA11y,
      RevealNotes,
    ],
    revealjsA11y: {
      menu: { enabled: true, shortcut: 'a', position: 'right' },
      highContrast: false,
      fontSizeMin: 80,
      fontSizeMax: 200,
      fontFamilies: [
        { name: 'Фірмовий (як у брендбуку)', value: '' },
        { name: 'Noto Sans — без зарубок', value: "'Noto Sans', 'Segoe UI', Arial, sans-serif" },
        { name: 'Noto Serif — із зарубками', value: "'Noto Serif', Georgia, serif" },
        { name: 'Моноширинний', value: 'ui-monospace, Menlo, Consolas, monospace' },
      ],
      pointerIndicator: true,
      transcript: { enabled: true, print: false },
    },
  });
  a11y?.extendMenu();
  watchTextAdjustments(revealEl);

  localizeControls(revealEl);
  fitSlide(Reveal.getCurrentSlide());
  Reveal.on('slidechanged', (e) => fitSlide(e.currentSlide));
  document.documentElement.dataset.deckReady = 'true';
  window.deck = Reveal; // для автоматизованих тестів (npm run audit / npm run pdf)
}

/**
 * Коли користувач збільшує шрифт або інтервали в панелі доступності, текст не повинен
 * автоматично зменшуватися назад (це звело б налаштування нанівець, WCAG 1.4.4/1.4.12).
 * Замість ущільнення слайд стає прокручуваним, а декоративний футер ховається.
 */
function watchTextAdjustments(revealEl) {
  const slidesEl = revealEl.querySelector('.slides');
  const check = () => {
    const size = parseFloat(slidesEl.style.fontSize) || 100;
    // Інтервали і шрифт плагін задає класами *-override (кольоровий фільтр не враховуємо)
    const custom = /revealjs-a11y-(line-height|letter-spacing|word-spacing|font)-override/.test(revealEl.className);
    const enlarged = size > 100 || custom;
    if (document.documentElement.classList.contains('a11y-text-enlarged') === enlarged) return;
    document.documentElement.classList.toggle('a11y-text-enlarged', enlarged);
    requestAnimationFrame(() => fitSlide(Reveal.getCurrentSlide()));
  };
  const observer = new MutationObserver(check);
  observer.observe(slidesEl, { attributes: true, attributeFilter: ['style'] });
  observer.observe(revealEl, { attributes: true, attributeFilter: ['style', 'class'] });
  check();
}

// ---------- Живий перегляд у редакторі (сторінка в iframe) ----------

export async function renderPreview() {
  document.documentElement.classList.add('is-preview');
  applyPrefs(loadPrefs());
  // Тема перегляду змінюється разом із налаштуваннями доступності редактора
  window.addEventListener('storage', () => {
    applyPrefs(loadPrefs());
    requestAnimationFrame(() => Reveal.layout());
  });

  const { revealEl, slides } = buildRevealDom({ title: 'Попередній перегляд' });
  slides.append(markdownSection('## …'));
  await Reveal.initialize({
    ...baseConfig(),
    hash: false,
    controls: false,
    progress: false,
    keyboard: false,
    touch: false,
    transition: 'none',
    viewDistance: 1,
    plugins: [RevealMarkdown],
  });
  const md = Reveal.getPlugin('markdown');

  let queue = Promise.resolve();
  window.addEventListener('message', (e) => {
    if (e.origin !== location.origin || e.data?.type !== 'render') return;
    queue = queue.then(async () => {
      const { markdown, assets, slide } = e.data;
      const { meta, body } = parseFrontMatter(markdown);
      const resolve = (src) => (isAbsolute(src) ? src : assets?.[src] ?? src);
      slides.innerHTML = '';
      slides.append(markdownSection(resolvePaths(body, resolve)));
      await md.processSlides(slides);
      await md.convertSlides();
      applyBrand(revealEl, { brand, deckMeta: meta });
      Reveal.sync();
      const leaves = [...slides.querySelectorAll('section')].filter((s) => !s.querySelector('section'));
      const target = leaves[Math.min(slide ?? 0, leaves.length - 1)];
      if (target) {
        const { h, v } = Reveal.getIndices(target);
        Reveal.slide(h, v ?? 0);
      }
      const overflow = fitSlide(Reveal.getCurrentSlide());
      parent.postMessage({ type: 'rendered', overflow, slide }, location.origin);
    });
  });
  parent.postMessage({ type: 'preview-ready' }, location.origin);
}
