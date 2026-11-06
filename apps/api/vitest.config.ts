import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// SWC émet les métadonnées de décorateurs dont l'injection de dépendances de NestJS a besoin.
export default defineConfig({
  plugins: [swc.vite({ module: { type: 'es6' } })],
  test: {
    globals: true,
    include: ['src/**/*.test.ts'],
    globalSetup: ['./test/global-setup.ts'],
    // Les tests d'intégration partagent une base : on les exécute un fichier à la fois.
    fileParallelism: false,
  },
});
