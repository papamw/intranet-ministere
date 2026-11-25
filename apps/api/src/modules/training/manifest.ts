import { defineModule } from '../../core/modules/manifest.js';

export default defineModule({
  id: 'training',
  name: 'Formations',
  description: 'Catalogue des formations internes, sessions et inscriptions.',
  version: '0.2.0',
  minCoreVersion: '1.4.0',
  route: '/formations',
  row: 'complementary',
  order: 40,
  // Un agent connecté ; l'inscription exige un compte de toute façon (décision du 25/11/2026).
  defaultRoles: ['agent', 'contributor', 'editor', 'admin'],
  permissions: {
    // Catalogue, s'inscrire et se désinscrire (FOR-01, FOR-03).
    'training.read': ['agent', 'contributor', 'editor', 'admin'],
    // Responsable de formation : formations, sessions, inscrits, présences, export (FOR-04). Rôles existants
    // réutilisés ; l'administrateur peut accorder ce droit à un rôle dédié (Administration > Rôles).
    'training.manage': ['editor', 'admin'],
  },
  notificationTypes: [
    { type: 'training.enrolled', label: 'Inscription à une formation' },
    { type: 'training.promoted', label: 'Place obtenue depuis la liste d’attente' },
    { type: 'training.session-changed', label: 'Session de formation modifiée' },
    { type: 'training.session-cancelled', label: 'Session de formation annulée' },
    { type: 'training.reminder', label: 'Rappel de formation' },
  ],
  homeBlocks: [{ id: 'upcoming', title: 'Prochaines formations', order: 40, column: 'side' }],
  auditActions: [
    'training.course_created',
    'training.course_updated',
    'training.session_created',
    'training.session_updated',
    'training.session_cancelled',
    'training.enrolled',
    'training.waitlisted',
    'training.unenrolled',
    'training.promoted',
    'training.attendance_recorded',
    'training.exported',
  ],
});
