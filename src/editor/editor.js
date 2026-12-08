// Вебредактор презентацій: список слайдів, текст слайда з панеллю форматування,
// живий перегляд у фірмовому стилі та перевірка доступності в реальному часі.

import brand from '../theme/brand.json';
import { initA11yPanel } from '../a11y-panel.js';
import { parseFrontMatter } from '../frontmatter.js';
import { lintDeck } from '../lint.js';
import * as store from '../store.js';
import { esc, download, slugify, openDialog, confirmDialog } from '../ui.js';
import { LAYOUTS, parseDeck, serializeDeck, slideLabel } from './model.js';

const palette = Object.values(brand.palette.brand);

let deck; // запис зі сховища
let model; // { meta, slides }
let current = 0;
let assets = {}; // { 'img/x.png': 'blob:…' }
let el = {};
let previewReady = false;

export async function renderEditor(id) {
  deck = await store.getDeck(id);
  const app = document.getElementById('app');
  if (!deck) {
    app.innerHTML = `<main class="home-main"><h1>Презентацію не знайдено</h1><p>Можливо, її створено в іншому браузері. <a href="./">До переліку презентацій</a></p></main>`;
    return;
  }
  document.body.classList.add('editor-page');
  model = parseDeck(deck.markdown);
  assets = await store.assetUrls(deck.id);
  initA11yPanel();

  app.innerHTML = template();
  el = {
    title: app.querySelector('#ed-title'),
    author: app.querySelector('#ed-author'),
    status: app.querySelector('.ed-status'),
    list: app.querySelector('.ed-slides ol'),
    text: app.querySelector('#ed-text'),
    notes: app.querySelector('#ed-notes'),
    layout: app.querySelector('#ed-layout'),
    textLabel: app.querySelector('#ed-text-label'),
    frame: app.querySelector('.ed-preview iframe'),
    overflow: app.querySelector('.ed-overflow'),
    checks: app.querySelector('.ed-checks-list'),
    checksSummary: app.querySelector('.ed-checks-summary'),
    announcer: app.querySelector('.ed-announcer'),
  };
  el.title.value = model.meta.title || deck.title || '';
  el.author.value = model.meta.author || '';
  document.title = `${el.title.value || 'Без назви'} — редактор`;

  bindEvents(app);
  renderList();
  selectSlide(0, { focus: false });
  runChecks();
}

function template() {
  const layoutOptions = LAYOUTS.map(([v, n]) => `<option value="${v}">${esc(n)}</option>`).join('');
  return `
  <header class="ed-header">
    <a class="btn btn-ghost" href="./">← Усі презентації</a>
    <div class="ed-meta">
      <label class="ed-field">Назва
        <input id="ed-title" autocomplete="off">
      </label>
      <label class="ed-field">Автор
        <input id="ed-author" autocomplete="off">
      </label>
    </div>
    <span class="ed-status" role="status" aria-live="polite">Збережено</span>
    <div class="ed-header-actions">
      <button type="button" class="btn btn-primary" data-action="show">▶ Показати</button>
      <button type="button" class="btn" data-action="pdf">PDF</button>
      <button type="button" class="btn" data-action="export">Зберегти файл</button>
    </div>
  </header>

  <main class="ed-main" id="main">
    <nav class="ed-slides" aria-label="Слайди">
      <h2 class="ed-panel-title">Слайди</h2>
      <ol></ol>
      <div class="ed-slide-actions">
        <button type="button" class="btn btn-primary" data-action="add">＋ Новий слайд</button>
        <div class="ed-slide-tools" role="group" aria-label="Дії з поточним слайдом">
          <button type="button" class="btn btn-icon" data-action="up" aria-label="Перемістити слайд вище" title="Вище">↑</button>
          <button type="button" class="btn btn-icon" data-action="down" aria-label="Перемістити слайд нижче" title="Нижче">↓</button>
          <button type="button" class="btn btn-icon" data-action="dup" aria-label="Дублювати слайд" title="Дублювати">⧉</button>
          <button type="button" class="btn btn-icon btn-danger-text" data-action="del" aria-label="Видалити слайд" title="Видалити">🗑</button>
        </div>
      </div>
    </nav>

    <section class="ed-edit" aria-labelledby="ed-text-label">
      <div class="ed-edit-top">
        <h2 class="ed-panel-title" id="ed-text-label">Слайд 1</h2>
        <label class="ed-layout">Шаблон
          <select id="ed-layout">${layoutOptions}</select>
        </label>
      </div>
      <div class="ed-toolbar" role="toolbar" aria-label="Форматування" aria-controls="ed-text">
        <button type="button" class="btn btn-tool" data-fmt="h2" title="Заголовок слайда">Заголовок</button>
        <button type="button" class="btn btn-tool" data-fmt="h3" title="Підзаголовок">Підзаголовок</button>
        <button type="button" class="btn btn-tool" data-fmt="bold" title="Жирний (Ctrl+B)" aria-keyshortcuts="Control+B"><b>Ж</b></button>
        <button type="button" class="btn btn-tool" data-fmt="italic" title="Курсив (Ctrl+I)" aria-keyshortcuts="Control+I"><i>К</i></button>
        <button type="button" class="btn btn-tool" data-fmt="ul" title="Маркований список">• Список</button>
        <button type="button" class="btn btn-tool" data-fmt="ol" title="Нумерований список">1. Список</button>
        <button type="button" class="btn btn-tool" data-fmt="link" title="Посилання (Ctrl+K)" aria-keyshortcuts="Control+K">Посилання</button>
        <button type="button" class="btn btn-tool" data-fmt="image" title="Вставити зображення">Зображення</button>
        <button type="button" class="btn btn-tool" data-fmt="table" title="Вставити таблицю">Таблиця</button>
        <button type="button" class="btn btn-tool" data-fmt="quote" title="Цитата">Цитата</button>
        <button type="button" class="btn btn-tool" data-fmt="code" title="Блок коду">Код</button>
        <button type="button" class="btn btn-tool" data-fmt="fragment" title="Рядок з'являтиметься по кліку">Поява по кліку</button>
      </div>
      <textarea id="ed-text" class="ed-text" spellcheck="true" lang="uk" aria-labelledby="ed-text-label" aria-describedby="ed-help"></textarea>
      <details class="ed-help" id="ed-help">
        <summary>Підказки з оформлення</summary>
        <ul>
          <li><code>## Заголовок</code> — заголовок слайда, <code># Заголовок</code> — титульний слайд</li>
          <li><code>- пункт</code> — список, <code>**текст**</code> — жирний</li>
          <li>Зображення можна вставити кнопкою, перетягнути у поле або вставити з буфера (Ctrl+V)</li>
          <li>Шаблон слайда обирається автоматично за вмістом; змінити його можна в полі «Шаблон»</li>
        </ul>
      </details>
      <label class="ed-notes-label" for="ed-notes">Нотатки доповідача <small>(видно лише вам у режимі доповідача — клавіша S)</small></label>
      <textarea id="ed-notes" class="ed-notes" rows="3" spellcheck="true" lang="uk"></textarea>
    </section>

    <section class="ed-preview" aria-labelledby="ed-preview-title">
      <h2 class="ed-panel-title" id="ed-preview-title">Попередній перегляд</h2>
      <div class="ed-frame">
        <iframe src="./?preview" title="Попередній перегляд поточного слайда"></iframe>
      </div>
      <p class="ed-overflow" role="status" hidden>⚠ Текст не вміщується на слайд — скоротіть його або розділіть на два слайди.</p>
      <section class="ed-checks" aria-labelledby="ed-checks-title">
        <h2 class="ed-panel-title" id="ed-checks-title">Перевірка доступності <span class="ed-checks-summary"></span></h2>
        <ul class="ed-checks-list"></ul>
      </section>
    </section>
  </main>
  <div class="sr-only ed-announcer" aria-live="assertive"></div>`;
}

// ---------- Події ----------

function bindEvents(app) {
  el.title.addEventListener('input', () => {
    model.meta.title = el.title.value;
    document.title = `${el.title.value || 'Без назви'} — редактор`;
    changed();
  });
  el.author.addEventListener('input', () => {
    model.meta.author = el.author.value;
    changed();
  });
  el.text.addEventListener('input', () => {
    model.slides[current].content = el.text.value;
    updateListItem(current);
    changed();
  });
  el.notes.addEventListener('input', () => {
    model.slides[current].notes = el.notes.value;
    changed({ preview: false });
  });
  el.layout.addEventListener('change', () => {
    model.slides[current].layout = el.layout.value;
    changed();
  });

  el.list.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-index]');
    if (btn) selectSlide(Number(btn.dataset.index), { focus: false });
  });
  // Стрілки вгору/вниз у списку слайдів
  el.list.addEventListener('keydown', (e) => {
    const btn = e.target.closest('button[data-index]');
    if (!btn) return;
    const i = Number(btn.dataset.index);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const next = Math.max(0, Math.min(model.slides.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)));
      if (e.altKey) moveSlide(i, next);
      else selectSlide(next, { focus: 'list' });
    }
  });

  app.addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-action], button[data-fmt]');
    if (!btn) return;
    if (btn.dataset.fmt) return format(btn.dataset.fmt);
    const a = btn.dataset.action;
    if (a === 'add') addSlide();
    if (a === 'dup') duplicateSlide();
    if (a === 'del') deleteSlide();
    if (a === 'up') moveSlide(current, current - 1);
    if (a === 'down') moveSlide(current, current + 1);
    if (a === 'show') {
      await flushSave();
      window.open(`./?deck=local:${deck.id}#/${current}`, '_blank', 'noopener');
    }
    if (a === 'pdf') {
      await flushSave();
      window.open(`./?deck=local:${deck.id}&print-pdf&autoprint`, '_blank', 'noopener');
    }
    if (a === 'export') {
      await flushSave();
      download(`${slugify(model.meta.title)}.md`, await store.exportMarkdown(deck));
      announce('Файл презентації збережено.');
    }
  });

  el.text.addEventListener('keydown', (e) => {
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'b') (e.preventDefault(), format('bold'));
    if (mod && e.key.toLowerCase() === 'i') (e.preventDefault(), format('italic'));
    if (mod && e.key.toLowerCase() === 'k') (e.preventDefault(), format('link'));
  });

  // Вставка/перетягування зображень
  el.text.addEventListener('paste', (e) => {
    const file = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith('image/'));
    if (file) {
      e.preventDefault();
      insertImage(file);
    }
  });
  el.text.addEventListener('dragover', (e) => e.preventDefault());
  el.text.addEventListener('drop', (e) => {
    const file = [...(e.dataTransfer?.files ?? [])].find((f) => f.type.startsWith('image/'));
    if (file) {
      e.preventDefault();
      insertImage(file);
    }
  });

  window.addEventListener('message', (e) => {
    if (e.origin !== location.origin) return;
    if (e.data?.type === 'preview-ready') {
      previewReady = true;
      sendPreview();
    }
    if (e.data?.type === 'rendered' && e.data.slide === current) el.overflow.hidden = !e.data.overflow;
  });
  window.addEventListener('beforeunload', () => saveNow());
}

// ---------- Слайди ----------

function renderList() {
  el.list.innerHTML = model.slides
    .map(
      (s, i) => `<li><button type="button" class="ed-slide-btn" data-index="${i}">
        <span class="ed-slide-num" aria-hidden="true">${i + 1}</span>
        <span class="ed-slide-name"></span>
      </button></li>`
    )
    .join('');
  model.slides.forEach((_, i) => updateListItem(i));
  markCurrent();
}

function updateListItem(i) {
  const btn = el.list.querySelector(`[data-index="${i}"]`);
  if (!btn) return;
  const label = slideLabel(model.slides[i]);
  btn.querySelector('.ed-slide-name').textContent = label;
  btn.setAttribute('aria-label', `Слайд ${i + 1}: ${label}`);
}

function markCurrent() {
  el.list.querySelectorAll('button[data-index]').forEach((b) => {
    const on = Number(b.dataset.index) === current;
    b.classList.toggle('is-current', on);
    if (on) b.setAttribute('aria-current', 'true');
    else b.removeAttribute('aria-current');
  });
}

function selectSlide(i, { focus } = {}) {
  current = Math.max(0, Math.min(model.slides.length - 1, i));
  const s = model.slides[current];
  el.text.value = s.content;
  el.notes.value = s.notes;
  el.layout.value = s.layout;
  el.textLabel.textContent = `Слайд ${current + 1} з ${model.slides.length}`;
  el.overflow.hidden = true;
  markCurrent();
  sendPreview();
  if (focus === 'list') el.list.querySelector(`[data-index="${current}"]`)?.focus();
  if (focus === 'text') el.text.focus();
}

function addSlide() {
  model.slides.splice(current + 1, 0, { content: '## Новий слайд\n\n- ', notes: '', layout: '', vertical: false });
  renderList();
  selectSlide(current + 1);
  el.text.focus();
  el.text.setSelectionRange(3, 14); // виділяємо «Новий слайд», щоб одразу ввести заголовок
  changed();
  announce(`Додано слайд ${current + 1}.`);
}

function duplicateSlide() {
  model.slides.splice(current + 1, 0, { ...model.slides[current] });
  renderList();
  selectSlide(current + 1, { focus: 'list' });
  changed();
  announce(`Слайд продубльовано. Тепер це слайд ${current + 1}.`);
}

async function deleteSlide() {
  if (model.slides.length === 1) return announce('Не можна видалити єдиний слайд.');
  const label = slideLabel(model.slides[current]);
  if (!(await confirmDialog('Видалити слайд?', `Слайд ${current + 1} «${label}» буде видалено.`))) return;
  model.slides.splice(current, 1);
  if (current === 0 && model.slides[0]) model.slides[0].vertical = false;
  renderList();
  selectSlide(Math.min(current, model.slides.length - 1), { focus: 'list' });
  changed();
  announce(`Слайд «${label}» видалено.`);
}

function moveSlide(from, to) {
  if (to < 0 || to >= model.slides.length || from === to) return;
  const [s] = model.slides.splice(from, 1);
  model.slides.splice(to, 0, s);
  model.slides[0].vertical = false;
  renderList();
  selectSlide(to, { focus: 'list' });
  changed();
  announce(`Слайд переміщено на позицію ${to + 1}.`);
}

// ---------- Форматування ----------

/** Вставка тексту зі збереженням історії «Скасувати» (Ctrl+Z). */
function insertText(text, selectFrom, selectTo) {
  el.text.focus();
  const start = el.text.selectionStart;
  if (!document.execCommand?.('insertText', false, text)) {
    el.text.setRangeText(text, el.text.selectionStart, el.text.selectionEnd, 'end');
    el.text.dispatchEvent(new Event('input'));
  }
  if (selectFrom !== undefined) el.text.setSelectionRange(start + selectFrom, start + (selectTo ?? selectFrom));
}

function wrap(before, after, placeholder) {
  const { selectionStart: a, selectionEnd: b, value } = el.text;
  const sel = value.slice(a, b) || placeholder;
  insertText(before + sel + after, before.length, before.length + sel.length);
}

/** Додає префікс до кожного виділеного рядка (списки, заголовки, цитати). */
function prefixLines(makePrefix, stripRe) {
  const { value } = el.text;
  const a = value.lastIndexOf('\n', el.text.selectionStart - 1) + 1;
  let b = value.indexOf('\n', el.text.selectionEnd);
  if (b === -1) b = value.length;
  el.text.setSelectionRange(a, b);
  const lines = value.slice(a, b).split('\n');
  const out = lines.map((l, i) => makePrefix(i) + l.replace(stripRe, '')).join('\n');
  insertText(out);
}

/** Вставка блоку з порожніми рядками навколо. */
function insertBlock(text, selectFrom, selectTo) {
  const { selectionStart: a, value } = el.text;
  const before = a === 0 || value.slice(0, a).endsWith('\n\n') ? '' : value.slice(0, a).endsWith('\n') ? '\n' : '\n\n';
  insertText(before + text + '\n', selectFrom !== undefined ? before.length + selectFrom : undefined, selectTo !== undefined ? before.length + selectTo : undefined);
}

async function format(kind) {
  const strip = /^(#{1,6}\s+|[-*+]\s+|\d+\.\s+|>\s?)/;
  switch (kind) {
    case 'h2': return prefixLines(() => '## ', strip);
    case 'h3': return prefixLines(() => '### ', strip);
    case 'bold': return wrap('**', '**', 'жирний текст');
    case 'italic': return wrap('*', '*', 'курсив');
    case 'ul': return prefixLines(() => '- ', strip);
    case 'ol': return prefixLines((i) => `${i + 1}. `, strip);
    case 'quote': return prefixLines(() => '> ', strip);
    case 'code': return insertBlock('```\nкод\n```', 4, 7);
    case 'table': return insertBlock('| Заголовок 1 | Заголовок 2 |\n|---|---|\n| Значення | Значення |\n| Значення | Значення |', 2, 13);
    case 'fragment': {
      const { value } = el.text;
      let end = value.indexOf('\n', el.text.selectionEnd);
      if (end === -1) end = value.length;
      if (/\.element: class="fragment"/.test(value.slice(value.lastIndexOf('\n', end - 1) + 1, end))) return;
      el.text.setSelectionRange(end, end);
      insertText(' <!-- .element: class="fragment" -->');
      return announce('Рядок з’являтиметься по кліку під час показу.');
    }
    case 'link': return insertLink();
    case 'image': return insertImage();
  }
}

async function insertLink() {
  const { selectionStart: a, selectionEnd: b, value } = el.text;
  const selected = value.slice(a, b);
  const result = await openDialog({
    title: 'Вставити посилання',
    submitLabel: 'Вставити',
    body: `
      <label class="field">Текст посилання
        <input name="text" value="${esc(selected)}" required placeholder="Напр.: Розклад занять на сайті університету">
        <small>Опишіть, куди веде посилання. Уникайте «тут» чи «посилання» — так людям з екранними читачами зрозуміліше.</small>
      </label>
      <label class="field">Адреса (URL)
        <input name="url" type="url" required placeholder="https://">
      </label>`,
    onSubmit(data) {
      const text = data.get('text').trim();
      const url = data.get('url').trim();
      if (!text) throw new Error('Вкажіть текст посилання.');
      if (!/^(https?:\/\/|mailto:)/.test(url)) throw new Error('Адреса має починатися з https:// або http://');
      if (/^(тут|сюди|посилання|детальніше|натисніть тут)$/i.test(text)) throw new Error('Текст «' + text + '» не пояснює, куди веде посилання. Опишіть його.');
      return { text, url };
    },
  });
  el.text.setSelectionRange(a, b);
  if (result) insertText(`[${result.text}](${result.url})`);
  else el.text.focus();
}

async function insertImage(file) {
  const { selectionStart: a, selectionEnd: b } = el.text;
  const result = await openDialog({
    title: 'Вставити зображення',
    submitLabel: 'Вставити',
    body: `
      ${file ? `<p>Файл: <strong>${esc(file.name || 'зображення з буфера')}</strong></p>` : `<label class="field">Файл зображення
        <input name="file" type="file" accept="image/*" required>
      </label>`}
      <label class="field">Опис зображення (альтернативний текст)
        <textarea name="alt" rows="3" placeholder="Напр.: Графік: кількість студентів зросла з 800 у 2020 до 1200 у 2024 році"></textarea>
        <small>Його прочитає екранний читач для людей з порушеннями зору. Опишіть, що важливого показано, а не «картинка».</small>
      </label>
      <label class="choice"><input type="checkbox" name="decorative"> <span>Зображення лише декоративне (не несе інформації)</span></label>`,
    async onSubmit(data) {
      const f = file || data.get('file');
      if (!f || !f.size) throw new Error('Оберіть файл зображення.');
      if (!f.type.startsWith('image/')) throw new Error('Цей файл не є зображенням.');
      if (f.size > 10 * 1024 * 1024) throw new Error('Файл завеликий (понад 10 МБ). Зменште зображення.');
      const alt = data.get('alt').trim().replace(/[[\]\n]/g, ' ');
      const decorative = data.get('decorative') === 'on';
      if (!alt && !decorative) throw new Error('Додайте опис зображення або позначте його як декоративне.');
      const path = await store.saveAsset(deck.id, f);
      assets = await store.assetUrls(deck.id);
      return { path, alt: decorative ? '' : alt, decorative };
    },
  });
  el.text.setSelectionRange(a, b);
  if (!result) return el.text.focus();
  insertBlock(`![${result.alt}](${result.path})${result.decorative ? ' <!-- .element: aria-hidden="true" -->' : ''}`);
  announce('Зображення вставлено.');
}

// ---------- Збереження, перегляд, перевірки ----------

let saveTimer;
let previewTimer;
let dirty = false;

function changed({ preview = true } = {}) {
  dirty = true;
  el.status.textContent = 'Зберігається…';
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 500);
  if (preview) {
    clearTimeout(previewTimer);
    previewTimer = setTimeout(() => {
      sendPreview();
      runChecks();
    }, 250);
  }
}

async function saveNow() {
  if (!dirty) return;
  dirty = false;
  clearTimeout(saveTimer);
  deck = await store.saveDeck({ ...deck, title: model.meta.title || 'Без назви', markdown: serializeDeck(model) });
  el.status.textContent = 'Збережено';
}

async function flushSave() {
  await saveNow();
}

function sendPreview() {
  if (!previewReady) return;
  el.frame.contentWindow.postMessage({ type: 'render', markdown: serializeDeck(model), assets, slide: current }, location.origin);
}

function runChecks() {
  const md = serializeDeck(model);
  const { meta, body } = parseFrontMatter(md);
  const issues = lintDeck({ meta, body, palette, fileExists: (src) => src in assets });
  const errors = issues.filter((i) => i.level === 'error').length;
  el.checksSummary.textContent = issues.length ? `— помилок: ${errors}, порад: ${issues.length - errors}` : '— усе гаразд ✓';
  el.checks.innerHTML = issues.length
    ? issues
        .map(
          (i) => `<li class="ed-check ed-check-${i.level}">
            <span class="ed-check-icon" aria-hidden="true">${i.level === 'error' ? '✖' : '⚠'}</span>
            <span><span class="sr-only">${i.level === 'error' ? 'Помилка' : 'Порада'}: </span>${esc(i.msg)}</span>
            ${i.slide ? `<button type="button" class="btn btn-small" data-goto="${i.slide - 1}">Перейти</button>` : ''}
          </li>`
        )
        .join('')
    : '<li class="ed-check ed-check-ok">Проблем із доступністю не знайдено.</li>';
  el.checks.querySelectorAll('[data-goto]').forEach((b) =>
    b.addEventListener('click', () => selectSlide(Number(b.dataset.goto), { focus: 'text' }))
  );
}

function announce(text) {
  el.announcer.textContent = '';
  setTimeout(() => (el.announcer.textContent = text), 50);
}
