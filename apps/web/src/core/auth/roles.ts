import { fr } from '../../i18n/fr';

const ORDER = ['admin', 'editor', 'contributor', 'agent'] as const;

/** Libellé du rôle le plus élevé de l'utilisateur (EF-07). */
export function roleLabel(roles: string[]): string {
  const top = ORDER.find((r) => roles.includes(r)) ?? 'agent';
  return fr.user.roles[top];
}

export const initials = (firstName: string, lastName: string) =>
  `${firstName.charAt(0)}${lastName.charAt(0)}`.toUpperCase();
