export type Mode = 'onsite' | 'remote';
export type SessionState = 'open' | 'full' | 'closed' | 'finished' | 'cancelled';

export interface Course {
  id: string;
  title: string;
  description: string;
  audience: string;
  duration: string;
  mode: Mode;
  location: string;
  instructor: string;
  theme: string;
  active: boolean;
}
export interface CourseListItem extends Course {
  nextSession: string | null;
}
export interface CourseList {
  total: number;
  page: number;
  pageSize: number;
  themes: string[];
  items: CourseListItem[];
}
export interface TrainingSession {
  id: string;
  startsAt: string;
  endsAt: string;
  deadline: string;
  capacity: number;
  taken: number;
  waiting: number;
  state: SessionState;
  mine: { status: 'enrolled' | 'waitlist' | 'present' | 'absent'; position: number | null } | null;
}
export interface CourseDetail extends Course {
  sessions: TrainingSession[];
}
export interface Enrollee {
  userId: string;
  firstName: string;
  lastName: string;
  email: string;
  department: string | null;
  status: 'enrolled' | 'waitlist' | 'present' | 'absent';
}
export interface Enrollees {
  session: {
    id: string;
    course: string;
    startsAt: string;
    endsAt: string;
    capacity: number;
    started: boolean;
  };
  items: Enrollee[];
}
