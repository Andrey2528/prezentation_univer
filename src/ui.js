// Дрібні спільні утиліти інтерфейсу.

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function download(filename, text, type = 'text/markdown') {
  const url = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` }));
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const slugify = (s) =>
  String(s)
    .toLowerCase()
    .replace(/[^a-z0-9а-яіїєґ]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'presentation';

/** Модальне вікно на основі <dialog>: фокус, Esc і повернення фокусу — вбудовані в браузер. */
export function openDialog({ title, body, submitLabel = 'Гаразд', cancelLabel = 'Скасувати', danger = false, onSubmit }) {
  return new Promise((resolve) => {
    const dlg = document.createElement('dialog');
    dlg.className = 'ui-dialog';
    dlg.setAttribute('aria-labelledby', 'dlg-title');
    dlg.innerHTML = `
      <form method="dialog" novalidate>
        <h2 id="dlg-title">${esc(title)}</h2>
        <div class="ui-dialog-body">${body}</div>
        <p class="ui-dialog-error" role="alert" hidden></p>
        <div class="ui-dialog-actions">
          <button type="button" class="btn" value="cancel">${esc(cancelLabel)}</button>
          <button type="submit" class="btn ${danger ? 'btn-danger' : 'btn-primary'}" value="ok">${esc(submitLabel)}</button>
        </div>
      </form>`;
    document.body.append(dlg);
    const form = dlg.querySelector('form');
    const error = dlg.querySelector('.ui-dialog-error');
    let result = null;

    dlg.querySelector('button[value="cancel"]').addEventListener('click', () => dlg.close());
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        result = onSubmit ? await onSubmit(new FormData(form), form) : true;
        dlg.close();
      } catch (err) {
        error.textContent = err.message;
        error.hidden = false;
      }
    });
    // Клавіші всередині діалогу не повинні перемикати слайди тощо
    dlg.addEventListener('keydown', (e) => e.stopPropagation());
    dlg.addEventListener('close', () => {
      dlg.remove();
      resolve(result);
    });
    dlg.showModal();
    dlg.querySelector('input:not([type=hidden]), textarea, select')?.focus();
  });
}

export const confirmDialog = (title, text, submitLabel = 'Видалити') =>
  openDialog({ title, body: `<p>${esc(text)}</p>`, submitLabel, danger: true });

export function formatDate(ts) {
  return new Date(ts).toLocaleString('uk-UA', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
}
