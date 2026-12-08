// Генератор теми з дизайн-токенів брендбуку.
// brand/tokens.json  →  src/theme/theme.css, src/theme/fonts.js, src/theme/brand.json,
//                       public/brand/*, reports/brand-contrast.md
//
// Ключова ідея: для кожної «ролі» кольору (текст на фоні, заголовок, посилання,
// текст на титульному слайді …) перевіряється контраст за WCAG. Якщо кольори
// брендбуку не проходять поріг, світлота автоматично коригується до найближчого
// допустимого значення, а зміна фіксується у звіті.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ensureContrast, bestOn, mix, setLightness } from './lib/color.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tokens = JSON.parse(fs.readFileSync(path.join(root, 'brand/tokens.json'), 'utf8'));
const { color: c, font, type, layout, a11y, meta } = tokens;

const NORMAL = a11y.minContrast ?? 4.5;
const LARGE = a11y.minContrastLarge ?? 3;

// ---------- 1. Палітри трьох режимів ----------

/** Ролі: [назва, колір тексту, колір фону, поріг] */
function resolveRoles(p, label) {
  const roles = [
    ['text', p.text, p.background, NORMAL],
    ['textMuted', p.textMuted, p.background, NORMAL],
    ['textOnSurface', p.text, p.surface, NORMAL],
    ['heading', p.heading, p.background, NORMAL],
    ['link', p.link, p.background, NORMAL],
    ['onPrimary', p.onPrimary, p.primary, NORMAL],
    ['titleAccent', p.titleAccent, p.primary, LARGE],
    ['onSecondary', p.onSecondary, p.secondary, NORMAL],
    ['codeText', p.text, p.surface, NORMAL],
  ];
  const out = { ...p };
  const report = [];
  for (const [role, fg, bg, target] of roles) {
    const r = ensureContrast(fg, bg, target);
    out[role] = r.color;
    report.push({ mode: label, role, fg, bg, target, original: r.original, result: r.color, ratio: r.ratio, changed: r.changed });
  }
  return { palette: out, report };
}

const light = {
  primary: c.primary,
  secondary: c.secondary,
  accent: c.accent,
  background: c.background,
  surface: c.surface,
  text: c.text,
  textMuted: c.textMuted,
  heading: c.heading ?? c.primary,
  link: c.link ?? c.accent,
  onPrimary: c.onPrimary ?? bestOn(c.primary),
  titleAccent: c.secondary,
  onSecondary: c.onSecondary ?? bestOn(c.secondary),
};

const darkBg = mix(c.primary, '#000000', 0.78);
const dark = {
  primary: mix(c.primary, '#000000', 0.35),
  secondary: c.secondary,
  accent: c.accent,
  background: darkBg,
  surface: mix(c.primary, '#000000', 0.62),
  text: '#F2F4F7',
  textMuted: '#B9C1CC',
  heading: setLightness(c.primary, 0.78),
  link: setLightness(c.accent, 0.75),
  onPrimary: '#FFFFFF',
  titleAccent: c.secondary,
  onSecondary: bestOn(c.secondary),
};

// Висококонтрастний режим свідомо НЕ залежить від брендбуку.
const highContrast = {
  primary: '#000000',
  secondary: '#FFFF00',
  accent: '#00FFFF',
  background: '#000000',
  surface: '#000000',
  text: '#FFFFFF',
  textMuted: '#FFFFFF',
  heading: '#FFFF00',
  link: '#00FFFF',
  onPrimary: '#FFFFFF',
  titleAccent: '#FFFF00',
  onSecondary: '#000000',
};

const modes = [
  ['brand', light],
  ['dark', dark],
  ['contrast', highContrast],
].map(([name, p]) => ({ name, ...resolveRoles(p, name) }));

// ---------- 2. Типографіка ----------

const base = type.baseSize;
const s = type.scale;
const sizes = {
  small: Math.round(base / s),
  base,
  h4: Math.round(base * s),
  h3: Math.round(base * s ** 2),
  h2: Math.round(base * s ** 3),
  h1: Math.round(base * s ** 4),
};
const warnings = [];
if (sizes.small < a11y.minFontSize) {
  warnings.push(`Дрібний текст (${sizes.small}px) менший за мінімум ${a11y.minFontSize}px — збільште type.baseSize.`);
}

const stack = (f) => (f.source === 'system' ? `${f.family}, ${f.fallback}` : `'${f.family}', ${f.fallback}`);

// ---------- 3. CSS ----------

const varsFor = (p) => `
  --brand-primary: ${p.primary};
  --brand-secondary: ${p.secondary};
  --brand-accent: ${p.accent};
  --brand-bg: ${p.background};
  --brand-surface: ${p.surface};
  --brand-text: ${p.text};
  --brand-text-muted: ${p.textMuted};
  --brand-text-on-surface: ${p.textOnSurface};
  --brand-heading: ${p.heading};
  --brand-link: ${p.link};
  --brand-on-primary: ${p.onPrimary};
  --brand-title-accent: ${p.titleAccent};
  --brand-on-secondary: ${p.onSecondary};
  --r-background-color: ${p.background};
  --r-main-color: ${p.text};
  --r-heading-color: ${p.heading};
  --r-link-color: ${p.link};
  --r-link-color-hover: ${p.link};
  --r-selection-background-color: ${p.link};
  --r-selection-color: ${p.background};`;

const [mBrand, mDark, mContrast] = modes;
const css = `/* Згенеровано scripts/build-theme.mjs з brand/tokens.json — не редагуйте вручну. */
:root {${varsFor(mBrand.palette)}
  --font-heading: ${stack(font.heading)};
  --font-body: ${stack(font.body)};
  --font-mono: ${stack(font.mono)};
  --font-heading-weight: ${font.heading.weight ?? 700};
  --font-body-weight: ${font.body.weight ?? 400};
  --fs-base: ${sizes.base}px;
  /* Розміри відносно базового (em), щоб автоматичне ущільнення слайда масштабувало все разом */
  --fs-small: ${(sizes.small / base).toFixed(3)}em;
  --fs-h1: ${(sizes.h1 / base).toFixed(3)}em;
  --fs-h2: ${(sizes.h2 / base).toFixed(3)}em;
  --fs-h3: ${(sizes.h3 / base).toFixed(3)}em;
  --fs-h4: ${(sizes.h4 / base).toFixed(3)}em;
  --line-height: ${type.lineHeight};
  --slide-padding: ${layout.padding}px;
  --radius: ${layout.radius}px;
  --r-main-font: var(--font-body);
  --r-main-font-size: var(--fs-base);
  --r-heading-font: var(--font-heading);
  --r-heading-font-weight: var(--font-heading-weight);
  --r-code-font: var(--font-mono);
}
html.theme-dark {${varsFor(mDark.palette)}
}
html.theme-contrast {${varsFor(mContrast.palette)}
}
`;

// ---------- 4. Шрифти ----------

const fontImports = new Set();
const fontFaces = [];
for (const f of Object.values(font)) {
  if (f.source === 'fontsource') {
    for (const w of f.weights ?? [f.weight ?? 400]) fontImports.add(`import '${f.package}/${w}.css';`);
  } else if (f.source === 'local') {
    // f.files: [{ "src": "fonts/X-Regular.woff2", "weight": 400, "style": "normal" }] — файли у brand/fonts
    for (const file of f.files ?? []) {
      fontFaces.push(`@font-face { font-family: '${f.family}'; src: url('/brand/${file.src}') format('woff2'); font-weight: ${file.weight ?? 400}; font-style: ${file.style ?? 'normal'}; font-display: swap; }`);
    }
  }
}
const fontsJs = `// Згенеровано scripts/build-theme.mjs\n${[...fontImports].join('\n')}\n`;

// ---------- 5. Запис файлів ----------

const outDir = path.join(root, 'src/theme');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'theme.css'), css + (fontFaces.length ? '\n' + fontFaces.join('\n') + '\n' : ''));
fs.writeFileSync(path.join(outDir, 'fonts.js'), fontsJs);
fs.writeFileSync(
  path.join(outDir, 'brand.json'),
  JSON.stringify({ meta, layout, palette: Object.fromEntries(modes.map((m) => [m.name, m.palette])) }, null, 2)
);

// Копіюємо логотипи та шрифти з brand/ у public/brand/
const pubBrand = path.join(root, 'public/brand');
fs.mkdirSync(pubBrand, { recursive: true });
for (const entry of fs.readdirSync(path.join(root, 'brand'), { withFileTypes: true })) {
  if (entry.name === 'tokens.json' || entry.name.startsWith('.')) continue;
  fs.cpSync(path.join(root, 'brand', entry.name), path.join(pubBrand, entry.name), { recursive: true });
}

// ---------- 6. Звіт ----------

const allRows = modes.flatMap((m) => m.report);
const fmt = (n) => n.toFixed(2) + ':1';
const md = [
  '# Звіт про відповідність кольорів брендбуку вимогам WCAG 2.2',
  '',
  `Згенеровано: ${new Date().toISOString()}`,
  '',
  `Пороги: звичайний текст ≥ ${NORMAL}:1, великий текст ≥ ${LARGE}:1 (WCAG 1.4.3, рівень AA).`,
  '',
  '| Режим | Роль | Текст | Фон | Контраст (оригінал) | Результат | Контраст | Виправлено |',
  '|---|---|---|---|---|---|---|---|',
  ...allRows.map((r) => `| ${r.mode} | ${r.role} | \`${r.fg}\` | \`${r.bg}\` | ${fmt(r.original)} | \`${r.result}\` | ${fmt(r.ratio)} | ${r.changed ? '**так**' : 'ні'} |`),
  '',
  '## Типографіка',
  '',
  ...Object.entries(sizes).map(([k, v]) => `- ${k}: ${v}px`),
  '',
  ...(warnings.length ? ['## Попередження', '', ...warnings.map((w) => `- ${w}`), ''] : []),
].join('\n');
fs.mkdirSync(path.join(root, 'reports'), { recursive: true });
fs.writeFileSync(path.join(root, 'reports/brand-contrast.md'), md);

// ---------- 7. Вивід у консоль ----------

const fixed = allRows.filter((r) => r.changed);
console.log(`✔ Тему згенеровано з brand/tokens.json (${modes.length} режими, ${allRows.length} перевірок контрасту)`);
for (const r of fixed) {
  console.log(`  ⚠ [${r.mode}] ${r.role}: ${r.fg} на ${r.bg} = ${fmt(r.original)} → автоматично замінено на ${r.result} (${fmt(r.ratio)})`);
}
for (const w of warnings) console.log(`  ⚠ ${w}`);
console.log('  Звіт: reports/brand-contrast.md');

// Перевірка, що потрібні пакети шрифтів встановлені
for (const f of Object.values(font)) {
  if (f.source === 'fontsource' && !fs.existsSync(path.join(root, 'node_modules', f.package))) {
    console.log(`  ✖ Шрифт ${f.family}: виконайте  npm i ${f.package}`);
    process.exitCode = 1;
  }
}
