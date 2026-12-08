// Запускає dev-сервер Vite програмно — для аудиту та експорту в PDF.
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { createServer } from 'vite';
import { root } from './deck.mjs';

export async function startServer() {
  for (const s of ['build-theme.mjs', 'build-index.mjs']) {
    execFileSync(process.execPath, [path.join(root, 'scripts', s)], { stdio: 'ignore' });
  }
  const server = await createServer({ root, logLevel: 'error', server: { port: 0, strictPort: false } });
  await server.listen();
  const url = server.resolvedUrls.local[0];
  return { url, close: () => server.close() };
}
