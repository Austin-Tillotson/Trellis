import { Sprout } from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';

/** What the dashboard shows while it has no widgets for this person (all of Phase 1). */
export function DashboardEmptyState() {
  return (
    <Card>
      <EmptyState icon={Sprout} title="Your dashboard is just getting started">
        Time off, announcements and team updates will appear here as Trellis grows.
      </EmptyState>
    </Card>
  );
}
