/// <reference types="vitest/config" />
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

/**
 * Dev-only: POST /__capture?name=foo with a PNG body writes captures/foo.png.
 * Used to judge legibility from full-resolution frames, never shipped.
 */
function captureEndpoint(): Plugin {
  return {
    name: 'uth-capture',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__capture', (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end();
          return;
        }
        const params = new URL(req.url ?? '/', 'http://localhost').searchParams;
        const name = (params.get('name') ?? 'capture').replace(/[^\w.-]/g, '_').slice(0, 80);
        const ext = params.get('ext') === 'wav' ? 'wav' : 'png'; // audio auditions are WAV
        const chunks: Buffer[] = [];
        req.on('data', (c: Buffer) => chunks.push(c));
        req.on('end', () => {
          const dir = resolve(process.cwd(), 'captures');
          mkdirSync(dir, { recursive: true });
          writeFileSync(resolve(dir, `${name}.${ext}`), Buffer.concat(chunks));
          res.end('ok');
        });
      });
    },
  };
}

export default defineConfig(({ command, isPreview }) => ({
  // GitHub Pages serves the game from /uth-royale/. `npm run dev` stays at /; `npm run preview` matches the live site.
  base: command === 'build' || isPreview ? '/uth-royale/' : '/',
  plugins: [captureEndpoint()],
  build: {
    target: 'es2022',
    sourcemap: false, // nothing but the game itself is published
  },
  worker: {
    format: 'es',
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'tests/**/*.test.ts'],
    passWithNoTests: true,
    coverage: {
      provider: 'v8',
      include: ['src/engine/**/*.ts'],
      exclude: ['src/engine/**/*.test.ts'],
      // 100% branch coverage on settle.ts and evaluator.ts.
      thresholds: {
        'src/engine/settle.ts': { branches: 100 },
        'src/engine/evaluator.ts': { branches: 100 },
      },
    },
  },
}));
