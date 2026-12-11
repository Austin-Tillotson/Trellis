// The demo company's skill catalogue. Includes every skill shown in the mockups (Nina's TypeScript,
// GraphQL, Postgres and AWS CDK, ...), plus enough shared ones that directory searches in a demo
// give interesting results: several people each have GraphQL, React, Leadership, Recruiting,
// Figma and Excel.
//
// Who has which skill is set on each employee in `employees.ts`, by name from this list.

export const seedSkills = [
  // Engineering
  'TypeScript',
  'GraphQL',
  'Postgres',
  'AWS CDK',
  'Node.js',
  'System design',
  'React',
  'CSS',
  'Accessibility',
  'Go',
  'Docker',
  'Playwright',
  'Testing',
  'CI',
  'SRE',
  'Observability',
  'AWS',
  'Terraform',
  'Linux',
  'React Native',
  // Product, design and data
  'Product strategy',
  'Roadmapping',
  'User research',
  'Figma',
  'Prototyping',
  'Branding',
  'SQL',
  'Data analysis',
  // People
  'Leadership',
  'Coaching',
  'Public speaking',
  'Recruiting',
  'People analytics',
  'Employment law',
  // Finance and sales
  'Excel',
  'Financial modeling',
  'Budgeting',
  'Accounting',
  'Negotiation',
  'Salesforce',
] as const;

export type SkillName = (typeof seedSkills)[number];
