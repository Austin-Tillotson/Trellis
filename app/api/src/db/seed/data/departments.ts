// The demo company's departments. Colours match the Graphite mockups where they appear there
// (Engineering, Design, People Ops, Finance, and the neutral grey on the CEO's org chart card).

export type SeedDepartment = {
  slug: string;
  name: string;
  color: string;
};

export const seedDepartments = [
  { slug: 'executive', name: 'Executive', color: '#e5e5ea' },
  { slug: 'engineering', name: 'Engineering', color: '#7c83ff' },
  { slug: 'product', name: 'Product', color: '#60a5fa' },
  { slug: 'design', name: 'Design', color: '#f0abfc' },
  { slug: 'people-ops', name: 'People Ops', color: '#4ade80' },
  { slug: 'finance', name: 'Finance', color: '#fbbf24' },
  { slug: 'sales', name: 'Sales', color: '#fb923c' },
] as const satisfies readonly SeedDepartment[];

export type DepartmentSlug = (typeof seedDepartments)[number]['slug'];
