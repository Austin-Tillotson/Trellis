import { skipToken, useMutation, useQuery } from '@apollo/client/react';
import { CircleExclamationPoint } from 'lucide-react';
import { useEffect, useId, useReducer, useRef, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { DemoNotice } from '../../components/ui/DemoNotice';
import { Dialog } from '../../components/ui/Dialog';
import { Icon } from '../../components/ui/Icon';
import { MarkdownEditor } from '../../components/ui/MarkdownEditor';
import { Switch } from '../../components/ui/Switch';
import { TextField } from '../../components/ui/TextField';
import type { PostFieldsFragment } from '../../gql/graphql';
import { ViewerQuery } from '../viewer/queries';
import {
  composeFormReducer,
  DRAFT_CANT_BE_PINNED,
  EMPTY_VALUES,
  firstErrorField,
  initComposeForm,
  isDirty,
  MAX_BODY_LENGTH,
  MAX_TITLE_LENGTH,
  saveErrorsFrom,
  toInput,
  validate,
  type ComposeValues,
  type FieldErrors,
  type FieldName,
} from './composeForm';
import styles from './ComposeDialog.module.css';
import {
  AnnouncementFeedQuery,
  AnnouncementQuery,
  CreateAnnouncementMutation,
  PinnedAnnouncementIdsQuery,
  PublishAnnouncementMutation,
  UpdateAnnouncementMutation,
} from './queries';

/** At most this many posts are pinned at once (the API's limit). */
const PIN_LIMIT = 3;

/** What a save did, for the page's announcement and where it goes next. */
export type ComposeOutcome = 'published' | 'draftSaved' | 'changesSaved';

type ComposeDialogProps = {
  open: boolean;
  /** The post or draft being edited; leave out to write a new one. */
  post?: PostFieldsFragment;
  /** Closes the dialog, when the writer gives up (after asking, if anything changed). */
  onClose: () => void;
  /** After a save: the post saved and what happened. The page closes the dialog and moves on. */
  onSaved: (post: PostFieldsFragment, outcome: ComposeOutcome) => void;
  /** Start with focus on Publish instead of the first field: a draft's Publish action. */
  focusPublish?: boolean;
};

/** Every list or count a save can change: the feed, the pin limit, the open post, the badge. */
const REFETCH = [AnnouncementFeedQuery, PinnedAnnouncementIdsQuery, AnnouncementQuery, ViewerQuery];

/**
 * Writing a post, or editing one: the title, the body in the Markdown editor, and (for a new post
 * or a draft) Pin to top. The footer depends on what's being edited:
 * - a new post or a draft: Save draft, Cancel, Publish;
 * - a published post: Cancel, Save changes ("Readers will see it as edited.").
 *
 * The buttons stay enabled. A press with problems showing sends nothing and moves focus to the
 * first problem; the API's `fieldErrors` land under their fields, and a refusal like the pin
 * limit shows as a banner. Publishing a draft sends its title and body in the same call, so a
 * failure leaves the draft as it was. Closing with unsaved changes asks first.
 */
export function ComposeDialog({
  open,
  post,
  onClose,
  onSaved,
  focusPublish = false,
}: ComposeDialogProps) {
  const formId = useId();
  const editingPublished = post !== undefined && !post.isDraft;
  const [state, dispatch] = useReducer(composeFormReducer, valuesFor(post), initComposeForm);
  // Start again from the post each time the dialog opens (or opens on another post).
  const opened = open ? (post?.id ?? 'new') : null;
  const [lastOpened, setLastOpened] = useState(opened);
  if (opened !== lastOpened) {
    setLastOpened(opened);
    if (opened) dispatch({ type: 'reset', values: valuesFor(post) });
  }
  const [confirming, setConfirming] = useState(false);

  const showPin = !editingPublished;
  const { data: pinnedData } = useQuery(
    PinnedAnnouncementIdsQuery,
    open && showPin ? {} : skipToken,
  );
  const pinsFull = (pinnedData?.pinnedAnnouncements.length ?? 0) >= PIN_LIMIT;

  const [create, createState] = useMutation(CreateAnnouncementMutation, {
    refetchQueries: REFETCH,
  });
  const [update, updateState] = useMutation(UpdateAnnouncementMutation, {
    refetchQueries: REFETCH,
  });
  const [publish, publishState] = useMutation(PublishAnnouncementMutation, {
    refetchQueries: REFETCH,
  });
  const [pending, setPending] = useState<ComposeOutcome | null>(null);
  const busy = createState.loading || updateState.loading || publishState.loading;
  const busyRef = useRef(false);

  const fieldId = (field: FieldName) => `${formId}-${field}`;

  // A draft's Publish action: once the dialog has opened (Dialog's own effect, which runs first,
  // shows it), focus Publish, so the author can check the post and press Enter.
  useEffect(() => {
    if (opened && focusPublish) document.getElementById(`${formId}-publish`)?.focus();
  }, [opened, focusPublish, formId]);

  const leave = () => {
    if (busy) return;
    if (isDirty(state)) setConfirming(true);
    else onClose();
  };

  /** Shows the problems and moves focus to the first, so it's read out and can be fixed. */
  const fail = (errors: FieldErrors, formError: string | null = null) => {
    dispatch({ type: 'fail', errors, formError });
    const field = firstErrorField(errors);
    if (field) document.getElementById(fieldId(field))?.focus();
  };

  /** Runs one of the saves, unless one is already running or the form has problems. */
  const save = async (outcome: ComposeOutcome) => {
    if (busyRef.current) return;
    const errors = { ...validate(state.values), ...extraProblems(state.values, outcome) };
    if (firstErrorField(errors)) {
      fail(errors);
      return;
    }
    busyRef.current = true;
    setPending(outcome);
    const input = toInput(state.values);
    const pinned = showPin && state.values.pinned;
    try {
      const saved = await runSave(outcome, input, pinned);
      onSaved(saved, outcome);
    } catch (error) {
      const failure = saveErrorsFrom(error);
      fail(failure.errors, failure.formError);
    } finally {
      busyRef.current = false;
      setPending(null);
    }
  };

  const runSave = async (
    outcome: ComposeOutcome,
    input: ReturnType<typeof toInput>,
    pinned: boolean,
  ): Promise<PostFieldsFragment> => {
    if (!post) {
      const { data } = await create({
        variables: { input, publish: outcome === 'published', pinned },
      });
      return data!.createAnnouncement;
    }
    if (post.isDraft && outcome === 'published') {
      const { data } = await publish({ variables: { id: post.id, input, pinned } });
      return data!.publishAnnouncement;
    }
    const { data } = await update({ variables: { id: post.id, input } });
    return data!.updateAnnouncement;
  };

  const footer = editingPublished ? (
    <>
      <Button onClick={leave}>Cancel</Button>
      <Button
        variant="primary"
        loading={pending === 'changesSaved'}
        onClick={() => void save('changesSaved')}
      >
        Save changes
      </Button>
    </>
  ) : (
    <>
      <Button
        variant="ghost"
        className={styles['compose-dialog__save-draft']}
        loading={pending === 'draftSaved'}
        onClick={() => void save('draftSaved')}
      >
        Save draft
      </Button>
      <Button onClick={leave}>Cancel</Button>
      <Button
        id={`${formId}-publish`}
        variant="primary"
        loading={pending === 'published'}
        onClick={() => void save('published')}
      >
        Publish
      </Button>
    </>
  );

  return (
    <>
      <Dialog
        open={open}
        onClose={leave}
        title={post ? (editingPublished ? 'Edit announcement' : 'Edit draft') : 'New announcement'}
        size="wide"
        footer={footer}
        describedBy={`${formId}-notice`}
      >
        <div className={styles['compose-dialog']}>
          <DemoNotice id={`${formId}-notice`}>
            Posts are visible to every visitor and reset every night.
          </DemoNotice>
          {editingPublished && (
            <p className={styles['compose-dialog__note']}>Readers will see it as edited.</p>
          )}
          {state.formError && (
            <p role="alert" className={styles['compose-dialog__banner']}>
              <Icon icon={CircleExclamationPoint} size={16} />
              {state.formError}
            </p>
          )}
          <TextField
            id={fieldId('title')}
            label="Title"
            value={state.values.title}
            maxLength={MAX_TITLE_LENGTH}
            error={state.errors.title}
            className={styles['compose-dialog__title']}
            onChange={(event) => dispatch({ type: 'setTitle', value: event.target.value })}
          />
          <MarkdownEditor
            id={fieldId('body')}
            label="Body"
            value={state.values.body}
            maxLength={MAX_BODY_LENGTH}
            error={state.errors.body}
            hint={MARKDOWN_HINT}
            onChange={(value) => dispatch({ type: 'setBody', value })}
          />
          {showPin && (
            <Switch
              id={fieldId('pinned')}
              label="Pin to top"
              description={
                pinsFull && !state.values.pinned
                  ? 'Three posts are already pinned'
                  : 'Stays first until unpinned'
              }
              checked={state.values.pinned}
              error={state.errors.pinned}
              disabled={pinsFull && !state.values.pinned}
              onChange={(value) => dispatch({ type: 'setPinned', value })}
            />
          )}
        </div>
      </Dialog>
      <ConfirmDialog
        open={confirming}
        title={post ? 'Discard your changes?' : 'Discard this post?'}
        confirmLabel="Discard"
        tone="danger"
        onConfirm={() => {
          setConfirming(false);
          onClose();
        }}
        onCancel={() => setConfirming(false)}
      >
        {post ? "Your changes won't be saved." : "What you've written won't be saved."}
      </ConfirmDialog>
    </>
  );
}

const MARKDOWN_HINT = (
  <>
    Markdown supported: <strong>**bold**</strong>, <em>_italic_</em>, # headings, lists,
    [links](https://…) and tables.
  </>
);

/** The form's starting values: the post's title and body, or empty for a new post. */
function valuesFor(post: PostFieldsFragment | undefined): ComposeValues {
  return post ? { title: post.title, body: post.body, pinned: post.isPinned } : EMPTY_VALUES;
}

/**
 * Problems that depend on which button was pressed: drafts can't be pinned, so Save draft with
 * Pin on sends nothing and says so on the switch (the API's own message). Turn Pin off to save
 * the draft, or publish.
 */
function extraProblems(values: ComposeValues, outcome: ComposeOutcome): FieldErrors {
  return outcome === 'draftSaved' && values.pinned ? { pinned: DRAFT_CANT_BE_PINNED } : {};
}
