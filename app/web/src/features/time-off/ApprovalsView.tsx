import { EmptyState } from '../../components/ui/EmptyState';

/** The Approvals tab. The queue and recent decisions arrive in step 2.3.10. */
export function ApprovalsView() {
  return <EmptyState title="Approvals">Requests waiting on you will show up here.</EmptyState>;
}
