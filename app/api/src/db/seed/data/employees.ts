// The demo company's 50 employees, hand-written so the data reads well and matches the mockups.
// People, titles, managers, locations, colours, start months and bios from the mockups are kept as
// they appear there (Helen Ward, Marcus Lee, Jordan Reyes's Platform team, Ravi Kumar's team, ...).
//
// Listed top-down by department. `manager` is another entry's `key`; the seed inserts managers
// before their reports. Roles default from the org chart (anyone with reports is a MANAGER), so
// only exceptions such as the admin set `role`.

import type { DepartmentSlug } from './departments';

export type SeedEmployee = {
  /** Stable handle used for manager links and for deterministic IDs. */
  key: string;
  firstName: string;
  lastName: string;
  preferredName?: string;
  pronouns: string;
  jobTitle: string;
  department: DepartmentSlug;
  manager: string | null;
  location: string;
  avatarColor: string;
  /** ISO date, YYYY-MM-DD. */
  hireDate: string;
  role?: 'EMPLOYEE' | 'MANAGER' | 'ADMIN';
  /** Links this employee to the Cognito demo user of the same name (see 1.9). */
  authUsername?: 'demo-employee' | 'demo-manager' | 'demo-admin';
  phone?: string;
  bio?: string;
};

// One line per person reads like a table; Prettier would spread each over ~15 lines.
// prettier-ignore
export const seedEmployees: readonly SeedEmployee[] = [
  // ── Executive ────────────────────────────────────────────────────────────
  { key: 'helen', firstName: 'Helen', lastName: 'Ward', pronouns: 'she/her', jobTitle: 'Chief Executive Officer', department: 'executive', manager: null, location: 'Denver', avatarColor: '#e5e5ea', hireDate: '2016-04-11', bio: 'Founded Trellis to make the boring parts of work disappear.' },

  // ── Engineering ──────────────────────────────────────────────────────────
  { key: 'marcus', firstName: 'Marcus', lastName: 'Lee', pronouns: 'he/him', jobTitle: 'VP of Engineering', department: 'engineering', manager: 'helen', location: 'Denver', avatarColor: '#fb923c', hireDate: '2017-09-05' },
  { key: 'wei', firstName: 'Wei', lastName: 'Zhang', pronouns: 'he/him', jobTitle: 'Staff Software Engineer', department: 'engineering', manager: 'marcus', location: 'Denver', avatarColor: '#fbbf24', hireDate: '2018-10-15' },

  // Platform team (the demo manager and demo employee)
  { key: 'jordan', firstName: 'Jordan', lastName: 'Reyes', pronouns: 'they/them', jobTitle: 'Engineering Manager', department: 'engineering', manager: 'marcus', location: 'Denver', avatarColor: '#7c83ff', hireDate: '2020-01-13', authUsername: 'demo-manager', phone: '(555) 014-9902', bio: 'Leads the Platform team. Previously built payments infrastructure.' },
  { key: 'nina', firstName: 'Nina', lastName: 'Alvarez', pronouns: 'she/her', jobTitle: 'Senior Software Engineer', department: 'engineering', manager: 'jordan', location: 'Denver', avatarColor: '#f0abfc', hireDate: '2021-03-08', phone: '(555) 014-2231', bio: 'Platform team. Owns the time-off service and our GraphQL gateway. Ask me about caching.' },
  { key: 'sam', firstName: 'Sam', lastName: 'Chen', pronouns: 'he/him', jobTitle: 'Software Engineer', department: 'engineering', manager: 'jordan', location: 'Remote · Austin', avatarColor: '#60a5fa', hireDate: '2023-08-14', authUsername: 'demo-employee', phone: '(555) 014-7781', bio: 'Frontend focused. Design systems nerd.' },
  { key: 'leo', firstName: 'Leo', lastName: 'Park', pronouns: 'he/him', jobTitle: 'Software Engineer', department: 'engineering', manager: 'jordan', location: 'Denver', avatarColor: '#fbbf24', hireDate: '2024-05-06', phone: '(555) 014-3320', bio: 'Backend and infra. Currently moving apartments, send boxes.' },

  // Quality & Reliability team
  { key: 'ravi', firstName: 'Ravi', lastName: 'Kumar', pronouns: 'he/him', jobTitle: 'Engineering Manager', department: 'engineering', manager: 'marcus', location: 'Denver', avatarColor: '#a78bfa', hireDate: '2019-06-03', phone: '(555) 014-6655', bio: 'Leads Quality & Reliability.' },
  { key: 'aisha', firstName: 'Aisha', lastName: 'Bello', pronouns: 'she/her', jobTitle: 'QA Engineer', department: 'engineering', manager: 'ravi', location: 'Remote · Atlanta', avatarColor: '#f87171', hireDate: '2022-10-03', phone: '(555) 014-1187', bio: 'Keeps us honest. Playwright enthusiast.' },
  { key: 'tom', firstName: 'Tom', lastName: 'Becker', pronouns: 'he/him', jobTitle: 'Site Reliability Engineer', department: 'engineering', manager: 'ravi', location: 'Remote · Portland', avatarColor: '#2dd4bf', hireDate: '2025-12-01', phone: '(555) 014-4410', bio: 'On-call wrangler.' },
  { key: 'mia', firstName: 'Mia', lastName: 'Torres', pronouns: 'she/her', jobTitle: 'Software Engineer II', department: 'engineering', manager: 'ravi', location: 'Denver', avatarColor: '#34d399', hireDate: '2024-02-12', phone: '(555) 014-2290', bio: 'Mobile + web.' },

  // Web team
  { key: 'hannah', firstName: 'Hannah', lastName: 'Schultz', pronouns: 'she/her', jobTitle: 'Engineering Manager', department: 'engineering', manager: 'marcus', location: 'Denver', avatarColor: '#2dd4bf', hireDate: '2020-08-17', bio: 'Leads the Web team.' },
  { key: 'owen', firstName: 'Owen', lastName: 'Fischer', pronouns: 'he/him', jobTitle: 'Senior Software Engineer', department: 'engineering', manager: 'hannah', location: 'Remote · Seattle', avatarColor: '#60a5fa', hireDate: '2021-11-01' },
  { key: 'lucia', firstName: 'Lucía', lastName: 'Romero', pronouns: 'she/her', jobTitle: 'Software Engineer', department: 'engineering', manager: 'hannah', location: 'Denver', avatarColor: '#fb923c', hireDate: '2023-03-20' },
  { key: 'daniel', firstName: 'Daniel', lastName: 'Kim', pronouns: 'he/him', jobTitle: 'Software Engineer II', department: 'engineering', manager: 'hannah', location: 'Remote · Boston', avatarColor: '#a78bfa', hireDate: '2022-06-27' },
  { key: 'zara', firstName: 'Zara', lastName: 'Ahmed', pronouns: 'she/her', jobTitle: 'Software Engineer', department: 'engineering', manager: 'hannah', location: 'Denver', avatarColor: '#f0abfc', hireDate: '2024-09-09' },
  { key: 'jonas', firstName: 'Jonas', lastName: 'Berg', pronouns: 'he/him', jobTitle: 'Frontend Engineer', department: 'engineering', manager: 'hannah', location: 'Remote · Minneapolis', avatarColor: '#34d399', hireDate: '2025-04-14' },

  // ── Product ──────────────────────────────────────────────────────────────
  { key: 'grace', firstName: 'Grace', lastName: 'Holloway', pronouns: 'she/her', jobTitle: 'VP of Product', department: 'product', manager: 'helen', location: 'Denver', avatarColor: '#60a5fa', hireDate: '2018-02-19' },
  { key: 'ben', firstName: 'Ben', lastName: 'Carter', pronouns: 'he/him', jobTitle: 'Group Product Manager', department: 'product', manager: 'grace', location: 'Denver', avatarColor: '#34d399', hireDate: '2020-04-06' },
  { key: 'olivia', firstName: 'Olivia', lastName: 'Grant', pronouns: 'she/her', jobTitle: 'Product Manager', department: 'product', manager: 'ben', location: 'Denver', avatarColor: '#f87171', hireDate: '2022-01-10' },
  { key: 'maya', firstName: 'Maya', lastName: 'Robinson', pronouns: 'she/her', jobTitle: 'Product Manager', department: 'product', manager: 'ben', location: 'Denver', avatarColor: '#a78bfa', hireDate: '2023-09-18' },
  { key: 'ethan', firstName: 'Ethan', lastName: 'Brooks', pronouns: 'he/him', jobTitle: 'Associate Product Manager', department: 'product', manager: 'ben', location: 'Remote · Salt Lake City', avatarColor: '#2dd4bf', hireDate: '2025-06-02' },
  { key: 'sofia', firstName: 'Sofia', lastName: 'Lindqvist', pronouns: 'she/her', jobTitle: 'Senior Product Manager', department: 'product', manager: 'grace', location: 'Remote · Minneapolis', avatarColor: '#fbbf24', hireDate: '2021-05-24' },
  { key: 'noah', firstName: 'Noah', lastName: 'Patel', pronouns: 'he/him', jobTitle: 'Product Analyst', department: 'product', manager: 'grace', location: 'Denver', avatarColor: '#7c83ff', hireDate: '2024-01-08' },

  // ── Design ───────────────────────────────────────────────────────────────
  { key: 'elena', firstName: 'Elena', lastName: 'Rossi', pronouns: 'she/her', jobTitle: 'Director of Design', department: 'design', manager: 'helen', location: 'Denver', avatarColor: '#f0abfc', hireDate: '2018-07-23' },
  { key: 'ruby', firstName: 'Ruby', lastName: 'Hughes', pronouns: 'she/her', jobTitle: 'Brand Designer', department: 'design', manager: 'elena', location: 'Denver', avatarColor: '#f87171', hireDate: '2023-04-03' },
  { key: 'marta', firstName: 'Marta', lastName: 'Silva', pronouns: 'she/her', jobTitle: 'Design Lead', department: 'design', manager: 'elena', location: 'Denver', avatarColor: '#2dd4bf', hireDate: '2020-10-12' },
  // Kai and Inês: "joining the Product Design team this month" in the announcements mockup.
  { key: 'kai', firstName: 'Kai', lastName: 'Nakamura', pronouns: 'they/them', jobTitle: 'Product Designer', department: 'design', manager: 'marta', location: 'Denver', avatarColor: '#60a5fa', hireDate: '2026-12-01' },
  { key: 'ines', firstName: 'Inês', lastName: 'Duarte', pronouns: 'she/her', jobTitle: 'Product Designer', department: 'design', manager: 'marta', location: 'Remote · San Diego', avatarColor: '#fb923c', hireDate: '2026-12-01' },
  { key: 'felix', firstName: 'Felix', lastName: 'Wagner', pronouns: 'he/him', jobTitle: 'UX Researcher', department: 'design', manager: 'marta', location: 'Denver', avatarColor: '#34d399', hireDate: '2022-08-15' },

  // ── People Ops ───────────────────────────────────────────────────────────
  { key: 'priya', firstName: 'Priya', lastName: 'Shah', pronouns: 'she/her', jobTitle: 'Head of People', department: 'people-ops', manager: 'helen', location: 'Denver', avatarColor: '#4ade80', hireDate: '2017-11-13', role: 'ADMIN', authUsername: 'demo-admin', bio: 'Runs People Ops. Ask me about benefits, policies and the handbook.' },
  { key: 'theo', firstName: 'Théodore', lastName: 'Laurent', preferredName: 'Theo', pronouns: 'he/him', jobTitle: 'People Partner', department: 'people-ops', manager: 'priya', location: 'Denver', avatarColor: '#a78bfa', hireDate: '2021-07-19' },
  { key: 'rosa', firstName: 'Rosa', lastName: 'Delgado', pronouns: 'she/her', jobTitle: 'People Operations Specialist', department: 'people-ops', manager: 'priya', location: 'Denver', avatarColor: '#f0abfc', hireDate: '2022-11-07' },
  { key: 'amara', firstName: 'Amara', lastName: 'Nwosu', pronouns: 'she/her', jobTitle: 'Recruiting Lead', department: 'people-ops', manager: 'priya', location: 'Denver', avatarColor: '#fbbf24', hireDate: '2020-03-02' },
  { key: 'jake', firstName: 'Jake', lastName: 'Morrison', pronouns: 'he/him', jobTitle: 'Technical Recruiter', department: 'people-ops', manager: 'amara', location: 'Remote · Phoenix', avatarColor: '#60a5fa', hireDate: '2023-01-17' },
  { key: 'lily', firstName: 'Lily', lastName: 'Chen', pronouns: 'she/her', jobTitle: 'Recruiting Coordinator', department: 'people-ops', manager: 'amara', location: 'Denver', avatarColor: '#2dd4bf', hireDate: '2025-02-24' },

  // ── Finance ──────────────────────────────────────────────────────────────
  { key: 'dana', firstName: 'Dana', lastName: 'Okafor', pronouns: 'she/her', jobTitle: 'Chief Financial Officer', department: 'finance', manager: 'helen', location: 'Denver', avatarColor: '#fbbf24', hireDate: '2019-01-07' },
  { key: 'chloe', firstName: 'Chloe', lastName: 'Bennett', pronouns: 'she/her', jobTitle: 'Financial Analyst', department: 'finance', manager: 'dana', location: 'Denver', avatarColor: '#f87171', hireDate: '2022-03-28' },
  { key: 'arjun', firstName: 'Arjun', lastName: 'Mehta', pronouns: 'he/him', jobTitle: 'FP&A Analyst', department: 'finance', manager: 'dana', location: 'Remote · Dallas', avatarColor: '#a78bfa', hireDate: '2025-08-11' },
  { key: 'victor', firstName: 'Victor', lastName: 'Hale', pronouns: 'he/him', jobTitle: 'Controller', department: 'finance', manager: 'dana', location: 'Denver', avatarColor: '#7c83ff', hireDate: '2019-09-09' },
  { key: 'nora', firstName: 'Nora', lastName: 'Feldman', pronouns: 'she/her', jobTitle: 'Senior Accountant', department: 'finance', manager: 'victor', location: 'Denver', avatarColor: '#34d399', hireDate: '2021-02-01' },
  { key: 'isaac', firstName: 'Isaac', lastName: 'Morgan', pronouns: 'he/him', jobTitle: 'Accounts Payable Specialist', department: 'finance', manager: 'victor', location: 'Remote · Kansas City', avatarColor: '#fb923c', hireDate: '2024-07-15' },

  // ── Sales ────────────────────────────────────────────────────────────────
  { key: 'carlos', firstName: 'Carlos', lastName: 'Mendes', pronouns: 'he/him', jobTitle: 'VP of Sales', department: 'sales', manager: 'helen', location: 'Remote · New York', avatarColor: '#f87171', hireDate: '2019-05-20' },
  { key: 'megan', firstName: 'Megan', lastName: 'Price', pronouns: 'she/her', jobTitle: 'Sales Manager', department: 'sales', manager: 'carlos', location: 'Remote · New York', avatarColor: '#2dd4bf', hireDate: '2020-06-15' },
  { key: 'andre', firstName: 'Andre', lastName: 'Thompson', pronouns: 'he/him', jobTitle: 'Account Executive', department: 'sales', manager: 'megan', location: 'Remote · Chicago', avatarColor: '#fbbf24', hireDate: '2022-09-12' },
  { key: 'yuki', firstName: 'Yuki', lastName: 'Tanaka', pronouns: 'she/her', jobTitle: 'Account Executive', department: 'sales', manager: 'megan', location: 'Denver', avatarColor: '#60a5fa', hireDate: '2023-06-05' },
  { key: 'ella', firstName: 'Ella', lastName: 'Novak', pronouns: 'she/her', jobTitle: 'Account Executive', department: 'sales', manager: 'megan', location: 'Denver', avatarColor: '#f0abfc', hireDate: '2024-11-04' },
  { key: 'liam', firstName: 'Liam', lastName: "O'Connor", pronouns: 'he/him', jobTitle: 'Sales Development Representative', department: 'sales', manager: 'megan', location: 'Remote · Boston', avatarColor: '#34d399', hireDate: '2025-10-06' },
  { key: 'fatima', firstName: 'Fatima', lastName: 'Rahman', pronouns: 'she/her', jobTitle: 'Customer Success Lead', department: 'sales', manager: 'carlos', location: 'Denver', avatarColor: '#a78bfa', hireDate: '2021-09-27' },
  { key: 'diego', firstName: 'Diego', lastName: 'Santos', pronouns: 'he/him', jobTitle: 'Customer Success Manager', department: 'sales', manager: 'fatima', location: 'Remote · Miami', avatarColor: '#f87171', hireDate: '2023-11-13' },
];
