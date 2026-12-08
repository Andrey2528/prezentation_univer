// Головна сторінка: мої презентації, зразки, створення та імпорт.

import brand from './theme/brand.json';
import { parseFrontMatter } from './frontmatter.js';
import { initA11yPanel } from './a11y-panel.js';
import { templates } from './templates.js';
import { esc, download, slugify, openDialog, confirmDialog, formatDate } from './ui.js';
import * as store from './store.js';

const app = () => document.getElementById('app');

export async function renderHome() {
  document.body.classList.add('home-page');
  document.title = `Презентації — ${brand.meta.shortName}`;
  initA11yPanel();
  app().innerHTML = `
    <header class="site-header">
      <img src="${brand.meta.logo}" alt="${esc(brand.meta.logoAlt)}" width="56" height="56">
      <p>${esc(brand.meta.name)}</p>
    </header>
    <main id="main" class="home-main">
      <div class="home-top">
        <h1>Презентації</h1>
        <div class="home-actions">
          <button type="button" class="btn btn-primary btn-lg" data-action="create">＋ Створити презентацію</button>
          <label class="btn btn-lg">
            Відкрити файл…
            <input type="file" accept=".md,.markdown,text/markdown,text/plain" class="sr-only" data-action="import">
          </label>
        </div>
      </div>
      <p class="home-status" role="status" aria-live="polite"></p>
      <section aria-labelledby="mine-title">
        <h2 id="mine-title">Мої презентації</h2>
        <ul class="deck-list" data-list="mine"></ul>
        <p class="home-note">Презентації зберігаються автоматично в цьому браузері. Щоб перенести презентацію на інший комп'ютер, натисніть «Зберегти файл», а там — «Відкрити файл…».</p>
      </section>
      <section aria-labelledby="samples-title">
        <h2 id="samples-title">Зразки</h2>
        <ul class="deck-list" data-list="samples"></ul>
      </section>
    </main>`;

  app().addEventListener('click', onClick);
  app().querySelector('[data-action="import"]').addEventListener('change', onImport);
  await Promise.all([renderMine(), renderSamples()]);
}

const status = (text) => (app().querySelector('.home-status').textContent = text);

async function renderMine() {
  const list = app().querySelector('[data-list="mine"]');
  const decks = await store.listDecks();
  if (!decks.length) {
    list.innerHTML = `<li class="deck-empty">Тут з'являться ваші презентації. Натисніть «Створити презентацію» або зробіть копію зразка.</li>`;
    return;
  }
  list.innerHTML = decks
    .map(
      (d) => `<li class="deck-card">
        <h3><a href="?edit=${d.id}">${esc(d.title || 'Без назви')}</a></h3>
        <p class="deck-meta">Змінено ${esc(formatDate(d.updatedAt))}</p>
        <div class="deck-buttons" role="group" aria-label="${esc(d.title)}: дії">
          <a class="btn btn-primary" href="?edit=${d.id}">Редагувати</a>
          <a class="btn" href="?deck=local:${d.id}" target="_blank" rel="noopener">Показати</a>
          <a class="btn" href="?deck=local:${d.id}&print-pdf&autoprint" target="_blank" rel="noopener">PDF</a>
          <button type="button" class="btn" data-action="export" data-id="${d.id}">Зберегти файл</button>
          <button type="button" class="btn" data-action="duplicate" data-id="${d.id}">Копія</button>
          <button type="button" class="btn btn-danger-text" data-action="delete" data-id="${d.id}">Видалити</button>
        </div>
      </li>`
    )
    .join('');
}

async function renderSamples() {
  const list = app().querySelector('[data-list="samples"]');
  let samples = [];
  try {
    samples = await (await fetch('decks/index.json')).json();
  } catch {
    /* немає зразків */
  }
  list.innerHTML = samples
    .map(
      (d) => `<li class="deck-card deck-card-sample">
        <h3>${esc(d.title)}</h3>
        <p class="deck-meta">${[d.author, d.date].filter(Boolean).map(esc).join(' · ')}</p>
        <div class="deck-buttons" role="group" aria-label="${esc(d.title)}: дії">
          <a class="btn" href="?deck=${encodeURIComponent(d.id)}" target="_blank" rel="noopener">Показати</a>
          <button type="button" class="btn btn-primary" data-action="copy-sample" data-id="${esc(d.id)}">Зробити копію для редагування</button>
        </div>
      </li>`
    )
    .join('');
}

async function onClick(e) {
  const btn = e.target.closest('button[data-action]');
  if (!btn) return;
  const { action, id } = btn.dataset;

  if (action === 'create') return createDeck();

  if (action === 'export') {
    const deck = await store.getDeck(id);
    download(`${slugify(deck.title)}.md`, await store.exportMarkdown(deck));
    return status(`Файл «${slugify(deck.title)}.md» збережено.`);
  }

  if (action === 'duplicate') {
    const deck = await store.getDeck(id);
    const copy = await store.saveDeck({
      ...deck,
      id: store.newId(),
      title: `${deck.title} (копія)`,
      markdown: deck.markdown.replace(/^(title:\s*)(.*)$/m, `$1$2 (копія)`),
    });
    await store.copyAssets(id, copy.id);
    await renderMine();
    return status(`Створено копію «${copy.title}».`);
  }

  if (action === 'delete') {
    const deck = await store.getDeck(id);
    if (await confirmDialog('Видалити презентацію?', `«${deck.title}» буде видалено з цього браузера назавжди.`)) {
      await store.deleteDeck(id);
      await renderMine();
      status(`Презентацію «${deck.title}» видалено.`);
      app().querySelector('[data-action="create"]').focus();
    }
    return;
  }

  if (action === 'copy-sample') {
    btn.disabled = true;
    const deck = await copySample(id);
    location.href = `?edit=${deck.id}`;
  }
}

async function createDeck() {
  const deck = await openDialog({
    title: 'Нова презентація',
    submitLabel: 'Створити',
    body: `
      <label class="field">Назва презентації
        <input name="title" required autocomplete="off" placeholder="Напр.: Вступ до програмування">
      </label>
      <label class="field">Автор
        <input name="author" autocomplete="name" placeholder="Прізвище Ім'я, посада">
      </label>
      <fieldset class="field">
        <legend>Шаблон</legend>
        ${templates
          .map(
            (t, i) => `<label class="choice"><input type="radio" name="template" value="${t.id}" ${i === 0 ? 'checked' : ''}>
              <span><strong>${esc(t.name)}</strong><br><small>${esc(t.description)}</small></span></label>`
          )
          .join('')}
      </fieldset>`,
    async onSubmit(data) {
      const title = data.get('title').trim();
      if (!title) throw new Error('Вкажіть назву презентації.');
      const author = data.get('author').trim() || "Прізвище Ім'я";
      const tpl = templates.find((t) => t.id === data.get('template')) ?? templates[0];
      return store.saveDeck({ id: store.newId(), title, markdown: tpl.build(title, author), createdAt: Date.now() });
    },
  });
  if (deck) location.href = `?edit=${deck.id}`;
}

async function onImport(e) {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const deck = await store.importMarkdown(await file.text(), parseFrontMatter);
    await renderMine();
    status(`Презентацію «${deck.title}» відкрито з файлу.`);
  } catch {
    status('Не вдалося відкрити файл. Потрібен файл .md, збережений цим редактором.');
  }
}

/** Копія зразка: текст і зображення переносяться у сховище браузера. */
async function copySample(sampleId) {
  const text = await (await fetch(`decks/${encodeURIComponent(sampleId)}/slides.md`)).text();
  const id = store.newId();
  let md = text;
  const paths = new Set([...text.matchAll(/!\[[^\]]*\]\(([^)\s]+)/g)].map((m) => m[1]).filter((p) => !/^(https?:|data:|\/)/.test(p)));
  for (const p of paths) {
    try {
      const blob = await (await fetch(`decks/${encodeURIComponent(sampleId)}/${p}`)).blob();
      const saved = await store.saveAsset(id, new File([blob], p.split('/').pop(), { type: blob.type }));
      md = md.split(`(${p})`).join(`(${saved})`);
    } catch {
      /* зображення не знайдено — лінтер підкаже */
    }
  }
  const { meta } = parseFrontMatter(md);
  return store.saveDeck({ id, title: meta.title || sampleId, markdown: md, createdAt: Date.now() });
}
