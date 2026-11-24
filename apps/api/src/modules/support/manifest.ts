import { defineModule } from '../../core/modules/manifest.js';

export default defineModule({
  id: 'support',
  name: 'Support informatique',
  description: 'Demandes d’assistance adressées à la DSSI.',
  version: '0.2.0',
  minCoreVersion: '1.4.0',
  route: '/support',
  row: 'complementary',
  order: 20,
  // Un agent connecté ; jamais un visiteur (les demandes contiennent des données personnelles).
  defaultRoles: ['agent', 'contributor', 'editor', 'admin'],
  permissions: {
    // Créer une demande, lire et compléter les siennes (SUP-01, SUP-03).
    'support.create': ['agent', 'contributor', 'editor', 'admin'],
    // Technicien : toutes les demandes, attribution, statut, notes internes (SUP-04).
    // Rôles existants réutilisés ; l'administrateur peut aussi accorder ce droit à un rôle dédié (Administration > Rôles).
    'support.manage': ['editor', 'admin'],
  },
  notificationTypes: [
    { type: 'support.created', label: 'Nouvelle demande d’assistance' },
    { type: 'support.replied', label: 'Réponse à une demande' },
    { type: 'support.assigned', label: 'Demande attribuée' },
    { type: 'support.status', label: 'Changement de statut d’une demande' },
    { type: 'support.quarantined', label: 'Pièce jointe mise en quarantaine' },
  ],
  homeBlocks: [{ id: 'my-requests', title: 'Mes demandes en cours', order: 30, column: 'side' }],
  auditActions: [
    'support.created',
    'support.viewed',
    'support.replied',
    'support.note_added',
    'support.assigned',
    'support.unassigned',
    'support.status_changed',
    'support.attachment_added',
    'support.attachment_downloaded',
  ],
});
