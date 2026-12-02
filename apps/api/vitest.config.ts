import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// SWC émet les métadonnées de décorateurs dont l'injection de dépendances de NestJS a besoin.
export default defineConfig({
  plugins: [swc.vite({ module: { type: 'es6' } })],
  test: {
    globals: true,
    // Les tests ouvrent des centaines de sessions depuis la même adresse : limites très hautes (ES-08).
    env: { RATE_LIMIT_FACTOR: '10000' },
    include: ['src/**/*.test.ts'],
    globalSetup: ['./test/global-setup.ts'],
    // Les tests d'intégration partagent une base : on les exécute un fichier à la fois.
    fileParallelism: false,
    // `npm run test:coverage` : le noyau doit rester couvert à 70 % au moins (ENF-09).
    coverage: {
      provider: 'v8',
      include: ['src/core/**'],
      exclude: ['**/*.test.ts', 'src/generated/**'],
      thresholds: { lines: 70, statements: 70, functions: 70, branches: 70 },
    },
  },
});
