import 'reveal.js/reset.css';
import 'reveal.js/reveal.css';
import './theme/fonts.js';
import './theme/theme.css';
import './styles/base.css';
import './styles/layouts.css';
import './styles/a11y.css';
import './styles/ui.css';
import './styles/home.css';
import './styles/editor.css';

import { esc } from './ui.js';
import { initA11yPanel } from './a11y-panel.js';

// Маршрути (усе — одна статична сторінка, сервер не потрібен):
//   ./                      — головна: мої презентації та зразки
//   ./?edit=<id>            — редактор
//   ./?deck=<id>            — показ (зразок або local:<id>), &view=scroll — текстовий режим, &print-pdf — друк
//   ./?preview              — живий перегляд усередині редактора
const params = new URLSearchParams(location.search);

function renderError(message) {
  document.body.classList.add('home-page');
  initA11yPanel();
  document.getElementById('app').innerHTML = `<main id="main" class="home-main"><h1>Помилка</h1><p>${esc(message)}</p><p><a href="./">До переліку презентацій</a></p></main>`;
}

if (params.has('preview')) {
  import('./deck-view.js').then((m) => m.renderPreview());
} else if (params.get('edit')) {
  import('./editor/editor.js').then((m) => m.renderEditor(params.get('edit')));
} else if (params.get('deck')) {
  import('./deck-view.js').then((m) => m.renderDeck(params.get('deck'), { onError: renderError }));
} else {
  import('./home.js').then((m) => m.renderHome());
}

// PWA: офлайн-робота після першого відкриття (лише у зібраній версії)
if (import.meta.env.PROD && 'serviceWorker' in navigator && !params.has('preview')) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
