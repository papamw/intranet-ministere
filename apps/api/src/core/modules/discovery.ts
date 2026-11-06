import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { Type } from '@nestjs/common';
import { manifestSchema, type ModuleManifest } from './manifest.js';

export interface DiscoveredModule {
  manifest: ModuleManifest;
  /** Module NestJS du module, absent s'il n'a pas encore de routes. */
  nestModule?: Type<unknown>;
  dir: string;
}

/** Dossier `src/modules` (ou `dist/modules`) : voisin de `core/`. */
export const DEFAULT_MODULES_DIR = fileURLToPath(new URL('../../modules/', import.meta.url));

const findFile = (dir: string, base: string) =>
  ['js', 'ts'].map((ext) => join(dir, `${base}.${ext}`)).find((f) => existsSync(f));

/**
 * Parcourt `modules/*` et charge le manifeste de chaque dossier (AD-04). Aucun module n'est cité par son nom :
 * ajouter un dossier ajoute le module, le supprimer le retire (EM-03, EM-04).
 * `exclude` simule le retrait de modules pour le test d'ablation.
 */
export async function discoverModules(
  options: { dir?: string; exclude?: string[] } = {},
): Promise<DiscoveredModule[]> {
  const root = options.dir ?? DEFAULT_MODULES_DIR;
  if (!existsSync(root)) return [];
  const found: DiscoveredModule[] = [];

  for (const entry of readdirSync(root).sort()) {
    const dir = join(root, entry);
    if (!statSync(dir).isDirectory() || options.exclude?.includes(entry)) continue;

    const manifestFile = findFile(dir, 'manifest');
    if (!manifestFile) throw new Error(`Module « ${entry} » : manifest.ts introuvable.`);
    const loaded = await import(pathToFileURL(manifestFile).href);
    const parsed = manifestSchema.safeParse(loaded.default);
    if (!parsed.success) {
      const issues = parsed.error.issues.map(
        (i) => `${i.path.join('.') || 'manifeste'} : ${i.message}`,
      );
      throw new Error(`Module « ${entry} » : manifeste invalide (${issues.join(' ; ')}).`);
    }
    if (parsed.data.id !== entry) {
      throw new Error(
        `Module « ${entry} » : l'identifiant du manifeste (« ${parsed.data.id} ») doit être celui du dossier.`,
      );
    }

    const moduleFile = findFile(dir, 'module');
    const nestModule = moduleFile
      ? ((await import(pathToFileURL(moduleFile).href)).default as Type<unknown>)
      : undefined;
    found.push({ manifest: parsed.data, nestModule, dir });
  }

  const ids = found.map((m) => m.manifest.id);
  const duplicate = ids.find((id, i) => ids.indexOf(id) !== i);
  if (duplicate) throw new Error(`Identifiant de module en double : « ${duplicate} ».`);
  return found;
}
