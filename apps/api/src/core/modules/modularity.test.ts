import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';

const repo = fileURLToPath(new URL('../../../../../', import.meta.url));
const cruise = join(repo, 'node_modules/dependency-cruiser/bin/dependency-cruiser.mjs');
const config = join(repo, '.dependency-cruiser.cjs');

/**
 * Prouve que le contrôle des imports échoue vraiment (EM-01) : on construit de petits arbres de fichiers
 * qui violent ou respectent la règle, et on lance dependency-cruiser comme le fait l'intégration continue.
 */
describe('contrôle des imports entre noyau et modules (EM-01)', () => {
  const dirs: string[] = [];
  afterAll(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));

  function run(files: Record<string, string>): { ok: boolean; output: string } {
    const dir = mkdtempSync(join(tmpdir(), 'cruise-'));
    dirs.push(dir);
    const all: Record<string, string> = {
      'apps/api/tsconfig.json':
        '{"compilerOptions":{"module":"nodenext","moduleResolution":"nodenext"}}',
      'apps/api/src/core/base.ts': 'export const base = 1;\n',
      'apps/web/src/core/base.ts': 'export const base = 1;\n',
      ...files,
    };
    for (const [path, content] of Object.entries(all)) {
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), content);
    }
    try {
      const output = execFileSync(
        process.execPath,
        [cruise, 'apps/api/src', 'apps/web/src', '--config', config],
        { cwd: dir, encoding: 'utf8' },
      );
      return { ok: true, output };
    } catch (e) {
      const err = e as { stdout?: string; stderr?: string };
      return { ok: false, output: `${err.stdout ?? ''}${err.stderr ?? ''}` };
    }
  }

  it('accepte un module qui n’importe que le noyau et ses propres fichiers', () => {
    const r = run({
      'apps/api/src/modules/news/manifest.ts':
        "import { base } from '../../core/base.js';\nimport { b } from './b.js';\nexport default base + b;\n",
      'apps/api/src/modules/news/b.ts': 'export const b = 2;\n',
    });
    expect(r.output).toContain('no dependency violations');
    expect(r.ok).toBe(true);
  });

  it('refuse que le noyau cite un module', () => {
    const r = run({
      'apps/api/src/modules/news/manifest.ts': 'export default 1;\n',
      'apps/api/src/core/triche.ts':
        "import m from '../modules/news/manifest.js';\nexport default m;\n",
    });
    expect(r.ok).toBe(false);
    expect(r.output).toContain('noyau-api-ne-cite-aucun-module');
  });

  it('refuse qu’un module en importe un autre', () => {
    const r = run({
      'apps/api/src/modules/news/manifest.ts': 'export default 1;\n',
      'apps/api/src/modules/documents/manifest.ts':
        "import n from '../news/manifest.js';\nexport default n;\n",
    });
    expect(r.ok).toBe(false);
    expect(r.output).toContain('module-api-ne-depend-que-du-noyau');
  });

  it('refuse que le noyau de l’interface cite une page de module, ou qu’une page en importe une autre', () => {
    const core = run({
      'apps/web/src/modules/news/page.tsx': 'export default 1;\n',
      'apps/web/src/core/triche.ts': "import p from '../modules/news/page';\nexport default p;\n",
    });
    expect(core.ok).toBe(false);
    expect(core.output).toContain('noyau-web-ne-cite-aucun-module');

    const cross = run({
      'apps/web/src/modules/news/page.tsx': 'export default 1;\n',
      'apps/web/src/modules/documents/page.tsx':
        "import p from '../news/page';\nexport default p;\n",
    });
    expect(cross.ok).toBe(false);
    expect(cross.output).toContain('module-web-ne-depend-que-du-noyau');
  });

  it('refuse une dépendance circulaire', () => {
    const r = run({
      'apps/api/src/core/a.ts': "import { b } from './b.js';\nexport const a = b;\n",
      'apps/api/src/core/b.ts': "import { a } from './a.js';\nexport const b = a;\n",
    });
    expect(r.ok).toBe(false);
    expect(r.output).toContain('pas-de-dependance-circulaire');
  });
});
