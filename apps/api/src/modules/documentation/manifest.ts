import { defineModule } from '../../core/modules/manifest.js';

export default defineModule({
  id: 'documentation',
  name: 'Documentation',
  description: 'Textes officiels, procédures et guides de référence du ministère.',
  version: '0.2.0',
  minCoreVersion: '1.4.0',
  route: '/documentation',
  row: 'complementary',
  order: 80,
  // Agents connectés ; pas de lecture libre pour les visiteurs (voir docs/documentation.md).
  defaultRoles: ['agent', 'contributor', 'editor', 'admin'],
  permissions: {
    // Lire les textes publiés et les télécharger (DOC-03, DOC-05).
    'documentation.read': ['agent', 'contributor', 'editor', 'admin'],
    // Créer, modifier, publier, abroger et supprimer les textes (DOC-04). Accordable à un rôle dédié.
    'documentation.manage': ['editor', 'admin'],
  },
  notificationTypes: [
    { type: 'documentation.quarantined', label: 'Fichier de texte mis en quarantaine' },
  ],
  auditActions: [
    'documentation.created',
    'documentation.updated',
    'documentation.published',
    'documentation.repealed',
    'documentation.unpublished',
    'documentation.deleted',
    'documentation.file_added',
    'documentation.file_downloaded',
  ],
});
