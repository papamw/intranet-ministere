import { defineModule } from '../../core/modules/manifest.js';

export default defineModule({
  id: 'tools',
  name: 'Outils informatiques',
  description: 'Catalogue de logiciels validés, avec empreintes de vérification.',
  version: '0.2.0',
  minCoreVersion: '1.3.0',
  route: '/outils',
  row: 'main',
  order: 40,
  permissions: {
    // Catalogue, empreintes et téléchargements sont ouverts à tous, sans connexion : les outils validés sont à la
    // portée de chacun (décision du 10/11/2026). Le visiteur ne peut recevoir qu'un droit de lecture : le téléchargement
    // relève donc de `tools.read`.
    'tools.read': ['visitor', 'agent', 'contributor', 'editor', 'admin'],
    // « Faire une demande » (EF-45).
    'tools.request': ['agent', 'contributor', 'editor', 'admin'],
    // Ajouter, retirer, publier une version, répondre aux demandes : administrateur seul (ES-06).
    'tools.manage': ['admin'],
  },
  notificationTypes: [
    { type: 'tools.requested', label: 'Nouvelle demande de logiciel' },
    { type: 'tools.request-answered', label: 'Réponse à ma demande de logiciel' },
    { type: 'tools.quarantined', label: 'Fichier d’outil mis en quarantaine' },
  ],
  auditActions: [
    'tools.created',
    'tools.updated',
    'tools.retired',
    'tools.restored',
    'tools.version_added',
    'tools.version_removed',
    'tools.downloaded',
    'tools.category_created',
    'tools.category_updated',
    'tools.category_deleted',
    'tools.request_created',
    'tools.request-answered',
  ],
});
