import { defineModule } from '../../core/modules/manifest.js';

export default defineModule({
  id: 'documents',
  name: 'Partage de données',
  description: 'Espaces documentaires par direction avec niveaux d’accès.',
  version: '0.3.0',
  minCoreVersion: '1.3.0',
  route: '/documents',
  row: 'main',
  order: 30,
  permissions: {
    // Consulter les espaces et télécharger selon le niveau d'accès de chaque fichier (EF-33). Le visiteur non
    // connecté ne lit que le niveau « Ministère » (AD-11).
    'documents.read': ['visitor', 'agent', 'contributor', 'editor', 'admin'],
    // Déposer et organiser dans l'espace de sa direction (section 2), ou dans un espace où l'on est désigné.
    'documents.upload': ['contributor', 'admin'],
    // Gérer les espaces et leurs contributeurs (EF-30) ; tout voir, tout organiser.
    'documents.manage': ['admin'],
  },
  notificationTypes: [
    { type: 'documents.uploaded', label: 'Document déposé dans mon espace' },
    { type: 'documents.quarantined', label: 'Fichier mis en quarantaine' },
  ],
  homeBlocks: [{ id: 'recent-documents', title: 'Documents récents', order: 30, column: 'main' }],
  auditActions: [
    'documents.uploaded',
    'documents.version_uploaded',
    'documents.downloaded',
    'documents.updated',
    'documents.access_changed',
    'documents.deleted',
    'documents.restored',
    'documents.purged',
    'documents.folder_created',
    'documents.folder_updated',
    'documents.folder_deleted',
    'documents.folder_restored',
    'documents.space_created',
    'documents.space_updated',
    'documents.space_contributors_changed',
  ],
});
