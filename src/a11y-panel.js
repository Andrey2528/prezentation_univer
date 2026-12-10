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
