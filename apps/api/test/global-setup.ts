import { execFileSync } from 'node:child_process';

/** Applique les migrations sur la base de test avant les tests d'intégration. */
export default function setup() {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) {
    console.warn(
      '\n[tests base de données] TEST_DATABASE_URL absent : tests d’intégration ignorés.\n' +
        'Voir docs/data-model.md pour lancer une base de test.\n',
    );
    return;
  }
  execFileSync('npx', ['prisma', 'migrate', 'deploy'], {
    stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: url },
  });
}
