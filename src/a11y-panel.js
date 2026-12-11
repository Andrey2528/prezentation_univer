// Панель налаштувань доступності. Відкривається кнопкою в куті екрана або Alt+A.

const STORAGE_KEY = 'univer-a11y';

const media = (q) => window.matchMedia?.(q).matches ?? false;

export const defaultPrefs = () => ({
  theme: media('(prefers-contrast: more)') ? 'contrast' : 'brand',
  scale: 1,
  readable: false,
  reducedMotion: media('(prefers-reduced-motion: reduce)'),
});

export function loadPrefs() {
  try {
    return { ...defaultPrefs(), ...JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') };
  } catch {
    return defaultPrefs();
  }
}

function save(prefs) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    /* приватний режим тощо — налаштування просто не збережуться */
  }
}

export function applyPrefs(prefs) {
  const html = document.documentElement;
  html.classList.toggle('theme-dark', prefs.theme === 'dark');
  html.classList.toggle('theme-contrast', prefs.theme === 'contrast');
  html.classList.toggle('a11y-readable', prefs.readable);
  html.classList.toggle('a11y-reduced-motion', prefs.reducedMotion);
  html.style.setProperty('--a11y-scale', String(prefs.scale));
}

const ICON = `<svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" width="28" height="28"><circle cx="12" cy="4" r="2" fill="currentColor"/><path d="M4 7.5l8 1.5 8-1.5M12 9v5m0 0l-3.5 7M12 14l3.5 7" stroke="currentColor" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

function textModeLink() {
  const scrollView = new URLSearchParams(location.search).get('view') === 'scroll';
  const url = new URL(location.href);
  if (scrollView) url.searchParams.delete('view');
  else url.searchParams.set('view', 'scroll');
  return {
    href: url.pathname + url.search + url.hash,
    text: scrollView ? 'Повернутися до режиму слайдів' : 'Текстовий режим: усі слайди однією сторінкою',
  };
}

// ---------- Сторінка презентації: одна об'єднана панель ----------
//
// Основа — панель плагіна revealjs-a11y (src/vendor/revealjs-a11y): розмір і вибір шрифту,
// інтервали, кольоровий фільтр, підкреслення посилань, текстова версія, вказівник.
// Сюди додаються наші налаштування, яких у плагіні немає: колірні теми, перевірені на
// контраст за брендбуком, вимкнення анімацій і текстовий режим. Висока контрастність
// плагіна прихована — її замінює наша тема «Висока контрастність».

const MENU_ID = 'revealjs-a11y-menu';

/** Кнопка «Доступність» у правому верхньому куті. Повертає prefs для старту Reveal. */
export function initDeckA11y({ getDeck, onChange }) {
  let prefs = loadPrefs();
  // Розмір тексту та інтервали на слайдах регулює плагін — власні не накладаємо
  const applyDeck = () => applyPrefs({ ...prefs, scale: 1, readable: false });
  applyDeck();

  const wrap = document.createElement('div');
  wrap.className = 'a11y a11y--deck';
  wrap.setAttribute('data-prevent-swipe', '');
  wrap.innerHTML = `
    <div class="a11y-bar">
      <button type="button" class="a11y-toggle" aria-haspopup="dialog" aria-controls="${MENU_ID}"
        aria-keyshortcuts="A Alt+A" title="Налаштування доступності (A)">
        ${ICON}<span class="a11y-toggle-text">Доступність</span>
      </button>
    </div>
    <div class="sr-only" aria-live="polite" data-a11y-status></div>`;
  document.body.prepend(wrap);
  const status = wrap.querySelector('[data-a11y-status]');

  // Панель плагіна відкривається його ж клавішею (A)
  const openMenu = () => getDeck()?.triggerKey(65);
  wrap.querySelector('.a11y-toggle').addEventListener('click', openMenu);
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.altKey && e.code === 'KeyA') {
        e.preventDefault();
        e.stopPropagation();
        openMenu();
      }
    },
    true
  );

  const update = (patch, message) => {
    prefs = { ...prefs, ...patch };
    applyDeck();
    save(prefs);
    if (message) status.textContent = message;
    onChange?.(prefs);
  };

  return {
    prefs,
    /** Викликати після Reveal.initialize: додає наші розділи в панель плагіна. */
    extendMenu() {
      const menu = document.getElementById(MENU_ID);
      const body = menu?.querySelector('.revealjs-a11y-menu-body');
      if (!body) return;

      const P = 'revealjs-a11y';
      const section = document.createElement('fieldset');
      section.className = `${P}-menu-group univer-a11y-group`;
      const themes = [
        ['brand', 'Фірмова'],
        ['dark', 'Темна'],
        ['contrast', 'Висока контрастність'],
      ];
      const link = textModeLink();
      section.innerHTML = `
        <legend>Тема та режим</legend>
        <div class="${P}-menu-row univer-a11y-themes" role="radiogroup" aria-labelledby="univer-a11y-theme-label">
          <span class="${P}-menu-label" id="univer-a11y-theme-label">Колірна тема</span>
          ${themes
            .map(
              ([value, label]) =>
                `<label class="univer-a11y-radio"><input type="radio" name="univer-a11y-theme" value="${value}"> ${label}</label>`
            )
            .join('')}
        </div>
        <div class="${P}-menu-row">
          <span class="${P}-menu-label" id="univer-a11y-motion-label">Вимкнути анімації</span>
          <button type="button" role="switch" aria-checked="false" aria-labelledby="univer-a11y-motion-label"
            class="${P}-menu-switch" data-univer="motion">
            <span class="${P}-menu-switch-track" aria-hidden="true"><span class="${P}-menu-switch-thumb" aria-hidden="true"></span></span>
          </button>
        </div>
        <div class="${P}-menu-row">
          <a class="univer-a11y-textmode" href="${link.href}">${link.text}</a>
        </div>`;
      body.prepend(section);

      const motion = section.querySelector('[data-univer="motion"]');
      const sync = () => {
        section.querySelectorAll('input[name="univer-a11y-theme"]').forEach((i) => (i.checked = i.value === prefs.theme));
        motion.setAttribute('aria-checked', String(prefs.reducedMotion));
      };
      section.addEventListener('change', (e) => {
        if (e.target.name === 'univer-a11y-theme') {
          update({ theme: e.target.value }, `Тема: ${e.target.parentElement.textContent.trim()}`);
        }
      });
      motion.addEventListener('click', () => {
        update({ reducedMotion: !prefs.reducedMotion }, prefs.reducedMotion ? 'Анімації увімкнено' : 'Анімації вимкнено');
        sync();
      });

      // «Скинути все» плагіна скидає й наші налаштування
      menu.querySelector(`.${P}-menu-reset`)?.addEventListener('click', () => {
        try { localStorage.removeItem(STORAGE_KEY); } catch { /* ignore */ }
        prefs = defaultPrefs();
        update({});
        sync();
      });

      // Висока контрастність плагіна дублює нашу тему — прибираємо її рядок
      menu.querySelector('[data-setting="high-contrast"]')?.closest(`.${P}-menu-row`)?.remove();

      sync();
    },
  };
}

// ---------- Головна сторінка і редактор: власна панель ----------

/**
 * @param {{ onChange?: (prefs) => void, deckId?: string|null }} opts
 */
export function initA11yPanel({ onChange, deckId } = {}) {
  let prefs = loadPrefs();
  applyPrefs(prefs);

  const scrollView = new URLSearchParams(location.search).get('view') === 'scroll';
  const viewUrl = new URL(location.href);
  if (scrollView) viewUrl.searchParams.delete('view');
  else viewUrl.searchParams.set('view', 'scroll');

  const wrap = document.createElement('div');
  // На сторінці презентації кнопки — у правому верхньому куті (унизу ліворуч — футер слайда)
  wrap.className = deckId ? 'a11y a11y--deck' : 'a11y';
  wrap.setAttribute('data-prevent-swipe', '');
  wrap.innerHTML = `
    <div class="a11y-bar">
      <button type="button" class="a11y-toggle" aria-expanded="false" aria-controls="a11y-panel"
        aria-keyshortcuts="Alt+A" title="Налаштування доступності (Alt+A)">
        ${ICON}<span class="a11y-toggle-text">Доступність</span>
      </button>
    </div>
    <div class="a11y-panel" id="a11y-panel" role="dialog" aria-labelledby="a11y-title" hidden>
      <div class="a11y-head">
        <h2 id="a11y-title">Доступність</h2>
        <button type="button" class="a11y-close" aria-label="Закрити панель">✕</button>
      </div>
      <fieldset>
        <legend>Колірна тема</legend>
        <label><input type="radio" name="a11y-theme" value="brand"> Фірмова</label>
        <label><input type="radio" name="a11y-theme" value="dark"> Темна</label>
        <label><input type="radio" name="a11y-theme" value="contrast"> Висока контрастність</label>
      </fieldset>
      <fieldset>
        <legend>Розмір тексту</legend>
        <label><input type="radio" name="a11y-scale" value="1"> 100 %</label>
        <label><input type="radio" name="a11y-scale" value="1.25"> 125 %</label>
        <label><input type="radio" name="a11y-scale" value="1.5"> 150 %</label>
      </fieldset>
      <fieldset>
        <legend>Інше</legend>
        <label><input type="checkbox" name="a11y-readable"> Режим легкого читання (інтервали, без курсиву)</label>
        <label><input type="checkbox" name="a11y-motion"> Вимкнути анімації</label>
      </fieldset>
      ${deckId ? `<p><a class="a11y-link" href="${viewUrl.pathname + viewUrl.search + viewUrl.hash}">${scrollView ? 'Повернутися до режиму слайдів' : 'Текстовий режим: усі слайди однією сторінкою'}</a></p>` : ''}
      <button type="button" class="a11y-reset">Скинути налаштування</button>
    </div>
    <div class="sr-only" aria-live="polite" data-a11y-status></div>`;
  document.body.prepend(wrap);

  const toggle = wrap.querySelector('.a11y-toggle');
  const panel = wrap.querySelector('.a11y-panel');
  const status = wrap.querySelector('[data-a11y-status]');

  const sync = () => {
    wrap.querySelectorAll('input[name="a11y-theme"]').forEach((i) => (i.checked = i.value === prefs.theme));
    wrap.querySelectorAll('input[name="a11y-scale"]').forEach((i) => (i.checked = Number(i.value) === prefs.scale));
    wrap.querySelector('input[name="a11y-readable"]').checked = prefs.readable;
    wrap.querySelector('input[name="a11y-motion"]').checked = prefs.reducedMotion;
  };

  const update = (patch, message) => {
    prefs = { ...prefs, ...patch };
    applyPrefs(prefs);
    save(prefs);
    sync();
    if (message) status.textContent = message;
    onChange?.(prefs);
  };

  const open = (state) => {
    panel.hidden = !state;
    toggle.setAttribute('aria-expanded', String(state));
    if (state) panel.querySelector('input:checked, input')?.focus();
    else toggle.focus();
  };

  toggle.addEventListener('click', () => open(panel.hidden));
  wrap.querySelector('.a11y-close').addEventListener('click', () => open(false));
  wrap.querySelector('.a11y-reset').addEventListener('click', () => {
    try { localStorage.removeItem(STORAGE_KEY); } catch { /* ignore */ }
    update(defaultPrefs(), 'Налаштування скинуто');
  });

  panel.addEventListener('change', (e) => {
    const t = e.target;
    if (t.name === 'a11y-theme') update({ theme: t.value }, `Тема: ${t.parentElement.textContent.trim()}`);
    if (t.name === 'a11y-scale') update({ scale: Number(t.value) }, `Розмір тексту ${t.parentElement.textContent.trim()}`);
    if (t.name === 'a11y-readable') update({ readable: t.checked });
    if (t.name === 'a11y-motion') update({ reducedMotion: t.checked });
  });

  // Клавіші всередині панелі не повинні перемикати слайди
  wrap.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !panel.hidden) {
      open(false);
      e.preventDefault();
    }
    e.stopPropagation();
  });
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.altKey && e.code === 'KeyA') {
        e.preventDefault();
        e.stopPropagation();
        open(panel.hidden);
      }
    },
    true
  );

  sync();
  return prefs;
}
