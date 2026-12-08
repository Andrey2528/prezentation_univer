// Колірні утиліти: контраст за WCAG 2.x та автоматичне коригування кольорів.

export function hexToRgb(hex) {
  let h = hex.replace('#', '').trim();
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  if (!/^[0-9a-f]{6}$/i.test(h)) throw new Error(`Некоректний колір: ${hex}`);
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
}

export function rgbToHex([r, g, b]) {
  return '#' + [r, g, b].map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('').toUpperCase();
}

// Відносна яскравість (WCAG 2.x, https://www.w3.org/TR/WCAG22/#dfn-relative-luminance)
export function luminance(hex) {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a, b) {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}

export function rgbToHsl([r, g, b]) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return [h * 60, s, l];
}

export function hslToRgb([h, s, l]) {
  if (s === 0) return [l * 255, l * 255, l * 255];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hue = (t) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  const hk = h / 360;
  return [hue(hk + 1 / 3) * 255, hue(hk) * 255, hue(hk - 1 / 3) * 255];
}

export function setLightness(hex, l) {
  const [h, s] = rgbToHsl(hexToRgb(hex));
  return rgbToHex(hslToRgb([h, s, Math.min(1, Math.max(0, l))]));
}

export function mix(a, b, t) {
  const A = hexToRgb(a), B = hexToRgb(b);
  return rgbToHex(A.map((v, i) => v + (B[i] - v) * t));
}

/**
 * Підбирає найближчий до fg колір (зберігаючи тон і насиченість), який має
 * контраст із bg не менше target. Змінює лише світлоту — так колір лишається
 * «впізнаваним» з точки зору брендбуку.
 */
export function ensureContrast(fg, bg, target) {
  const original = contrast(fg, bg);
  if (original >= target) return { color: fg.toUpperCase(), ratio: original, changed: false, original };

  const [, , l0] = rgbToHsl(hexToRgb(fg));
  const darken = luminance(bg) > 0.18;
  for (let step = 1; step <= 100; step++) {
    const l = darken ? l0 - step / 100 : l0 + step / 100;
    if (l < 0 || l > 1) break;
    const candidate = setLightness(fg, l);
    const r = contrast(candidate, bg);
    if (r >= target) return { color: candidate, ratio: r, changed: true, original };
  }
  const fallback = contrast('#000000', bg) >= contrast('#FFFFFF', bg) ? '#000000' : '#FFFFFF';
  return { color: fallback, ratio: contrast(fallback, bg), changed: true, original };
}

/** Обирає найкращий колір тексту для заданого фону. */
export function bestOn(bg, candidates = ['#FFFFFF', '#111111']) {
  return candidates.reduce((best, c) => (contrast(c, bg) > contrast(best, bg) ? c : best));
}
