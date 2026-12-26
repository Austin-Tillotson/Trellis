import { CombinedGraphQLErrors } from '@apollo/client';
import { useMutation } from '@apollo/client/react';
import { useId, useRef, useState, type FormEvent } from 'react';
import { Button } from '../../components/ui/Button';
import { Dialog } from '../../components/ui/Dialog';
import { TextField } from '../../components/ui/TextField';
import type { ApprovalFieldsFragment } from '../../gql/graphql';
import { companyToday, formatDateRange } from '../../lib/dates';
import { decisionErrorFrom, DENY_FAILED, whoseLeave } from './approvalFormat';
import styles from './DenyRequestDialog.module.css';
import { AFTER_DECISION, DenyTimeOffRequestMutation } from './queries';

const MAX_REASON_LENGTH = 500;
const REASON_REQUIRED = 'Give a reason for denying.';

/** The API's problem with the reason, from a BAD_USER_INPUT error's fieldErrors. */
function reasonErrorFrom(error: unknown): string | null {
  if (!CombinedGraphQLErrors.is(error)) return null;
  for (const graphQLError of error.errors) {
    const { code, fieldErrors } = graphQLError.extensions ?? {};
    if (code !== 'BAD_USER_INPUT') continue;
    const reason = (fieldErrors as Record<string, unknown> | undefined)?.reason;
    return typeof reason === 'string' ? reason : graphQLError.message;
  }
  return null;
}

type DenyRequestDialogProps = {
  /** The request to deny; the dialog is open while it's set. */
  request: ApprovalFieldsFragment | null;
  onClose: () => void;
  /** Called after the request was denied and the queue refetched, before closing. */
  onDenied: (request: ApprovalFieldsFragment) => void;
  /**
   * Called when the request can't be denied any more (decided meanwhile, or gone), with the
   * API's message, which the dialog also shows. The caller refetches the queue.
   */
  onConflict: (request: ApprovalFieldsFragment, message: string) => void;
};

/**
 * "Deny request?": the request, then a required reason the requester will see (up to 500
 * characters). Denying refetches the queue, Recently decided and the pending count. A missing
 * reason, or the API's problem with it, shows under the field. If the request was decided
 * meanwhile, the API's message shows instead, and `onConflict` lets the caller refetch.
 */
export function DenyRequestDialog({
  request,
  onClose,
  onDenied,
  onConflict,
}: DenyRequestDialogProps) {
  const [deny, { loading }] = useMutation(DenyTimeOffRequestMutation);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const formId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const focusReason = () => formRef.current?.querySelector('textarea')?.focus();
  // The last request shown, so the text doesn't vanish while the dialog closes; each new request
  // starts with an empty reason.
  const [shown, setShown] = useState(request);
  if (request && request !== shown) {
    setShown(request);
    setReason('');
    setReasonError(null);
    setProblem(null);
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!request || loading) return;
    const trimmed = reason.trim();
    if (!trimmed) {
      setReasonError(REASON_REQUIRED);
      focusReason();
      return;
    }
    try {
      await deny({
        variables: { id: request.id, reason: trimmed },
        refetchQueries: AFTER_DECISION,
        awaitRefetchQueries: true,
      });
      onDenied(request);
    } catch (error) {
      const fieldError = reasonErrorFrom(error);
      if (fieldError) {
        setReasonError(fieldError);
        focusReason();
        return;
      }
      const { message, conflict } = decisionErrorFrom(error, DENY_FAILED);
      setProblem(message);
      if (conflict) onConflict(request, message);
    }
  };

  return (
    <Dialog
      open={request !== null}
      onClose={onClose}
      title="Deny request?"
      footer={
        problem ? (
          <Button onClick={onClose}>Close</Button>
        ) : (
          <>
            <Button onClick={onClose} disabled={loading} data-dialog-cancel>
              Cancel
            </Button>
            <Button type="submit" form={formId} variant="danger" loading={loading}>
              Deny request
            </Button>
          </>
        )
      }
    >
      {shown && (
        <form ref={formRef} id={formId} noValidate onSubmit={(event) => void submit(event)}>
          <p className={styles['deny-request__what']}>
            {whoseLeave(shown)}, {formatDateRange(shown.startDate, shown.endDate, companyToday())}.{' '}
            {shown.employee.preferredFirstName} will see your reason.
          </p>
          <TextField
            label="Reason"
            multiline
            rows={3}
            required
            maxLength={MAX_REASON_LENGTH}
            value={reason}
            error={reasonError ?? undefined}
            onChange={(event) => {
              setReason(event.target.value);
              setReasonError(null);
            }}
          />
          {problem && (
            <p role="alert" className={styles['deny-request__problem']}>
              {problem}
            </p>
          )}
        </form>
      )}
    </Dialog>
  );
}
