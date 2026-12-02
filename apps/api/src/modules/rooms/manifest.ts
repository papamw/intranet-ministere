import { defineModule } from '../../core/modules/manifest.js';

export default defineModule({
  id: 'rooms',
  name: 'Réservation de salles',
  description: 'Calendrier de disponibilité des salles de réunion et réservation de créneaux.',
  version: '0.2.0',
  minCoreVersion: '1.4.0',
  route: '/salles',
  row: 'complementary',
  order: 30,
  // Un agent connecté ; jamais un visiteur (une réservation révèle une réunion).
  defaultRoles: ['agent', 'contributor', 'editor', 'admin'],
  permissions: {
    // Voir les disponibilités et réserver (SAL-02, SAL-03) ; modifier ou annuler ses réservations (SAL-04).
    'rooms.read': ['agent', 'contributor', 'editor', 'admin'],
    'rooms.book': ['agent', 'contributor', 'editor', 'admin'],
    // Gestionnaire : catalogue des salles, annulation de la réservation d'autrui (SAL-01, SAL-04). Rôles existants
    // réutilisés ; l'administrateur peut accorder ce droit à un rôle dédié (Administration > Rôles).
    'rooms.manage': ['editor', 'admin'],
  },
  notificationTypes: [{ type: 'rooms.cancelled', label: 'Réservation de salle annulée' }],
  auditActions: [
    'rooms.room_created',
    'rooms.room_updated',
    'rooms.booking_created',
    'rooms.booking_updated',
    'rooms.booking_cancelled',
  ],
});
