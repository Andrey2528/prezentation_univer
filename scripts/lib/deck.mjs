import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseFrontMatter } from '../../src/frontmatter.js';

export { parseFrontMatter };

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const decksDir = path.join(root, 'public/decks');

export function listDecks() {
  if (!fs.existsSync(decksDir)) return [];
  return fs
    .readdirSync(decksDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && fs.existsSync(path.join(decksDir, d.name, 'slides.md')))
    .map((d) => {
      const file = path.join(decksDir, d.name, 'slides.md');
      const text = fs.readFileSync(file, 'utf8');
      return { id: d.name, file, text, ...parseFrontMatter(text) };
    });
}
