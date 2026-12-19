// The demo company's 50 employees and 2 former employees, hand-written so the data reads well and matches the mockups.
// People, titles, managers, locations, colours, start months, bios and skills from the mockups are
// kept as they appear there (Helen Ward, Marcus Lee, Jordan Reyes's Platform team, Ravi Kumar's
// team, ...). Everyone else has a one-sentence bio and 2 to 6 skills written to match their job.
//
// Listed top-down by department. `manager` is another entry's `key`; the seed inserts managers
// before their reports. Roles default from the org chart (anyone with reports is a MANAGER), so
// only exceptions such as the admin set `role`.
//
// Former employees (`deactivatedDaysAgo`) come last. They keep their manager, and nobody reports
// to them: their teams were moved when they left (Admin, 2.5).

import type { DepartmentSlug } from './departments';
import type { SkillName } from './skills';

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
  /**
   * Former employees only: how many days before the seed date they were deactivated, at 17:00
   * Denver time. Relative, so "a few months ago" stays true on every reset.
   */
  deactivatedDaysAgo?: number;
  /** Links this employee to the Cognito demo user of the same name (see 1.9). */
  authUsername?: 'demo-employee' | 'demo-manager' | 'demo-admin';
  phone?: string;
  /** One sentence, shown under "About" on the profile. */
  bio: string;
  /** 2 to 6 skills from the catalogue, in display order. */
  skills: readonly SkillName[];
};

// One line per person reads like a table; Prettier would spread each over ~15 lines.
// prettier-ignore
export const seedEmployees: readonly SeedEmployee[] = [
  // ── Executive ────────────────────────────────────────────────────────────
  { key: 'helen', firstName: 'Helen', lastName: 'Ward', pronouns: 'she/her', jobTitle: 'Chief Executive Officer', department: 'executive', manager: null, location: 'Denver', avatarColor: '#e5e5ea', hireDate: '2016-04-11', bio: 'Founded Trellis to make the boring parts of work disappear.', skills: ['Leadership', 'Public speaking', 'Product strategy'] },

  // ── Engineering ──────────────────────────────────────────────────────────
  { key: 'marcus', firstName: 'Marcus', lastName: 'Lee', pronouns: 'he/him', jobTitle: 'VP of Engineering', department: 'engineering', manager: 'helen', location: 'Denver', avatarColor: '#fb923c', hireDate: '2017-09-05', skills: ['Leadership', 'System design', 'Coaching', 'AWS'], bio: 'Runs Engineering and still sketches architecture on any whiteboard he can find.' },
  { key: 'wei', firstName: 'Wei', lastName: 'Zhang', pronouns: 'he/him', jobTitle: 'Staff Software Engineer', department: 'engineering', manager: 'marcus', location: 'Denver', avatarColor: '#fbbf24', hireDate: '2018-10-15', skills: ['TypeScript', 'GraphQL', 'Postgres', 'Node.js', 'System design'], bio: 'Staff engineer across all three teams, usually untangling the slowest query in the building.' },

  // Platform team (the demo manager and demo employee)
  { key: 'jordan', firstName: 'Jordan', lastName: 'Reyes', pronouns: 'they/them', jobTitle: 'Engineering Manager', department: 'engineering', manager: 'marcus', location: 'Denver', avatarColor: '#7c83ff', hireDate: '2020-01-13', authUsername: 'demo-manager', phone: '(555) 014-9902', bio: 'Leads the Platform team. Previously built payments infrastructure.', skills: ['Leadership', 'Node.js', 'System design'] },
  { key: 'nina', firstName: 'Nina', lastName: 'Alvarez', pronouns: 'she/her', jobTitle: 'Senior Software Engineer', department: 'engineering', manager: 'jordan', location: 'Denver', avatarColor: '#f0abfc', hireDate: '2021-03-08', phone: '(555) 014-2231', bio: 'Platform team. Owns the time-off service and our GraphQL gateway. Ask me about caching.', skills: ['TypeScript', 'GraphQL', 'Postgres', 'AWS CDK'] },
  { key: 'sam', firstName: 'Sam', lastName: 'Chen', pronouns: 'he/him', jobTitle: 'Software Engineer', department: 'engineering', manager: 'jordan', location: 'Remote · Austin', avatarColor: '#60a5fa', hireDate: '2023-08-14', authUsername: 'demo-employee', phone: '(555) 014-7781', bio: 'Frontend focused. Design systems nerd.', skills: ['React', 'CSS', 'Accessibility'] },
  { key: 'leo', firstName: 'Leo', lastName: 'Park', pronouns: 'he/him', jobTitle: 'Software Engineer', department: 'engineering', manager: 'jordan', location: 'Denver', avatarColor: '#fbbf24', hireDate: '2024-05-06', phone: '(555) 014-3320', bio: 'Backend and infra. Currently moving apartments, send boxes.', skills: ['Go', 'Node.js', 'Docker'] },

  // Quality & Reliability team
  { key: 'ravi', firstName: 'Ravi', lastName: 'Kumar', pronouns: 'he/him', jobTitle: 'Engineering Manager', department: 'engineering', manager: 'marcus', location: 'Denver', avatarColor: '#a78bfa', hireDate: '2019-06-03', phone: '(555) 014-6655', bio: 'Leads Quality & Reliability.', skills: ['SRE', 'Observability'] },
  { key: 'aisha', firstName: 'Aisha', lastName: 'Bello', pronouns: 'she/her', jobTitle: 'QA Engineer', department: 'engineering', manager: 'ravi', location: 'Remote · Atlanta', avatarColor: '#f87171', hireDate: '2022-10-03', phone: '(555) 014-1187', bio: 'Keeps us honest. Playwright enthusiast.', skills: ['Playwright', 'Testing', 'CI'] },
  { key: 'tom', firstName: 'Tom', lastName: 'Becker', pronouns: 'he/him', jobTitle: 'Site Reliability Engineer', department: 'engineering', manager: 'ravi', location: 'Remote · Portland', avatarColor: '#2dd4bf', hireDate: '2025-12-01', phone: '(555) 014-4410', bio: 'On-call wrangler.', skills: ['AWS', 'Terraform', 'Linux'] },
  { key: 'mia', firstName: 'Mia', lastName: 'Torres', pronouns: 'she/her', jobTitle: 'Software Engineer II', department: 'engineering', manager: 'ravi', location: 'Denver', avatarColor: '#34d399', hireDate: '2024-02-12', phone: '(555) 014-2290', bio: 'Mobile + web.', skills: ['React Native', 'TypeScript'] },

  // Web team
  { key: 'hannah', firstName: 'Hannah', lastName: 'Schultz', pronouns: 'she/her', jobTitle: 'Engineering Manager', department: 'engineering', manager: 'marcus', location: 'Denver', avatarColor: '#2dd4bf', hireDate: '2020-08-17', bio: 'Leads the Web team.', skills: ['Leadership', 'React', 'GraphQL', 'Coaching'] },
  { key: 'owen', firstName: 'Owen', lastName: 'Fischer', pronouns: 'he/him', jobTitle: 'Senior Software Engineer', department: 'engineering', manager: 'hannah', location: 'Remote · Seattle', avatarColor: '#60a5fa', hireDate: '2021-11-01', skills: ['React', 'TypeScript', 'GraphQL', 'Accessibility'], bio: 'Senior engineer on the Web team who cares about fast pages and readable code.' },
  { key: 'lucia', firstName: 'Lucía', lastName: 'Romero', pronouns: 'she/her', jobTitle: 'Software Engineer', department: 'engineering', manager: 'hannah', location: 'Denver', avatarColor: '#fb923c', hireDate: '2023-03-20', skills: ['React', 'CSS', 'Figma'], bio: 'Web engineer who bridges design and code, one component at a time.' },
  { key: 'daniel', firstName: 'Daniel', lastName: 'Kim', pronouns: 'he/him', jobTitle: 'Software Engineer II', department: 'engineering', manager: 'hannah', location: 'Remote · Boston', avatarColor: '#a78bfa', hireDate: '2022-06-27', skills: ['TypeScript', 'GraphQL', 'Node.js', 'Testing'], bio: "Works on the Web team's API layer and writes the tests nobody else wants to." },
  { key: 'zara', firstName: 'Zara', lastName: 'Ahmed', pronouns: 'she/her', jobTitle: 'Software Engineer', department: 'engineering', manager: 'hannah', location: 'Denver', avatarColor: '#f0abfc', hireDate: '2024-09-09', skills: ['React', 'TypeScript', 'Accessibility'], bio: 'Joined the Web team in 2024 and has been fixing focus states ever since.' },
  { key: 'jonas', firstName: 'Jonas', lastName: 'Berg', pronouns: 'he/him', jobTitle: 'Frontend Engineer', department: 'engineering', manager: 'hannah', location: 'Remote · Minneapolis', avatarColor: '#34d399', hireDate: '2025-04-14', skills: ['React', 'CSS', 'Prototyping'], bio: 'Frontend engineer who prototypes in the browser before anyone opens a ticket.' },

  // ── Product ──────────────────────────────────────────────────────────────
  { key: 'grace', firstName: 'Grace', lastName: 'Holloway', pronouns: 'she/her', jobTitle: 'VP of Product', department: 'product', manager: 'helen', location: 'Denver', avatarColor: '#60a5fa', hireDate: '2018-02-19', skills: ['Leadership', 'Product strategy', 'Roadmapping', 'Public speaking'], bio: 'Leads Product and keeps the roadmap honest about what we can actually ship.' },
  { key: 'ben', firstName: 'Ben', lastName: 'Carter', pronouns: 'he/him', jobTitle: 'Group Product Manager', department: 'product', manager: 'grace', location: 'Denver', avatarColor: '#34d399', hireDate: '2020-04-06', skills: ['Product strategy', 'Roadmapping', 'Coaching'], bio: 'Runs the core product group and coaches our product managers.' },
  { key: 'olivia', firstName: 'Olivia', lastName: 'Grant', pronouns: 'she/her', jobTitle: 'Product Manager', department: 'product', manager: 'ben', location: 'Denver', avatarColor: '#f87171', hireDate: '2022-01-10', skills: ['Roadmapping', 'User research', 'SQL'], bio: 'Product manager for the directory and profiles who loves a good customer interview.' },
  { key: 'maya', firstName: 'Maya', lastName: 'Robinson', pronouns: 'she/her', jobTitle: 'Product Manager', department: 'product', manager: 'ben', location: 'Denver', avatarColor: '#a78bfa', hireDate: '2023-09-18', skills: ['Roadmapping', 'Data analysis', 'Figma'], bio: 'Product manager for time off and approvals, with a soft spot for edge cases.' },
  { key: 'ethan', firstName: 'Ethan', lastName: 'Brooks', pronouns: 'he/him', jobTitle: 'Associate Product Manager', department: 'product', manager: 'ben', location: 'Remote · Salt Lake City', avatarColor: '#2dd4bf', hireDate: '2025-06-02', skills: ['Data analysis', 'SQL', 'User research'], bio: 'Associate product manager learning the ropes, armed with spreadsheets and questions.' },
  { key: 'sofia', firstName: 'Sofia', lastName: 'Lindqvist', pronouns: 'she/her', jobTitle: 'Senior Product Manager', department: 'product', manager: 'grace', location: 'Remote · Minneapolis', avatarColor: '#fbbf24', hireDate: '2021-05-24', skills: ['Product strategy', 'GraphQL', 'Roadmapping', 'Public speaking'], bio: 'Senior product manager for the platform and API, fluent in GraphQL.' },
  { key: 'noah', firstName: 'Noah', lastName: 'Patel', pronouns: 'he/him', jobTitle: 'Product Analyst', department: 'product', manager: 'grace', location: 'Denver', avatarColor: '#7c83ff', hireDate: '2024-01-08', skills: ['SQL', 'Data analysis', 'Excel', 'Postgres'], bio: 'Turns product usage data into charts people actually read.' },

  // ── Design ───────────────────────────────────────────────────────────────
  { key: 'elena', firstName: 'Elena', lastName: 'Rossi', pronouns: 'she/her', jobTitle: 'Director of Design', department: 'design', manager: 'helen', location: 'Denver', avatarColor: '#f0abfc', hireDate: '2018-07-23', skills: ['Leadership', 'Figma', 'Branding', 'Coaching'], bio: 'Leads Design and believes every screen deserves a second draft.' },
  { key: 'ruby', firstName: 'Ruby', lastName: 'Hughes', pronouns: 'she/her', jobTitle: 'Brand Designer', department: 'design', manager: 'elena', location: 'Denver', avatarColor: '#f87171', hireDate: '2023-04-03', skills: ['Branding', 'Figma', 'Prototyping'], bio: 'Brand designer behind our logo, our colours and most of our stickers.' },
  { key: 'marta', firstName: 'Marta', lastName: 'Silva', pronouns: 'she/her', jobTitle: 'Design Lead', department: 'design', manager: 'elena', location: 'Denver', avatarColor: '#2dd4bf', hireDate: '2020-10-12', skills: ['Figma', 'Prototyping', 'User research', 'Leadership'], bio: 'Leads Product Design and runs the weekly design critique.' },
  // Kai and Inês: "joining the Product Design team this month" in the announcements mockup.
  { key: 'kai', firstName: 'Kai', lastName: 'Nakamura', pronouns: 'they/them', jobTitle: 'Product Designer', department: 'design', manager: 'marta', location: 'Denver', avatarColor: '#60a5fa', hireDate: '2026-12-01', skills: ['Figma', 'Prototyping', 'Accessibility'], bio: 'New to Product Design after years of agency work on accessible apps.' },
  { key: 'ines', firstName: 'Inês', lastName: 'Duarte', pronouns: 'she/her', jobTitle: 'Product Designer', department: 'design', manager: 'marta', location: 'Remote · San Diego', avatarColor: '#fb923c', hireDate: '2026-12-01', skills: ['Figma', 'User research', 'CSS'], bio: 'Joining Product Design this month from a fintech startup in Lisbon.' },
  { key: 'felix', firstName: 'Felix', lastName: 'Wagner', pronouns: 'he/him', jobTitle: 'UX Researcher', department: 'design', manager: 'marta', location: 'Denver', avatarColor: '#34d399', hireDate: '2022-08-15', skills: ['User research', 'Data analysis', 'Figma'], bio: "Talks to customers so the rest of us don't have to guess." },

  // ── People Ops ───────────────────────────────────────────────────────────
  { key: 'priya', firstName: 'Priya', lastName: 'Shah', pronouns: 'she/her', jobTitle: 'Head of People', department: 'people-ops', manager: 'helen', location: 'Denver', avatarColor: '#4ade80', hireDate: '2017-11-13', role: 'ADMIN', authUsername: 'demo-admin', bio: 'Runs People Ops. Ask me about benefits, policies and the handbook.', skills: ['Recruiting', 'People analytics', 'Employment law'] },
  { key: 'theo', firstName: 'Théodore', lastName: 'Laurent', preferredName: 'Theo', pronouns: 'he/him', jobTitle: 'People Partner', department: 'people-ops', manager: 'priya', location: 'Denver', avatarColor: '#a78bfa', hireDate: '2021-07-19', skills: ['Employment law', 'Coaching', 'People analytics'], bio: 'People partner for Engineering and Product, and the first stop for questions about growth.' },
  { key: 'rosa', firstName: 'Rosa', lastName: 'Delgado', pronouns: 'she/her', jobTitle: 'People Operations Specialist', department: 'people-ops', manager: 'priya', location: 'Denver', avatarColor: '#f0abfc', hireDate: '2022-11-07', skills: ['People analytics', 'Excel', 'Employment law'], bio: 'Keeps payroll, benefits and the HR system running smoothly.' },
  { key: 'amara', firstName: 'Amara', lastName: 'Nwosu', pronouns: 'she/her', jobTitle: 'Recruiting Lead', department: 'people-ops', manager: 'priya', location: 'Denver', avatarColor: '#fbbf24', hireDate: '2020-03-02', skills: ['Recruiting', 'Leadership', 'Negotiation', 'Public speaking'], bio: 'Leads recruiting and has interviewed about half the company.' },
  { key: 'jake', firstName: 'Jake', lastName: 'Morrison', pronouns: 'he/him', jobTitle: 'Technical Recruiter', department: 'people-ops', manager: 'amara', location: 'Remote · Phoenix', avatarColor: '#60a5fa', hireDate: '2023-01-17', skills: ['Recruiting', 'Negotiation', 'TypeScript'], bio: 'Technical recruiter who learned enough TypeScript to ask good questions.' },
  { key: 'lily', firstName: 'Lily', lastName: 'Chen', pronouns: 'she/her', jobTitle: 'Recruiting Coordinator', department: 'people-ops', manager: 'amara', location: 'Denver', avatarColor: '#2dd4bf', hireDate: '2025-02-24', skills: ['Recruiting', 'Excel'], bio: 'Coordinates interviews and makes sure every candidate hears back.' },

  // ── Finance ──────────────────────────────────────────────────────────────
  { key: 'dana', firstName: 'Dana', lastName: 'Okafor', pronouns: 'she/her', jobTitle: 'Chief Financial Officer', department: 'finance', manager: 'helen', location: 'Denver', avatarColor: '#fbbf24', hireDate: '2019-01-07', skills: ['Leadership', 'Financial modeling', 'Budgeting', 'Excel'], bio: "Runs Finance and has never met a forecast she couldn't improve." },
  { key: 'chloe', firstName: 'Chloe', lastName: 'Bennett', pronouns: 'she/her', jobTitle: 'Financial Analyst', department: 'finance', manager: 'dana', location: 'Denver', avatarColor: '#f87171', hireDate: '2022-03-28', skills: ['Excel', 'Financial modeling', 'Data analysis'], bio: 'Financial analyst who builds the models behind our budgets.' },
  { key: 'arjun', firstName: 'Arjun', lastName: 'Mehta', pronouns: 'he/him', jobTitle: 'FP&A Analyst', department: 'finance', manager: 'dana', location: 'Remote · Dallas', avatarColor: '#a78bfa', hireDate: '2025-08-11', skills: ['Excel', 'Financial modeling', 'Budgeting', 'SQL'], bio: 'Plans and forecasts, and sometimes queries the warehouse directly.' },
  { key: 'victor', firstName: 'Victor', lastName: 'Hale', pronouns: 'he/him', jobTitle: 'Controller', department: 'finance', manager: 'dana', location: 'Denver', avatarColor: '#7c83ff', hireDate: '2019-09-09', skills: ['Accounting', 'Budgeting', 'Leadership', 'Excel'], bio: 'Controller who closes the books on time, every month.' },
  { key: 'nora', firstName: 'Nora', lastName: 'Feldman', pronouns: 'she/her', jobTitle: 'Senior Accountant', department: 'finance', manager: 'victor', location: 'Denver', avatarColor: '#34d399', hireDate: '2021-02-01', skills: ['Accounting', 'Excel'], bio: 'Senior accountant who knows where every dollar went.' },
  { key: 'isaac', firstName: 'Isaac', lastName: 'Morgan', pronouns: 'he/him', jobTitle: 'Accounts Payable Specialist', department: 'finance', manager: 'victor', location: 'Remote · Kansas City', avatarColor: '#fb923c', hireDate: '2024-07-15', skills: ['Accounting', 'Excel'], bio: 'Pays our vendors on time and keeps the receipts in order.' },

  // ── Sales ────────────────────────────────────────────────────────────────
  { key: 'carlos', firstName: 'Carlos', lastName: 'Mendes', pronouns: 'he/him', jobTitle: 'VP of Sales', department: 'sales', manager: 'helen', location: 'Remote · New York', avatarColor: '#f87171', hireDate: '2019-05-20', skills: ['Leadership', 'Negotiation', 'Salesforce', 'Public speaking'], bio: 'Leads Sales from New York and is usually on a plane to a customer.' },
  { key: 'megan', firstName: 'Megan', lastName: 'Price', pronouns: 'she/her', jobTitle: 'Sales Manager', department: 'sales', manager: 'carlos', location: 'Remote · New York', avatarColor: '#2dd4bf', hireDate: '2020-06-15', skills: ['Leadership', 'Coaching', 'Salesforce', 'Negotiation'], bio: 'Manages the account executives and runs a famously short pipeline review.' },
  { key: 'andre', firstName: 'Andre', lastName: 'Thompson', pronouns: 'he/him', jobTitle: 'Account Executive', department: 'sales', manager: 'megan', location: 'Remote · Chicago', avatarColor: '#fbbf24', hireDate: '2022-09-12', skills: ['Salesforce', 'Negotiation', 'Public speaking'], bio: 'Account executive for our customers across the Midwest.' },
  { key: 'yuki', firstName: 'Yuki', lastName: 'Tanaka', pronouns: 'she/her', jobTitle: 'Account Executive', department: 'sales', manager: 'megan', location: 'Denver', avatarColor: '#60a5fa', hireDate: '2023-06-05', skills: ['Salesforce', 'Negotiation', 'Excel'], bio: 'Account executive who closes deals with very tidy spreadsheets.' },
  { key: 'ella', firstName: 'Ella', lastName: 'Novak', pronouns: 'she/her', jobTitle: 'Account Executive', department: 'sales', manager: 'megan', location: 'Denver', avatarColor: '#f0abfc', hireDate: '2024-11-04', skills: ['Salesforce', 'Negotiation'], bio: 'Newest account executive on the team, and the fastest to reply.' },
  { key: 'liam', firstName: 'Liam', lastName: "O'Connor", pronouns: 'he/him', jobTitle: 'Sales Development Representative', department: 'sales', manager: 'megan', location: 'Remote · Boston', avatarColor: '#34d399', hireDate: '2025-10-06', skills: ['Salesforce', 'Public speaking'], bio: 'Books the first meetings and enjoys a cold call more than anyone should.' },
  { key: 'fatima', firstName: 'Fatima', lastName: 'Rahman', pronouns: 'she/her', jobTitle: 'Customer Success Lead', department: 'sales', manager: 'carlos', location: 'Denver', avatarColor: '#a78bfa', hireDate: '2021-09-27', skills: ['Leadership', 'Coaching', 'Salesforce', 'Excel'], bio: 'Leads Customer Success and makes sure every customer has a named contact.' },
  { key: 'diego', firstName: 'Diego', lastName: 'Santos', pronouns: 'he/him', jobTitle: 'Customer Success Manager', department: 'sales', manager: 'fatima', location: 'Remote · Miami', avatarColor: '#f87171', hireDate: '2023-11-13', skills: ['Salesforce', 'Public speaking', 'Excel'], bio: 'Helps customers roll out Trellis to their teams.' },

  // ── Former employees (deactivated) ───────────────────────────────────────
  // Rachel managed the West sales team, which moved to Megan; her old announcement still shows her name.
  { key: 'rachel', firstName: 'Rachel', lastName: 'Moore', pronouns: 'she/her', jobTitle: 'Sales Manager, West', department: 'sales', manager: 'carlos', location: 'Denver', avatarColor: '#7c83ff', hireDate: '2019-03-11', role: 'MANAGER', deactivatedDaysAgo: 150, skills: ['Leadership', 'Salesforce', 'Negotiation'], bio: 'Led the West sales team and ran its weekly deal review.' },
  { key: 'ian', firstName: 'Ian', lastName: 'Walsh', pronouns: 'he/him', jobTitle: 'Software Engineer', department: 'engineering', manager: 'hannah', location: 'Denver', avatarColor: '#fb923c', hireDate: '2022-04-04', deactivatedDaysAgo: 90, skills: ['React', 'CSS', 'Testing'], bio: 'Web team engineer who built our first shared component library.' },
];

/** Everyone still working here: the seed list without the former employees. */
export const activeSeedEmployees: readonly SeedEmployee[] = seedEmployees.filter(
  (employee) => employee.deactivatedDaysAgo === undefined,
);
