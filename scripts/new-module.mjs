#!/usr/bin/env node
// Générateur de module (EM-04) : npm run new:module <id> ["Nom affiché"]
// Crée le squelette d'un module sans modifier le noyau : manifeste, routes API, page, fichier Prisma, tests, README.
// Le module apparaît ensuite dans l'administration au prochain démarrage de l'API.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const RESERVED = ['auth', 'menu', 'health', 'core'];

const [id, ...rest] = process.argv.slice(2);
if (!id || !/^[a-z][a-z0-9-]{1,30}$/.test(id) || RESERVED.includes(id)) {
  console.error('Usage : npm run new:module <id> ["Nom affiché"]');
  console.error(
    '  <id> : minuscules, chiffres et tirets (2 à 31 caractères), non réservé (' +
      RESERVED.join(', ') +
      ').',
  );
  process.exit(1);
}

const pascal = id
  .split('-')
  .map((p) => p[0].toUpperCase() + p.slice(1))
  .join('');
const prefix = id.replaceAll('-', '_');
const name = rest.join(' ').trim() || pascal.replace(/([a-z])([A-Z])/g, '$1 $2');
const apiDir = join(root, 'apps/api/src/modules', id);
const webDir = join(root, 'apps/web/src/modules', id);
const prismaFile = join(root, 'apps/api/prisma/schema/modules', `${id}.prisma`);

for (const path of [apiDir, webDir, prismaFile]) {
  if (existsSync(path)) {
    console.error(`Refus : ${path} existe déjà.`);
    process.exit(1);
  }
}

const files = {
  [join(apiDir, 'manifest.ts')]: `import { defineModule } from '../../core/modules/manifest.js';

export default defineModule({
  id: '${id}',
  name: '${name.replaceAll("'", "\\'")}',
  description: 'À compléter.',
  version: '0.1.0',
  minCoreVersion: '1.0.0',
  route: '/${id}',
  row: 'complementary',
  order: 100,
  // Droits du module : <id>.<action>, avec les rôles qui les reçoivent par défaut.
  permissions: {
    '${id}.read': ['agent', 'contributor', 'editor', 'admin'],
    '${id}.manage': ['admin'],
  },
});
`,
  [join(apiDir, 'module.ts')]: `import { Module } from '@nestjs/common';
import { ${pascal}Controller } from './${id}.controller.js';

/** Module NestJS de « ${name} ». Il ne dépend que du noyau (EM-01). */
@Module({ controllers: [${pascal}Controller] })
export default class ${pascal}Module {}
`,
  [join(apiDir, `${id}.controller.ts`)]: `import { Controller, Get } from '@nestjs/common';
import { RequirePermission } from '../../core/auth/decorators.js';

/** Toutes les routes du module sont sous /api/${id}/ et déclarent une permission (EM-05). */
@Controller('${id}')
export class ${pascal}Controller {
  @Get('ping')
  @RequirePermission('${id}.read')
  ping() {
    return { module: '${id}', ok: true };
  }
}
`,
  [join(apiDir, `${id}.controller.test.ts`)]: `import 'reflect-metadata';
import { describe, expect, it } from 'vitest';
import { ${pascal}Controller } from './${id}.controller.js';

describe('${pascal}Controller', () => {
  it('répond au ping', () => {
    expect(new ${pascal}Controller().ping()).toEqual({ module: '${id}', ok: true });
  });
});
`,
  [join(apiDir, 'README.md')]: `# Module « ${name} » (\`${id}\`)

À compléter : rôle du module.

- **Route de l'interface** : \`/${id}\` ; routes de l'API sous \`/api/${id}/\`.
- **Droits** : \`${id}.read\` (tous les rôles), \`${id}.manage\` (administrateur).
- **Tables** : préfixe \`${prefix}_\`, déclarées dans \`apps/api/prisma/schema/modules/${id}.prisma\` ; migration : \`npm run db:migrate -w @intranet/api -- --name ${prefix}_init\`.
- **Événements** : aucun pour l'instant.
- **Paramètres** : aucun pour l'instant.

Contrat du module : \`apps/api/src/core/modules/manifest.ts\`. Règles de modularité : EM-01 à EM-07 du cahier des charges.
`,
  [prismaFile]: `// Tables du module « ${id} » : toutes préfixées \`${prefix}_\` (AD-03), vérifié par le test du contrat de module.
// Exemple, à décommenter puis à migrer (npm run db:migrate -w @intranet/api -- --name ${prefix}_init) :
//
// model ${pascal}Item {
//   id        String   @id @default(uuid()) @db.Uuid
//   createdAt DateTime @default(now()) @map("created_at") @db.Timestamptz(6)
//
//   @@map("${prefix}_items")
// }
`,
  [join(webDir, 'page.tsx')]:
    `/** Page du module « ${name} », chargée à la demande : jamais téléchargée si le module est désactivé. */
export default function ${pascal}Page() {
  return (
    <>
      <h1>${name.replaceAll('<', '&lt;')}</h1>
      <p>Page du module à réaliser.</p>
    </>
  );
}
`,
};

for (const [path, content] of Object.entries(files)) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

console.log(`Module « ${id} » créé :`);
for (const path of Object.keys(files)) console.log('  ' + path.replace(root + '/', ''));
console.log(
  'Redémarrez l’API : le module s’inscrit seul et apparaît dans l’administration et dans le menu.',
);
