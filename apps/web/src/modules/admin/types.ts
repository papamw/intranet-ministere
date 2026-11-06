/** Formes des réponses de l'API d'administration (`docs/administration.md`). */
export interface ModuleState {
  id: string;
  name: string;
  description: string | null;
  version: string;
  row: 'main' | 'complementary';
  order: number;
  route: string;
  enabled: boolean;
  installed: boolean;
  core: boolean;
  comingSoon: boolean;
  audience: string[];
}

export interface Role {
  code: string;
  name: string;
  description: string | null;
  users: number;
  permissions: string[];
}

export interface Department {
  id: string;
  code: string;
  name: string;
}

export interface AdminUser {
  id: string;
  employeeNumber: string;
  firstName: string;
  lastName: string;
  email: string;
  active: boolean;
  mustChangePassword: boolean;
  lockedUntil: string | null;
  lastLoginAt: string | null;
  department: Department | null;
  roles: string[];
}

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface AuditEntry {
  id: string;
  occurredAt: string;
  action: string;
  objectType: string | null;
  objectId: string | null;
  ipAddress: string | null;
  details: unknown;
  user: { id: string; employeeNumber: string; firstName: string; lastName: string } | null;
}

export const ROLE_ORDER = ['agent', 'contributor', 'editor', 'admin'] as const;
