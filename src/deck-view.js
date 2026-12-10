// Показ презентації (повноекранний режим, друк у PDF) і живий перегляд для редактора.

import Reveal from 'reveal.js';
import RevealMarkdown from 'reveal.js/plugin/markdown';
import RevealNotes from 'reveal.js/plugin/notes';
import RevealA11y from './vendor/reveal-a11y/index.js';
import './vendor/reveal-a11y/reveal-a11y.css';

import brand from './theme/brand.json';
import { parseFrontMatter } from './frontmatter.js';
import { applyBrand, createBrandPlugin, fitSlide } from './brand-plugin.js';
import { applyPrefs, initA11yPanel, loadPrefs } from './a11y-panel.js';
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
  const prefs = printing
    ? loadPrefs()
    : initA11yPanel({
        deckId: id,
        onChange(p) {
          Reveal.configure({ transition: p.reducedMotion ? 'none' : 'slide' });
          requestAnimationFrame(() => {
            Reveal.layout();
            fitSlide(Reveal.getCurrentSlide());
          });
        },
      });
  if (printing) applyPrefs({ ...prefs, theme: 'brand', scale: 1 });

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
    // reveal-a11y — після brand-plugin, щоб використати вже готові підписи слайдів
    plugins: [RevealMarkdown, createBrandPlugin({ brand, deckMeta: meta }), RevealA11y(), RevealNotes],
  });

  localizeControls(revealEl);
  fitSlide(Reveal.getCurrentSlide());
  Reveal.on('slidechanged', (e) => fitSlide(e.currentSlide));
  document.documentElement.dataset.deckReady = 'true';
  window.deck = Reveal; // для автоматизованих тестів (npm run audit / npm run pdf)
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
