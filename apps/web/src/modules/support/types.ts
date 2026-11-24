/** Formes des réponses de l'API du module Support (`/api/support`). */
export type Status = 'new' | 'in_progress' | 'waiting_requester' | 'resolved' | 'closed';
export type Category = 'workstation' | 'mail' | 'network' | 'application' | 'other';
export type Urgency = 'normal' | 'high';
export type ScanStatus = 'pending' | 'clean' | 'infected' | 'error';

export interface Person {
  id: string;
  firstName: string;
  lastName: string;
}

export interface TicketSummary {
  id: string;
  reference: string;
  title: string;
  category: Category;
  urgency: Urgency;
  status: Status;
  requester: Person | null;
  assignee: Person | null;
  createdAt: string;
  updatedAt: string;
}

export interface Message {
  id: string;
  author: Person | null;
  body: string;
  internal: boolean;
  createdAt: string;
}

export interface Attachment {
  id: string;
  name: string;
  extension: string;
  size: number;
  scanStatus: ScanStatus;
}

export interface TicketDetail extends TicketSummary {
  description: string;
  resolvedAt: string | null;
  closedAt: string | null;
  messages: Message[];
  attachments: Attachment[];
  abilities: { reply: boolean; close: boolean; manage: boolean };
}

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}
