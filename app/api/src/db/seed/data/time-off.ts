// The demo's time off: allowances, and the leave "stories" that make the demo feel lived in.
//
// Story dates are offsets in working days (weekdays that aren't holidays) from day 0: the day the
// seed runs, or the next working day if that isn't one. So every run (and Phase 3's nightly reset)
// has people out this week, requests waiting on the demo manager and upcoming leave for the demo
// employee. `buildLeaveRequestRows` turns them into dates and checks them.

// Allowances are the defaults every employee gets (`DEFAULT_ALLOWANCE_DAYS` in
// time-off/allowances.ts), the same as for people Admin adds.
import type { LeaveTypeName } from '../../../time-off/request-input';

export type SeedLeaveType = LeaveTypeName;
export type SeedLeaveStatus = 'PENDING' | 'APPROVED' | 'DENIED' | 'CANCELLED';

export type SeedLeaveStory = {
  /** Stable handle for the request's ID. */
  key: string;
  /** The employee's seed key. */
  employee: string;
  type: SeedLeaveType;
  /** First day, in working days from day 0 (negative is in the past). */
  start: number;
  /** How many working days it covers, at least 1. The last day is `length - 1` after the start. */
  length: number;
  /** The first day is the afternoon only. */
  startsMidday?: boolean;
  /** The last day is the morning only. */
  endsMidday?: boolean;
  status: SeedLeaveStatus;
  note?: string;
  /** The approver's note, or a denial's reason. */
  decisionNote?: string;
  /**
   * When it was submitted, in working days from day 0 (at 09:30 Denver time). Defaults to 3
   * working days before the start, or before day 0 if it started already.
   */
  submitted?: number;
  /** When it was decided or cancelled (at 14:00), in working days. Defaults to a day after submitting. */
  closed?: number;
};

// One line per request reads like a table; Prettier would spread each over ~10 lines.
// prettier-ignore
export const seedLeaveStories: readonly SeedLeaveStory[] = [
  // ── Sam (demo employee): history, an upcoming vacation, a denial and a pending request ────
  { key: 'sam-spring-trip', employee: 'sam', type: 'VACATION', start: -120, length: 5, status: 'APPROVED', note: 'Trip to see family in Taipei.' },
  { key: 'sam-sick-day', employee: 'sam', type: 'SICK', start: -50, length: 1, status: 'APPROVED', submitted: -50, closed: -50 },
  { key: 'sam-long-weekend', employee: 'sam', type: 'VACATION', start: -35, length: 2, status: 'CANCELLED', note: 'Long weekend away.' },
  { key: 'sam-release-day', employee: 'sam', type: 'PERSONAL', start: -25, length: 1, status: 'DENIED', note: 'Moving day.', decisionNote: "It's release day for the design system. Could you pick another day that week?" },
  { key: 'sam-upcoming-vacation', employee: 'sam', type: 'VACATION', start: 25, length: 5, status: 'APPROVED', note: 'Family trip', decisionNote: 'Enjoy it!', submitted: -6, closed: -3 },
  { key: 'sam-pending', employee: 'sam', type: 'VACATION', start: 15, length: 3, endsMidday: true, status: 'PENDING', note: 'Friend’s wedding in Portland.', submitted: -2 },

  // ── Jordan (demo manager): their own pending request, their team's, and recent decisions ──
  { key: 'jordan-summer', employee: 'jordan', type: 'VACATION', start: -60, length: 5, status: 'APPROVED' },
  { key: 'jordan-pending', employee: 'jordan', type: 'VACATION', start: 8, length: 3, status: 'PENDING', note: 'Visiting my parents.', submitted: -4 },
  { key: 'nina-pending', employee: 'nina', type: 'VACATION', start: 9, length: 2, status: 'PENDING', note: 'Ski trip with my sister.', submitted: -5 },
  { key: 'leo-pending', employee: 'leo', type: 'VACATION', start: 20, length: 5, status: 'PENDING', note: 'Moving into the new apartment.', submitted: -1 },
  { key: 'nina-autumn', employee: 'nina', type: 'VACATION', start: -40, length: 5, status: 'APPROVED' },
  { key: 'nina-appointment', employee: 'nina', type: 'PERSONAL', start: 2, length: 1, startsMidday: true, status: 'APPROVED', note: 'Appointment in the afternoon.', submitted: -3, closed: -2 },
  { key: 'leo-sick', employee: 'leo', type: 'SICK', start: -12, length: 2, status: 'APPROVED', submitted: -12, closed: -11 },
  { key: 'leo-cancelled', employee: 'leo', type: 'PERSONAL', start: -20, length: 1, status: 'CANCELLED' },

  // ── Priya (demo admin): some used leave, and a pending request from Rosa ──────────────────
  { key: 'priya-vacation', employee: 'priya', type: 'VACATION', start: -70, length: 3, status: 'APPROVED' },
  { key: 'priya-sick', employee: 'priya', type: 'SICK', start: -15, length: 1, status: 'APPROVED', submitted: -15, closed: -15 },
  { key: 'rosa-pending', employee: 'rosa', type: 'VACATION', start: 12, length: 2, status: 'PENDING', note: 'Long weekend in Santa Fe.', submitted: -2 },
  { key: 'theo-vacation', employee: 'theo', type: 'VACATION', start: 6, length: 3, status: 'APPROVED', submitted: -8, closed: -7 },

  // ── Admin's demo (2.5): Tom's request moves when he changes manager; Ravi's is cancelled ──
  { key: 'tom-pending', employee: 'tom', type: 'VACATION', start: 18, length: 2, status: 'PENDING', note: 'Climbing trip in Moab.', submitted: -3 },
  { key: 'ravi-pending', employee: 'ravi', type: 'VACATION', start: 22, length: 3, status: 'PENDING', note: 'Visiting family in Pune.', submitted: -2 },

  // ── Former employees: past leave only, all before they left ──────────────────────────────
  { key: 'rachel-vacation', employee: 'rachel', type: 'VACATION', start: -130, length: 5, status: 'APPROVED', note: 'Road trip up the coast.' },
  { key: 'ian-vacation', employee: 'ian', type: 'VACATION', start: -75, length: 3, status: 'APPROVED' },

  // ── The company: approved absences over the last and next three weeks, some out today ────
  { key: 'marcus-vacation', employee: 'marcus', type: 'VACATION', start: -1, length: 3, status: 'APPROVED' },
  { key: 'aisha-day-off', employee: 'aisha', type: 'VACATION', start: 0, length: 1, status: 'APPROVED' },
  { key: 'owen-vacation', employee: 'owen', type: 'VACATION', start: -2, length: 5, status: 'APPROVED' },
  { key: 'victor-afternoon', employee: 'victor', type: 'PERSONAL', start: 0, length: 1, startsMidday: true, status: 'APPROVED' },
  { key: 'yuki-sick', employee: 'yuki', type: 'SICK', start: -1, length: 1, status: 'APPROVED', submitted: -1, closed: -1 },
  { key: 'olivia-personal', employee: 'olivia', type: 'PERSONAL', start: 1, length: 1, status: 'APPROVED' },
  { key: 'grace-vacation', employee: 'grace', type: 'VACATION', start: 2, length: 5, status: 'APPROVED' },
  { key: 'megan-vacation', employee: 'megan', type: 'VACATION', start: 3, length: 2, status: 'APPROVED' },
  { key: 'ruby-vacation', employee: 'ruby', type: 'VACATION', start: 5, length: 4, status: 'APPROVED' },
  { key: 'chloe-vacation', employee: 'chloe', type: 'VACATION', start: 10, length: 5, status: 'APPROVED' },
  { key: 'diego-vacation', employee: 'diego', type: 'VACATION', start: 12, length: 4, status: 'APPROVED' },
  { key: 'helen-vacation', employee: 'helen', type: 'VACATION', start: 14, length: 3, status: 'APPROVED' },
  { key: 'amara-sick', employee: 'amara', type: 'SICK', start: -3, length: 1, status: 'APPROVED', submitted: -3, closed: -3 },
  { key: 'ben-sick', employee: 'ben', type: 'SICK', start: -6, length: 2, status: 'APPROVED', submitted: -6, closed: -5 },
  { key: 'ravi-vacation', employee: 'ravi', type: 'VACATION', start: -5, length: 3, status: 'APPROVED' },
  { key: 'felix-vacation', employee: 'felix', type: 'VACATION', start: -10, length: 5, status: 'APPROVED' },
  { key: 'dana-vacation', employee: 'dana', type: 'VACATION', start: -14, length: 4, status: 'APPROVED' },
  { key: 'andre-sick', employee: 'andre', type: 'SICK', start: -9, length: 1, status: 'APPROVED', submitted: -9, closed: -8 },
];
