// Сховище презентацій у браузері (IndexedDB). Сервер не потрібен: усе зберігається
// на пристрої користувача, а для перенесення є експорт/імпорт файлу.

const DB_NAME = 'univer-slides';
const DB_VERSION = 1;

let dbPromise;
function db() {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const d = req.result;
      if (!d.objectStoreNames.contains('decks')) d.createObjectStore('decks', { keyPath: 'id' });
      if (!d.objectStoreNames.contains('assets')) {
        const s = d.createObjectStore('assets', { keyPath: 'key' });
        s.createIndex('deckId', 'deckId');
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

async function tx(store, mode, fn) {
  const d = await db();
  return new Promise((resolve, reject) => {
    const t = d.transaction(store, mode);
    const result = fn(t.objectStore(store));
    // Для IDBRequest повертаємо його результат (undefined, якщо запису немає), а не сам запит
    t.oncomplete = () => resolve(result instanceof IDBRequest ? result.result : result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}

export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

export async function listDecks() {
  const all = await tx('decks', 'readonly', (s) => s.getAll());
  return all.sort((a, b) => b.updatedAt - a.updatedAt);
}

export const getDeck = (id) => tx('decks', 'readonly', (s) => s.get(id));

export async function saveDeck(deck) {
  const value = { ...deck, updatedAt: Date.now() };
  await tx('decks', 'readwrite', (s) => s.put(value));
  return value;
}

export async function deleteDeck(id) {
  const assets = await listAssets(id);
  await tx('assets', 'readwrite', (s) => assets.forEach((a) => s.delete(a.key)));
  await tx('decks', 'readwrite', (s) => s.delete(id));
}

export const listAssets = (deckId) => tx('assets', 'readonly', (s) => s.index('deckId').getAll(deckId));

/** Зберігає файл зображення і повертає шлях для Markdown (img/<назва>). */
export async function saveAsset(deckId, file) {
  const existing = new Set((await listAssets(deckId)).map((a) => a.name));
  const ext = (file.name.match(/\.[a-z0-9]+$/i)?.[0] || '.png').toLowerCase();
  const base =
    file.name
      .replace(/\.[^.]+$/, '')
      .toLowerCase()
      .replace(/[^a-z0-9а-яіїєґ_-]+/gi, '-')
      .replace(/^-+|-+$/g, '') || 'image';
  let name = base + ext;
  for (let i = 2; existing.has(name); i++) name = `${base}-${i}${ext}`;
  await tx('assets', 'readwrite', (s) => s.put({ key: `${deckId}/${name}`, deckId, name, blob: file, type: file.type }));
  return `img/${name}`;
}

/** Об'єктні URL для всіх зображень презентації: { 'img/назва.png': 'blob:…' } */
export async function assetUrls(deckId) {
  const map = {};
  for (const a of await listAssets(deckId)) map[`img/${a.name}`] = URL.createObjectURL(a.blob);
  return map;
}

export async function copyAssets(fromId, toId) {
  for (const a of await listAssets(fromId)) {
    await tx('assets', 'readwrite', (s) => s.put({ ...a, key: `${toId}/${a.name}`, deckId: toId }));
  }
}

const blobToDataUrl = (blob) =>
  new Promise((resolve) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.readAsDataURL(blob);
  });

/** Один .md-файл, у який вбудовано зображення (data: URL) — його можна відкрити на будь-якому комп'ютері. */
export async function exportMarkdown(deck) {
  let md = deck.markdown;
  for (const a of await listAssets(deck.id)) {
    const data = await blobToDataUrl(a.blob);
    md = md.split(`(img/${a.name})`).join(`(${data})`).split(`"img/${a.name}"`).join(`"${data}"`);
  }
  return md;
}

/** Імпорт .md: вбудовані зображення повертаються у сховище як окремі файли. */
export async function importMarkdown(text, parse) {
  const id = newId();
  let md = text;
  let n = 1;
  for (const m of [...text.matchAll(/data:(image\/[a-z+]+);base64,[A-Za-z0-9+/=]+/g)]) {
    const blob = await (await fetch(m[0])).blob();
    const ext = m[1].split('/')[1].replace('svg+xml', 'svg').replace('jpeg', 'jpg');
    const path = await saveAsset(id, new File([blob], `image-${n++}.${ext}`, { type: m[1] }));
    md = md.split(m[0]).join(path);
  }
  const { meta } = parse(md);
  return saveDeck({ id, title: meta.title || 'Імпортована презентація', markdown: md, createdAt: Date.now() });
}
