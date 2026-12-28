import { skipToken, useMutation, useQuery } from '@apollo/client/react';
import { CircleExclamationPoint, TriangleAlert } from 'lucide-react';
import { useId, useReducer, useRef, useState } from 'react';
import { LEAVE_TYPE_INFO, LEAVE_TYPES } from '../../components/time-off/leaveTypes';
import { Button } from '../../components/ui/Button';
import { Checkbox } from '../../components/ui/Checkbox';
import { DateField } from '../../components/ui/DateField';
import { Dialog } from '../../components/ui/Dialog';
import { Icon } from '../../components/ui/Icon';
import { RadioCards } from '../../components/ui/RadioCards';
import { SegmentedControl } from '../../components/ui/SegmentedControl';
import { TextField } from '../../components/ui/TextField';
import { classNames } from '../../lib/classNames';
import { companyToday, formatDateRange, formatDays } from '../../lib/dates';
import { useDebouncedValue } from '../../lib/useDebouncedValue';
import {
  LeaveRequestPreviewQuery,
  MyLeaveBalancesQuery,
  MyLeaveRequestsQuery,
  RequestApproverQuery,
  RequestTimeOffMutation,
} from './queries';
import {
  balanceYear,
  dayPartOf,
  earliestStart,
  firstErrorField,
  hasDates,
  initRequestForm,
  isDirty,
  isSingleDay,
  latestDay,
  MAX_NOTE_LENGTH,
  missingDateProblems,
  problemsByField,
  requestFormReducer,
  submitErrorsFrom,
  toInput,
  type DayPart,
  type FieldErrors,
  type FieldName,
} from './requestForm';
import { approverLine, holidaysText, teammatesOutLines, workingDaysText } from './requestSummary';
import styles from './RequestTimeOffDialog.module.css';

/** How long the inputs must be still before the preview runs. */
export const PREVIEW_DELAY_MS = 300;

const DAY_PARTS: readonly { value: DayPart; label: string }[] = [
  { value: 'FULL', label: 'Full day' },
  { value: 'MORNING', label: 'Morning' },
  { value: 'AFTERNOON', label: 'Afternoon' },
];

type RequestTimeOffDialogProps = {
  open: boolean;
  /** Closes the dialog: after sending, or when the visitor gives up. */
  onClose: () => void;
  /** Called once the request is saved, with who will decide it (null: approved automatically). */
  onSent: (approver: { displayName: string } | null) => void;
};

/**
 * "Request time off": the type, the dates, half days and a note, with a live summary of what it
 * costs from `leaveRequestPreview` (the same rules the API saves with).
 *
 * The form is one reducer (`requestForm.ts`), reset each time the dialog opens. The preview runs
 * once both dates are set and the inputs have been still for 300 ms; while it loads, the last
 * summary's numbers stay, dimmed; its problems and the heads-up wait for a preview of the current
 * input. Problems show under their fields. Submit is always enabled: with
 * problems showing it moves focus to the first instead of sending. A problem the API finds on
 * submit (a race) shows the same way and keeps the dialog open. The type cards show the balances
 * of the year the request counts against (From's year). Closing with anything entered asks first.
 */
export function RequestTimeOffDialog({ open, onClose, onSent }: RequestTimeOffDialogProps) {
  const formId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const [state, dispatch] = useReducer(requestFormReducer, undefined, () => initRequestForm());
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) dispatch({ type: 'reset' });
  }
  const { values } = state;
  const today = companyToday();

  // The balances of the year the request would count against: From's year once it's set.
  const thisYear = Number(today.slice(0, 4));
  const year = balanceYear(values, today);
  // Two queries, each with fixed variables: one switching between {} and { year } would keep the
  // old year when going back to {}.
  const thisYearBalances = useQuery(MyLeaveBalancesQuery, open ? {} : skipToken).data
    ?.myLeaveBalances;
  const otherYearBalances = useQuery(
    MyLeaveBalancesQuery,
    open && year !== thisYear ? { variables: { year } } : skipToken,
  ).data?.myLeaveBalances;
  const balances = year === thisYear ? thisYearBalances : otherYearBalances;
  const manager = useQuery(RequestApproverQuery, open ? {} : skipToken).data?.me.manager;

  // The preview follows the input once it's been still for a moment. Compared as JSON, so a new
  // object with the same values doesn't restart the wait.
  const inputKey = open && hasDates(values) ? JSON.stringify(toInput(values)) : null;
  const previewKey = useDebouncedValue(inputKey, PREVIEW_DELAY_MS, {
    immediate: (key) => key === null,
  });
  const previewResult = useQuery(
    LeaveRequestPreviewQuery,
    previewKey
      ? { variables: { input: JSON.parse(previewKey) as ReturnType<typeof toInput> } }
      : skipToken,
  );
  const preview = (previewResult.data ?? previewResult.previousData)?.leaveRequestPreview;
  // Whether the summary describes exactly what's in the form now.
  const previewCurrent =
    inputKey !== null &&
    previewKey === inputKey &&
    !previewResult.loading &&
    previewResult.data !== undefined;
  // Problems and teammates are only taken from a preview of exactly this input: a stale one's
  // problems would block a Submit the API should check, and its absences don't match the dates.
  const previewProblems = previewCurrent && preview ? problemsByField(preview.problems) : {};
  const errors: FieldErrors = { ...previewProblems, ...state.submitErrors };

  const [send, { loading: sending }] = useMutation(RequestTimeOffMutation);
  const approver = preview ? preview.approver : (manager ?? null);

  const leave = () => {
    if (!isDirty(values) || window.confirm('Discard this request?')) onClose();
  };

  /** Moves focus to a field's control, so its problem is read out and can be fixed. */
  const focusField = (field: FieldName) => {
    const scope = `[data-field~="${field}"]`;
    // A selector list matches in document order, so the chosen option is looked for on its own.
    const control =
      formRef.current?.querySelector<HTMLElement>(`${scope} input:checked`) ??
      formRef.current?.querySelector<HTMLElement>(`${scope} input, ${scope} textarea`);
    control?.focus();
  };

  /**
   * Submit stays enabled, so it can always explain itself. With problems showing (or a date not
   * picked yet), it sends nothing and moves focus to the first one. While the preview is still
   * loading it sends anyway: the API checks the same rules again.
   */
  const submit = async () => {
    if (sending) return;
    const missing = missingDateProblems(values);
    if (firstErrorField(missing)) {
      dispatch({ type: 'fail', errors: missing, formError: null });
      focusField(firstErrorField(missing)!);
      return;
    }
    const blocking = firstErrorField(errors);
    if (blocking) {
      focusField(blocking);
      return;
    }
    try {
      const result = await send({
        variables: { input: toInput(values) },
        refetchQueries: [MyLeaveRequestsQuery, MyLeaveBalancesQuery],
        awaitRefetchQueries: true,
      });
      onSent(result.data?.requestTimeOff.approver ?? null);
      onClose();
    } catch (error) {
      const failure = submitErrorsFrom(error);
      dispatch({ type: 'fail', errors: failure.errors, formError: failure.formError });
      const field = firstErrorField(failure.errors);
      if (field) focusField(field);
    }
  };

  const typeLabel = LEAVE_TYPE_INFO[values.type].name.toLowerCase();
  const earliest = earliestStart(values.type, today);
  const latest = latestDay(today);
  const single = isSingleDay(values);
  const outLines =
    previewCurrent && preview ? teammatesOutLines(preview.teammatesOut, values, today) : [];
  const counted = preview && hasDates(values) && preview.days > 0;

  return (
    <Dialog
      open={open}
      onClose={leave}
      title="Request time off"
      footer={
        <>
          <Button onClick={leave}>Cancel</Button>
          <Button type="submit" form={formId} variant="primary" loading={sending}>
            Submit request
          </Button>
        </>
      }
    >
      <form
        id={formId}
        ref={formRef}
        noValidate
        className={styles['request-time-off']}
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        {state.formError && (
          <p role="alert" className={styles['request-time-off__form-error']}>
            <Icon icon={CircleExclamationPoint} size={14} />
            {state.formError}
          </p>
        )}

        <div data-field="type">
          <RadioCards
            legend="Type"
            options={LEAVE_TYPES.map((type) => {
              const balance = balances?.find((b) => b.type === type);
              return {
                value: type,
                label: LEAVE_TYPE_INFO[type].name,
                description: balance
                  ? `${formatDays(balance.remaining)} left${year === thisYear ? '' : ` in ${year}`}`
                  : undefined,
              };
            })}
            value={values.type}
            onChange={(value) => dispatch({ type: 'setType', value })}
            error={errors.type}
          />
        </div>

        <div className={styles['request-time-off__dates']}>
          <div data-field="startDate">
            <DateField
              label="From"
              value={values.startDate}
              min={earliest}
              max={latest}
              required
              onChange={(value) => dispatch({ type: 'setStartDate', value })}
              error={errors.startDate}
            />
          </div>
          <div data-field="endDate">
            <DateField
              label="To"
              value={values.endDate}
              min={values.startDate || earliest}
              max={latest}
              required
              onChange={(value) => dispatch({ type: 'setEndDate', value })}
              error={errors.endDate}
            />
          </div>
        </div>

        {hasDates(values) &&
          (single ? (
            <div data-field="startsMidday endsMidday" className={styles['request-time-off__half']}>
              <SegmentedControl
                label="Day"
                options={DAY_PARTS}
                value={dayPartOf(values)}
                onChange={(value) => dispatch({ type: 'setDayPart', value })}
              />
            </div>
          ) : (
            <div className={styles['request-time-off__half']}>
              <div data-field="startsMidday">
                <Checkbox
                  label="Start at midday on the first day"
                  checked={values.startsMidday}
                  onChange={(value) => dispatch({ type: 'setStartsMidday', value })}
                />
              </div>
              <div data-field="endsMidday">
                <Checkbox
                  label="End at midday on the last day"
                  checked={values.endsMidday}
                  onChange={(value) => dispatch({ type: 'setEndsMidday', value })}
                />
              </div>
            </div>
          ))}
        {(errors.startsMidday ?? errors.endsMidday) && (
          <p role="alert" className={styles['request-time-off__field-error']}>
            {errors.startsMidday ?? errors.endsMidday}
          </p>
        )}

        <div data-field="note">
          <TextField
            label="Note for your manager (optional)"
            multiline
            rows={3}
            maxLength={MAX_NOTE_LENGTH}
            placeholder={`Anything ${approver?.preferredFirstName ?? 'your manager'} should know?`}
            value={values.note}
            onChange={(event) => dispatch({ type: 'setNote', value: event.target.value })}
            error={errors.note}
          />
        </div>

        <div
          className={classNames(
            styles['request-time-off__summary'],
            inputKey !== null && !previewCurrent && styles['request-time-off__summary--stale'],
          )}
        >
          {counted ? (
            <>
              <div>
                <strong className={styles['request-time-off__total']}>
                  {workingDaysText(preview.days)}
                </strong>
                <span className={styles['request-time-off__detail']}>
                  {formatDateRange(values.startDate, values.endDate, today)} ·{' '}
                  {holidaysText(preview.holidays)}
                </span>
              </div>
              <div className={styles['request-time-off__after']}>
                <strong className={styles['request-time-off__total']}>
                  {formatDays(preview.remainingAfter)}
                </strong>
                <span className={styles['request-time-off__detail']}>{typeLabel} left after</span>
              </div>
            </>
          ) : (
            <span className={styles['request-time-off__detail']}>
              Pick your dates to see how many working days this uses.
            </span>
          )}
        </div>
        {/* What the summary says, announced once per settled preview. Empty while one is on its
            way, so a screen reader never hears the new dates with the old count (3.2.3). */}
        <p role="status" className="visually-hidden">
          {previewCurrent && counted
            ? `${workingDaysText(preview.days)}, ${formatDateRange(values.startDate, values.endDate, today)}, ${holidaysText(preview.holidays)}. ${formatDays(preview.remainingAfter)} ${typeLabel} left after.`
            : ''}
        </p>
        {previewResult.error && (
          <p className={styles['request-time-off__preview-error']}>
            Couldn't work out the cost just now. You can still submit; the request is checked when
            it's sent.
          </p>
        )}

        {outLines.length > 0 && (
          <div className={styles['request-time-off__heads-up']}>
            <Icon icon={TriangleAlert} size={14} />
            <div>
              {outLines.map((line) => (
                <p key={line} className={styles['request-time-off__heads-up-line']}>
                  {line}
                </p>
              ))}
            </div>
          </div>
        )}
        <p className={styles['request-time-off__approver']}>{approverLine(approver)}</p>
      </form>
    </Dialog>
  );
}
