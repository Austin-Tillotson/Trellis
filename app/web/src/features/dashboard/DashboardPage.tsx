// Temporary Stage A home page: lists five employees to prove the web → API → database loop works.
// 1.13 replaces it with the greeting and empty dashboard.
import { useQuery } from '@apollo/client/react';
import { DashboardEmployeesQuery } from './queries';

export function DashboardPage() {
  const { data, loading, error } = useQuery(DashboardEmployeesQuery);

  return (
    <section>
      <h1>Trellis</h1>
      <p>Employees from the database:</p>
      {loading && <p role="status">Loading employees…</p>}
      {error && <p role="alert">Couldn’t load employees: {error.message}</p>}
      {data && (
        <ul>
          {data.employees.map((e) => (
            <li key={e.id}>
              <strong>{e.displayName}</strong>, {e.jobTitle} · {e.department.name}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
