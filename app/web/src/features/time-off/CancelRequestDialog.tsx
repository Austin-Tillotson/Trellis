import { CombinedGraphQLErrors } from '@apollo/client';
import { useApolloClient, useMutation } from '@apollo/client/react';
import { useState } from 'react';
import { Button } from '../../components/ui/Button';
import { Dialog } from '../../components/ui/Dialog';
import type { MyLeaveRequestFieldsFragment } from '../../gql/graphql';
import styles from './CancelRequestDialog.module.css';
import {
  CancelTimeOffRequestMutation,
  MyLeaveBalancesQuery,
  MyLeaveRequestsQuery,
} from './queries';
import { describeRequest } from './timeOffFormat';

const CANCEL_FAILED = "Couldn't cancel the request. Check your connection and try again.";

/** The API's own message for a request that can't be cancelled any more, else a general one. */
function cancelErrorFrom(error: unknown): string {
  if (CombinedGraphQLErrors.is(error)) {
    const known = error.errors.find((graphQLError) =>
      ['CONFLICT', 'NOT_FOUND'].includes(String(graphQLError.extensions?.code)),
    );
    if (known) return known.message;
  }
  return CANCEL_FAILED;
}

type CancelRequestDialogProps = {
  /** The request to cancel; the dialog is open while it's set. */
  request: MyLeaveRequestFieldsFragment | null;
  onClose: () => void;
  /** Called after the request was cancelled, before closing. */
  onCancelled: (request: MyLeaveRequestFieldsFragment) => void;
};

/**
 * Asks before cancelling a pending request: "Cancel your vacation request for Dec 22 – Jan 2?".
 * Cancelling refetches the requests and the balances, whose pending days go down. If the request
 * was decided meanwhile, the API's message shows here, and the requests and the balances are
 * refetched to match.
 */
export function CancelRequestDialog({ request, onClose, onCancelled }: CancelRequestDialogProps) {
  const client = useApolloClient();
  const [cancel, { loading }] = useMutation(CancelTimeOffRequestMutation);
  const [problem, setProblem] = useState<string | null>(null);
  // The last request shown, so the text doesn't vanish while the dialog closes.
  const [shown, setShown] = useState(request);
  if (request && request !== shown) {
    setShown(request);
    setProblem(null);
  }

  const confirm = async () => {
    if (!request) return;
    try {
      await cancel({
        variables: { id: request.id },
        refetchQueries: [MyLeaveRequestsQuery, MyLeaveBalancesQuery],
        awaitRefetchQueries: true,
      });
      onCancelled(request);
    } catch (error) {
      setProblem(cancelErrorFrom(error));
      // It may have been decided or cancelled elsewhere, which moves its days from pending to
      // used (or back): show the requests and the balances as they are now.
      void client
        .refetchQueries({ include: [MyLeaveRequestsQuery, MyLeaveBalancesQuery] })
        .catch(() => undefined);
    }
  };

  return (
    <Dialog
      open={request !== null}
      onClose={onClose}
      title="Cancel request?"
      footer={
        problem ? (
          <Button onClick={onClose}>Close</Button>
        ) : (
          <>
            <Button onClick={onClose} disabled={loading} data-dialog-cancel>
              Keep request
            </Button>
            <Button variant="danger" loading={loading} onClick={() => void confirm()}>
              Cancel request
            </Button>
          </>
        )
      }
    >
      {shown && (
        <p className={styles['cancel-request__question']}>Cancel {describeRequest(shown)}?</p>
      )}
      {problem && (
        <p role="alert" className={styles['cancel-request__problem']}>
          {problem}
        </p>
      )}
    </Dialog>
  );
}
