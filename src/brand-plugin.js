// Плагін Reveal.js, що автоматично застосовує брендбук до слайдів, згенерованих з Markdown.
// Підключається ПІСЛЯ RevealMarkdown: Reveal ініціалізує плагіни послідовно, тож тут
// уже готовий HTML. Працює і в режимі друку (PDF), бо виконується до старту презентації.

const MEDIA = 'img, video, svg, iframe, canvas, figure';

/** Абзац, що містить лише зображення/відео (Markdown обгортає їх у <p>). */
function isMediaBlock(el) {
  if (el.matches(MEDIA)) return true;
  if (el.tagName !== 'P') return false;
  const kids = [...el.children];
  return kids.length > 0 && kids.every((k) => k.matches(MEDIA)) && !el.textContent.trim();
}

/**
 * Автоматичний вибір шаблону слайда за його вмістом.
 * Автор може перевизначити: <!-- .slide: class="layout-section" -->
 */
export function classifySlide(section) {
  const blocks = [...section.children].filter((el) => !el.matches('aside.notes, .brand-footer, .brand-header, .brand-squares'));
  const headings = blocks.filter((el) => /^H[1-6]$/.test(el.tagName));
  const media = blocks.filter(isMediaBlock);
  const rest = blocks.filter((el) => !headings.includes(el) && !media.includes(el));

  if (headings.some((h) => h.tagName === 'H1')) return 'layout-title';
  if (blocks.length && rest.length === 1 && rest[0].tagName === 'BLOCKQUOTE' && !media.length) return 'layout-quote';
  if (media.length && rest.length) return 'layout-media';
  if (media.length) return 'layout-image';
  const shortText = rest.every((el) => el.tagName === 'P') && rest.reduce((n, el) => n + el.textContent.length, 0) < 140;
  if (headings.length === 1 && headings[0].tagName === 'H2' && shortText) return 'layout-section';
  return 'layout-content';
}

function wrapMediaLayout(section) {
  const blocks = [...section.children].filter((el) => !el.matches('aside.notes'));
  const firstHeading = blocks.find((el) => /^H[1-6]$/.test(el.tagName));
  const text = document.createElement('div');
  text.className = 'layout-col layout-col-text';
  const visual = document.createElement('div');
  visual.className = 'layout-col layout-col-visual';
  for (const el of blocks) {
    if (el === firstHeading) continue;
    (isMediaBlock(el) ? visual : text).appendChild(el);
  }
  const cols = document.createElement('div');
  cols.className = 'layout-cols';
  cols.append(text, visual);
  if (firstHeading) firstHeading.after(cols);
  else section.prepend(cols);
}

/** Три квадрати — фірмовий мотив шаблону (жовтий, синій, темно-синій). */
function decorSquares() {
  const el = document.createElement('span');
  el.className = 'brand-squares';
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = '<i></i><i></i><i></i>';
  return el;
}

function slideTitle(section) {
  return section.querySelector('h1, h2, h3')?.textContent.trim() || '';
}

export function createBrandPlugin({ brand, deckMeta }) {
  return {
    id: 'brand',
    init(reveal) {
      applyBrand(reveal.getRevealElement(), { brand, deckMeta });
    },
  };
}

/** Застосовує брендбук до всіх слайдів усередині root (повторно — для живого перегляду в редакторі). */
export function applyBrand(root, { brand, deckMeta }) {
  const leaves = [...root.querySelectorAll('.slides section')].filter((s) => !s.querySelector('section'));
  const total = leaves.length;

  leaves.forEach((section, i) => {
    // 1. Шаблон
    if (![...section.classList].some((c) => c.startsWith('layout-'))) {
      section.classList.add(classifySlide(section));
    }
    if (section.classList.contains('layout-media') && !section.querySelector('.layout-cols')) {
      wrapMediaLayout(section);
    }

    // 2. Зображення: декоративні приховуємо від екранних читачів
    section.querySelectorAll('img').forEach((img) => {
      if (img.getAttribute('aria-hidden') === 'true') img.setAttribute('alt', '');
      img.decoding = 'async';
    });
    // Таблиці: перший рядок — заголовки стовпців
    section.querySelectorAll('table th').forEach((th) => th.setAttribute('scope', 'col'));

    // 3. Семантика слайда (патерн «карусель» з WAI-ARIA APG)
    const title = slideTitle(section);
    section.setAttribute('role', 'group');
    section.setAttribute('aria-roledescription', 'слайд');
    section.setAttribute('aria-label', `${i + 1} з ${total}${title ? ': ' + title : ''}`);

    // 4. Фірмові елементи (за шаблоном презентацій університету)
    if (section.classList.contains('layout-title')) {
      // Титул: герб, назва університету, жовта лінія, далі — назва доповіді
      const body = document.createElement('div');
      body.className = 'brand-title-body';
      [...section.children].filter((el) => !el.matches('aside.notes')).forEach((el) => body.append(el));
      const head = document.createElement('div');
      head.className = 'brand-title-head';
      const logo = document.createElement('img');
      logo.src = brand.meta.logoInverse || brand.meta.logo;
      logo.alt = brand.meta.logoAlt || brand.meta.name;
      logo.className = 'brand-title-logo';
      const org = document.createElement('p');
      org.className = 'brand-title-org';
      org.textContent = brand.meta.name;
      head.append(logo, org);
      section.prepend(head, body);
    } else if (!section.hasAttribute('data-no-footer')) {
      // Шапка і футер повторюються на кожному слайді — для екранних читачів це лише шум
      const header = document.createElement('div');
      header.className = 'brand-header';
      header.setAttribute('aria-hidden', 'true');
      header.textContent = brand.meta.name;
      const footer = document.createElement('div');
      footer.className = 'brand-footer';
      footer.setAttribute('aria-hidden', 'true');
      const text = document.createElement('span');
      text.textContent = [brand.meta.footer, deckMeta.author].filter(Boolean).join(' · ');
      footer.append(decorSquares(), text);
      section.prepend(header);
      section.append(footer);
    }
  });
}

/**
 * Автоматичне ущільнення: якщо вміст не вміщується у слайд, поступово зменшуємо
 * шрифт (не нижче 80 %). Повертає true, якщо слайд усе одно переповнений.
 */
export function fitSlide(section) {
  if (!section || section.classList.contains('stack')) return false;
  section.classList.remove('is-dense', 'is-dense-2');
  delete section.dataset.overflow;
  // Користувач сам збільшив текст у панелі доступності — не зменшуємо, слайд прокручується
  if (document.documentElement.classList.contains('a11y-text-enlarged')) return false;
  const overflows = () => section.scrollHeight > section.clientHeight + 2;
  if (!overflows()) return false;
  section.classList.add('is-dense');
  if (!overflows()) return false;
  section.classList.replace('is-dense', 'is-dense-2');
  if (!overflows()) return false;
  section.dataset.overflow = 'true';
  console.warn(`[brand] Слайд «${section.getAttribute('aria-label')}» переповнений — розділіть його на кілька.`);
  return true;
}
