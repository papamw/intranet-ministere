#!/usr/bin/env node
// Contrôles automatiques des règles du CLAUDE.md :
//  - aucune couleur écrite en dur hors de packages/design-tokens ;
//  - aucune ressource externe (URL http/https) dans le code de l'interface.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const targets = ['apps/web/src', 'apps/web/index.html'];
const exts = /\.(css|tsx?|html)$/;
const colorRe = /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/;
const urlRe = /https?:\/\//;

function* walk(path) {
  if (statSync(path).isDirectory()) {
    for (const f of readdirSync(path)) yield* walk(join(path, f));
  } else if (exts.test(path)) yield path;
}

const errors = [];
for (const t of targets) {
  for (const file of walk(join(root, t))) {
    readFileSync(file, 'utf8')
      .split('\n')
      .forEach((line, i) => {
        const where = `${relative(root, file)}:${i + 1}`;
        if (colorRe.test(line) && !/href="#|to="#|"#contenu"|#contenu/.test(line)) {
          errors.push(`${where}: couleur en dur (utiliser un jeton de packages/design-tokens)`);
        }
        if (urlRe.test(line)) errors.push(`${where}: ressource externe interdite (ENF-05)`);
      });
  }
}

if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
console.log('check-rules : OK');
