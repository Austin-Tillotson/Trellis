import { useQuery } from '@apollo/client/react';
import { CalendarPlus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { LeaveTypeLabel } from '../../components/time-off/LeaveTypeLabel';
import { RequestStatusPill } from '../../components/time-off/RequestStatusPill';
import { Button } from '../../components/ui/Button';
import { ButtonLink } from '../../components/ui/ButtonLink';
import { Card } from '../../components/ui/Card';
import { DataTableScroll } from '../../components/ui/DataTableScroll';
import table from '../../components/ui/DataTable.module.css';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { SegmentedControl } from '../../components/ui/SegmentedControl';
import { Skeleton } from '../../components/ui/Skeleton';
import type { LeaveRequestsWhen, MyLeaveRequestFieldsFragment } from '../../gql/graphql';
import { classNames } from '../../lib/classNames';
import { companyToday, formatDateRange } from '../../lib/dates';
import { CancelRequestDialog } from './CancelRequestDialog';
import styles from './MyRequestsCard.module.css';
import { MyLeaveRequestsQuery } from './queries';
import {
  describeRequest,
  detailQuotes,
  EMPTY_TEXT,
  EMPTY_TITLE,
  halfDayText,
  parseWhen,
  requestDetail,
  requestTimeOffHref,
  WHEN_OPTIONS,
} from './timeOffFormat';

const SKELETON_ROWS = 3;

/**
 * The signed-in person's requests in a table: dates (with the submitted or decision line), type,
 * days, status, and Cancel on pending ones. Upcoming / Past / All is kept in the URL (`?when=`),
 * so it survives a reload. Below 640px each row is drawn as a stacked item.
 */
export function MyRequestsCard() {
  const [searchParams, setSearchParams] = useSearchParams();
  const when = parseWhen(searchParams.get('when'));
  const today = companyToday();
  const { data, error, loading, refetch } = useQuery(MyLeaveRequestsQuery, {
    variables: { when },
    notifyOnNetworkStatusChange: true,
  });
  const requests = data?.myLeaveRequests;

  const [cancelling, setCancelling] = useState<MyLeaveRequestFieldsFragment | null>(null);
  const [announcement, setAnnouncement] = useState('');
  // After a cancel the row's Cancel button is gone, so focus goes to the row itself. Set in the
  // handler and used after the commit that closes the dialog: this effect runs after the
  // dialog's, which would otherwise put focus back on the vanished button.
  const focusRowRef = useRef<string | null>(null);
  const rowHeads = useRef(new Map<string, HTMLElement>());
  useEffect(() => {
    if (!focusRowRef.current) return;
    rowHeads.current.get(focusRowRef.current)?.focus();
    focusRowRef.current = null;
  });

  const setWhen = (next: LeaveRequestsWhen) =>
    setSearchParams(
      (current) => {
        const params = new URLSearchParams(current);
        if (next === 'UPCOMING') params.delete('when');
        else params.set('when', next.toLowerCase());
        return params;
      },
      { replace: true, preventScrollReset: true },
    );

  let body;
  if (error && !requests) {
    body = (
      <ErrorState
        title="Couldn't load your requests"
        onRetry={() => void refetch().catch(() => undefined)}
        retrying={loading}
      />
    );
  } else if (requests && requests.length === 0) {
    body = (
      <EmptyState
        icon={CalendarPlus}
        title={EMPTY_TITLE[when]}
        action={
          when === 'UPCOMING' && (
            <ButtonLink to={requestTimeOffHref(searchParams)} variant="primary">
              Request time off
            </ButtonLink>
          )
        }
      >
        {EMPTY_TEXT[when]}
      </EmptyState>
    );
  } else {
    body = (
      <DataTableScroll label="My requests">
        <table className={classNames(table['data-table'], styles['my-requests__table'])}>
          <caption className="visually-hidden">My requests</caption>
          <thead>
            <tr>
              <th scope="col" className={table['data-table__head']}>
                Dates
              </th>
              <th
                scope="col"
                className={classNames(table['data-table__head'], styles['my-requests__col-type'])}
              >
                Type
              </th>
              <th
                scope="col"
                className={classNames(table['data-table__head'], styles['my-requests__col-days'])}
              >
                Days
              </th>
              <th
                scope="col"
                className={classNames(table['data-table__head'], styles['my-requests__col-status'])}
              >
                Status
              </th>
              <th
                scope="col"
                className={classNames(table['data-table__head'], styles['my-requests__col-action'])}
              >
                <span className="visually-hidden">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody aria-busy={!requests}>
            {requests
              ? requests.map((request) => {
                  const range = formatDateRange(request.startDate, request.endDate, today);
                  const halfDay = halfDayText(request);
                  const detail = requestDetail(request, today);
                  return (
                    <tr
                      key={request.id}
                      className={classNames(table['data-table__row'], styles['my-requests__row'])}
                    >
                      <th
                        scope="row"
                        tabIndex={-1}
                        ref={(element) => {
                          if (element) rowHeads.current.set(request.id, element);
                          else rowHeads.current.delete(request.id);
                        }}
                        className={classNames(
                          table['data-table__cell'],
                          styles['my-requests__dates'],
                        )}
                      >
                        <span className={styles['my-requests__range']}>
                          {range}
                          {halfDay && (
                            <span className={styles['my-requests__half']} title={halfDay}>
                              <span aria-hidden="true">½</span>
                              <span className="visually-hidden">(half day)</span>
                            </span>
                          )}
                        </span>
                        {/* Cut to one line on screen; the full text stays in the page and the tooltip. */}
                        <span
                          className={styles['my-requests__detail']}
                          title={detailQuotes(request) ? detail : undefined}
                        >
                          {detail}
                        </span>
                      </th>
                      <td
                        className={classNames(
                          table['data-table__cell'],
                          styles['my-requests__type'],
                        )}
                      >
                        <LeaveTypeLabel type={request.type} variant="pill" />
                      </td>
                      <td
                        className={classNames(
                          table['data-table__cell'],
                          styles['my-requests__days'],
                        )}
                      >
                        {request.days}
                        <span className={styles['my-requests__days-unit']}>
                          {request.days === 1 ? ' day' : ' days'}
                        </span>
                      </td>
                      <td
                        className={classNames(
                          table['data-table__cell'],
                          styles['my-requests__status'],
                        )}
                      >
                        <RequestStatusPill
                          status={request.status}
                          approverName={request.approver?.preferredFirstName}
                        />
                      </td>
                      <td
                        className={classNames(
                          table['data-table__cell'],
                          styles['my-requests__action'],
                        )}
                      >
                        {request.canCancel && (
                          <Button
                            size="sm"
                            variant="danger"
                            // The visible "Cancel" first, then which request (WCAG label in name).
                            aria-label={`Cancel ${describeRequest(request, today)}`}
                            onClick={() => setCancelling(request)}
                          >
                            Cancel
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })
              : Array.from({ length: SKELETON_ROWS }, (_, index) => (
                  <tr key={index} className={table['data-table__row']} aria-hidden="true">
                    <td className={table['data-table__cell']}>
                      <Skeleton width={110} height={14} />
                      <Skeleton
                        width={160}
                        height={12}
                        className={styles['my-requests__skeleton']}
                      />
                    </td>
                    <td className={table['data-table__cell']}>
                      <Skeleton width={64} height={18} />
                    </td>
                    <td className={table['data-table__cell']}>
                      <Skeleton width={20} height={14} />
                    </td>
                    <td className={table['data-table__cell']}>
                      <Skeleton width={90} height={18} />
                    </td>
                    <td className={table['data-table__cell']} />
                  </tr>
                ))}
          </tbody>
        </table>
      </DataTableScroll>
    );
  }

  return (
    <Card
      title="My requests"
      flush
      actions={
        <SegmentedControl
          label="Which requests"
          options={WHEN_OPTIONS}
          value={when}
          onChange={setWhen}
        />
      }
    >
      {body}
      <p role="status" className="visually-hidden">
        {announcement}
      </p>
      <CancelRequestDialog
        request={cancelling}
        onClose={() => setCancelling(null)}
        onCancelled={(request) => {
          focusRowRef.current = request.id;
          setAnnouncement(`Cancelled ${describeRequest(request, today)}.`);
          setCancelling(null);
        }}
      />
    </Card>
  );
}
