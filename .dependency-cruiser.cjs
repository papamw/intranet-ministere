/**
 * Règles de modularité vérifiées automatiquement (EM-01) :
 *  - le noyau ne cite aucun module ;
 *  - un module ne dépend que du noyau, jamais d'un autre module.
 * La découverte des modules se fait par imports dynamiques sur des chemins calculés
 * (core/modules/discovery.ts) : le noyau ne les référence pas par leur nom.
 */
module.exports = {
  forbidden: [
    {
      name: 'noyau-api-ne-cite-aucun-module',
      comment: 'EM-01 : le noyau ne cite aucun module.',
      severity: 'error',
      from: { path: '^apps/api/src/(core|app\\.|main\\.)' },
      to: { path: '^apps/api/src/modules/' },
    },
    {
      name: 'module-api-ne-depend-que-du-noyau',
      comment: 'EM-01 : un module n’importe jamais un autre module ; il passe par le noyau.',
      severity: 'error',
      from: { path: '^apps/api/src/modules/([^/]+)/' },
      to: { path: '^apps/api/src/modules/([^/]+)/', pathNot: '^apps/api/src/modules/$1/' },
    },
    {
      name: 'noyau-web-ne-cite-aucun-module',
      comment:
        'EM-01 : le noyau de l’interface charge les pages de module à la demande, sans les nommer.',
      severity: 'error',
      from: { path: '^apps/web/src/(?!modules/)' },
      to: { path: '^apps/web/src/modules/' },
    },
    {
      name: 'module-web-ne-depend-que-du-noyau',
      comment: 'EM-01 : une page de module n’importe pas une autre page de module.',
      severity: 'error',
      from: { path: '^apps/web/src/modules/([^/]+)/' },
      to: { path: '^apps/web/src/modules/([^/]+)/', pathNot: '^apps/web/src/modules/$1/' },
    },
    {
      name: 'pas-de-dependance-circulaire',
      severity: 'error',
      from: {},
      to: { circular: true },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    exclude: { path: 'apps/api/src/generated' },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'apps/api/tsconfig.json' },
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default'],
      extensions: ['.ts', '.tsx', '.js'],
    },
  },
};
