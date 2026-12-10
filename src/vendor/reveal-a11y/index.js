/*!
 * reveal-a11y — плагін доступності для Reveal.js.
 * Адаптація оригінального плагіна Marcy Sutton (MIT, https://github.com/marcysutton/reveal-a11y)
 * під API плагінів Reveal.js 4–6. Оригінал: original-helper.js / original-helper.css.
 *
 * Що робить (як в оригіналі):
 *  1. Повністю приховує неактивні слайди від клавіатури та екранних читачів
 *     (Reveal 6 уже ставить `inert` на невидимі слайди; плагін додатково гарантує
 *     `inert` + `aria-hidden` для всіх слайдів, крім поточного, після кожного переходу).
 *  2. Підписує кожен слайд (`aria-label`) — лише якщо підпису ще немає
 *     (у цьому проєкті слайди підписує brand-plugin).
 *  3. «Посилання для пропуску» (skip links): прихована кнопка «Перейти до змісту слайдів»
 *     на початку порядку табуляції та список посилань на всі слайди; з'являються при фокусі,
 *     Esc — сховати, вибір пункту — перехід на слайд і фокус на ньому.
 *
 * Відмінності від оригіналу: без обгортки `.accessibilityWrapper` (ламала б шаблони слайдів),
 * без `innerHTML` (безпечне створення DOM), переходи через API Reveal, українські підписи,
 * вимикається в режимах друку (PDF) і прокрутки.
 */

const DEFAULTS = {
  enabled: true,
  hideInactiveSlides: true,
  labelSlides: true,
  skipLinks: true,
  globalSkipLinkId: 'global-skip-link',
  slideSkipLinksId: 'table-of-contents',
  globalSkipLinkText: 'Перейти до змісту слайдів',
  tocLabel: 'Зміст слайдів',
  tocButtonText: 'Зміст слайдів',
  slideLabel: (h, v) => (v === undefined ? `Слайд ${h + 1}` : `Слайд ${h + 1}, підслайд ${v + 1}`),
};

/** Слайди без вкладених секцій (у порядку показу). */
function leafSlides(reveal) {
  return reveal.getSlides();
}

function slideTitle(section, index) {
  const heading = section.querySelector('h1, h2, h3, h4, h5, h6');
  const text = (heading?.textContent || section.textContent || '').replace(/\s+/g, ' ').trim();
  return `${index + 1}. ${text ? text.slice(0, 60) : 'Без заголовка'}`;
}

export default function RevealA11y(userOptions = {}) {
  let reveal;
  let options;
  const dom = {};

  function isStaticMode() {
    const cfg = reveal.getConfig();
    return reveal.isPrintView?.() || /print-pdf/.test(location.search) || cfg.view === 'scroll' || reveal.isScrollView?.();
  }

  // ---------- 1. Приховування неактивних слайдів ----------
  function hideInactive() {
    const current = reveal.getCurrentSlide();
    for (const section of reveal.getRevealElement().querySelectorAll('.slides section')) {
      const active = section === current || section.contains(current);
      section.toggleAttribute('inert', !active);
      if (active) section.removeAttribute('aria-hidden');
      else section.setAttribute('aria-hidden', 'true');
    }
  }

  // ---------- 2. Підписи слайдів ----------
  function labelSlides() {
    const horizontal = reveal.getRevealElement().querySelectorAll('.slides > section');
    horizontal.forEach((section, h) => {
      const nested = section.querySelectorAll(':scope > section');
      if (nested.length) {
        if (!section.hasAttribute('aria-label')) section.setAttribute('aria-label', options.slideLabel(h));
        nested.forEach((child, v) => {
          if (!child.hasAttribute('aria-label')) child.setAttribute('aria-label', options.slideLabel(h, v));
        });
      } else if (!section.hasAttribute('aria-label')) {
        section.setAttribute('aria-label', options.slideLabel(h));
      }
    });
  }

  // ---------- 3. Посилання для пропуску / зміст ----------
  function buildSkipLinks() {
    const root = reveal.getRevealElement();
    document.getElementById(options.globalSkipLinkId)?.remove();
    root.querySelector(`#${options.slideSkipLinksId}`)?.remove();

    const skip = document.createElement('a');
    skip.id = options.globalSkipLinkId;
    skip.className = 'a11y-skip-link';
    skip.href = `#${options.slideSkipLinksId}`;
    skip.textContent = options.globalSkipLinkText;
    // Перший елемент у порядку Tab на сторінці (раніше за кнопку панелі доступності)
    document.body.prepend(skip);

    const nav = document.createElement('nav');
    nav.id = options.slideSkipLinksId;
    nav.className = 'a11y-toc';
    nav.setAttribute('aria-label', options.tocLabel);
    const list = document.createElement('ol');
    leafSlides(reveal).forEach((section, i) => {
      const { h, v } = reveal.getIndices(section);
      const a = document.createElement('a');
      a.href = `#/${h}${v ? '/' + v : ''}`;
      a.textContent = slideTitle(section, i);
      a.dataset.h = h;
      a.dataset.v = v || 0;
      const li = document.createElement('li');
      li.append(a);
      list.append(li);
    });
    nav.append(list);
    const controls = root.querySelector('.controls');
    if (controls) controls.after(nav);
    else root.append(nav);

    // Видима кнопка «Зміст слайдів» — для тих, хто користується мишею чи сенсорним екраном
    // (в оригіналі зміст з'являвся лише при навігації клавішею Tab)
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'a11y-toc-button';
    button.textContent = options.tocButtonText;
    button.setAttribute('aria-controls', options.slideSkipLinksId);
    button.setAttribute('aria-expanded', 'false');
    const bar = document.querySelector('.a11y-bar');
    if (bar) bar.prepend(button);
    else {
      button.classList.add('is-standalone');
      document.body.append(button);
    }

    dom.skip = skip;
    dom.nav = nav;
    dom.button = button;

    const setOpen = (state) => {
      nav.classList.toggle('is-open', state);
      button.setAttribute('aria-expanded', String(state));
    };
    const show = () => setOpen(true);
    const hideIfOutside = () =>
      setTimeout(() => {
        if (!nav.contains(document.activeElement)) setOpen(false);
      });

    // Натискання кнопки, коли зміст відкритий, закриває його (mousedown — до втрати фокуса змістом)
    let wasOpen = false;
    let openedBy = null; // куди повернути фокус після Esc
    button.addEventListener('mousedown', () => (wasOpen = nav.classList.contains('is-open')));
    button.addEventListener('click', () => {
      if (wasOpen) {
        wasOpen = false;
        setOpen(false);
        return;
      }
      openedBy = button;
      show();
      (nav.querySelector('a[aria-current]') || nav.querySelector('a'))?.focus();
    });

    skip.addEventListener('click', (e) => {
      e.preventDefault();
      openedBy = skip;
      show();
      nav.querySelector('a')?.focus();
    });
    const markCurrent = () => {
      const current = reveal.getCurrentSlide();
      nav.querySelectorAll('a').forEach((a, i) => {
        if (leafSlides(reveal)[i] === current) a.setAttribute('aria-current', 'true');
        else a.removeAttribute('aria-current');
      });
    };
    markCurrent();
    reveal.on('slidechanged', markCurrent);

    nav.addEventListener('focusin', show);
    nav.addEventListener('focusout', hideIfOutside);
    nav.addEventListener('keydown', (e) => {
      // Поки фокус у змісті, клавіші не гортають слайди позаду нього
      e.stopPropagation();
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        (openedBy || skip).focus();
      }
    });
    nav.addEventListener('click', (e) => {
      const a = e.target.closest('a');
      if (!a) return;
      e.preventDefault();
      setOpen(false);
      reveal.slide(Number(a.dataset.h), Number(a.dataset.v));
      // Фокус на сам слайд, щоб екранний читач почав читати його вміст
      requestAnimationFrame(() => {
        const slide = reveal.getCurrentSlide();
        slide.setAttribute('tabindex', '-1');
        slide.focus({ preventScroll: true });
      });
    });
  }

  return {
    id: 'a11y',
    init(deck) {
      reveal = deck;
      options = { ...DEFAULTS, ...(deck.getConfig().a11y || {}), ...userOptions };
      if (!options.enabled) return;

      deck.on('ready', () => {
        if (options.labelSlides) labelSlides();
        if (isStaticMode()) return;
        if (options.hideInactiveSlides) hideInactive();
        if (options.skipLinks) buildSkipLinks();
      });
      if (!isStaticMode() && options.hideInactiveSlides) {
        deck.on('slidechanged', hideInactive);
      }
    },
    destroy() {
      dom.skip?.remove();
      dom.button?.remove();
      dom.nav?.remove();
    },
  };
}
