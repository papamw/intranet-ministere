import { defineModule } from '../../core/modules/manifest.js';

export default defineModule({
  id: 'news',
  name: 'Actualités et annonces',
  description: 'Publication et validation des communications internes.',
  version: '0.3.0',
  minCoreVersion: '1.3.0',
  route: '/actualites',
  row: 'main',
  order: 20,
  permissions: {
    // Lire les publications publiées : tous les rôles, et les visiteurs non connectés (AD-11).
    'news.read': ['visitor', 'agent', 'contributor', 'editor', 'admin'],
    // Rédiger et soumettre pour validation (EF-23) : contributeur de direction, éditeur.
    'news.submit': ['contributor', 'editor', 'admin'],
    // Valider, publier, refuser, archiver, épingler ; gérer l'agenda (EF-22, EF-23, EF-13).
    'news.publish': ['editor', 'admin'],
    // Gérer les catégories (EF-20) et supprimer les brouillons d'autrui.
    'news.manage': ['admin'],
  },
  notificationTypes: [
    { type: 'news.submitted', label: 'Actualité soumise à validation' },
    { type: 'news.published', label: 'Nouvelle annonce' },
    { type: 'news.rejected', label: 'Actualité refusée' },
    { type: 'news.quarantined', label: 'Pièce jointe mise en quarantaine' },
  ],
  homeBlocks: [
    { id: 'pinned', title: 'À la une', order: 5, column: 'main' },
    { id: 'recent-news', title: 'Actualités récentes', order: 20, column: 'main' },
    { id: 'agenda', title: 'Agenda', order: 20, column: 'side' },
  ],
  auditActions: [
    'news.created',
    'news.updated',
    'news.submitted',
    'news.withdrawn',
    'news.published',
    'news.rejected',
    'news.archived',
    'news.restored',
    'news.pinned',
    'news.unpinned',
    'news.corrected',
    'news.deleted',
    'news.attachment_added',
    'news.attachment_removed',
    'news.attachment_downloaded',
    'news.category_created',
    'news.category_updated',
    'news.category_deleted',
    'news.event_created',
    'news.event_updated',
    'news.event_deleted',
  ],
});
