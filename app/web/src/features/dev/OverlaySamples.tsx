// Sandbox samples for Dialog (default and wide), ConfirmDialog and Drawer: buttons that open
// each, to try focus, Escape and the backdrop by hand. "Open confirm dialog" asks before
// closing, as the edit forms do, with a ConfirmDialog over the first dialog; "Delete something"
// shows the danger tone.
import { useState } from 'react';
import { Button } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { Dialog } from '../../components/ui/Dialog';
import { Drawer } from '../../components/ui/Drawer';
import { TextField } from '../../components/ui/TextField';
import styles from './UiSandbox.module.css';

export function OverlaySamples() {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [wideOpen, setWideOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [bottomDrawerOpen, setBottomDrawerOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const closeDialog = () => setDialogOpen(false);
  const deleteSomething = () => {
    setDeleting(true);
    window.setTimeout(() => {
      setDeleting(false);
      setDeleteOpen(false);
    }, 1200);
  };

  return (
    <div className={styles['sandbox__row']}>
      <Button onClick={() => setDialogOpen(true)}>Open dialog</Button>
      <Button onClick={() => setWideOpen(true)}>Open wide dialog</Button>
      <Button onClick={() => setDrawerOpen(true)}>Open drawer</Button>
      <Button onClick={() => setBottomDrawerOpen(true)}>Open drawer from the bottom</Button>
      <Button onClick={() => setConfirmOpen(true)}>Open confirm dialog</Button>
      <Button variant="danger" onClick={() => setDeleteOpen(true)}>
        Delete something
      </Button>

      <Dialog
        open={dialogOpen}
        onClose={closeDialog}
        title="Edit profile"
        footer={
          <>
            <Button onClick={closeDialog}>Cancel</Button>
            <Button variant="primary" onClick={closeDialog}>
              Save
            </Button>
          </>
        }
      >
        <TextField label="Pronouns" defaultValue="he/him" />
        <TextField label="Bio" multiline defaultValue="Frontend focused." />
      </Dialog>

      <Dialog
        open={wideOpen}
        onClose={() => setWideOpen(false)}
        title="New announcement"
        size="wide"
        footer={
          <Button variant="primary" onClick={() => setWideOpen(false)}>
            Done
          </Button>
        }
      >
        <p className={styles['sandbox__text']}>
          A wide dialog (720px) for roomier content, such as composing a post. On a phone it&apos;s
          the screen&apos;s width, like any dialog.
        </p>
      </Dialog>

      <Dialog open={confirmOpen} onClose={() => setDiscardOpen(true)} title="Edit with a confirm">
        <TextField label="Bio" multiline defaultValue="Type something, then press Escape." />
      </Dialog>

      <ConfirmDialog
        open={discardOpen}
        title="Discard changes?"
        confirmLabel="Discard"
        cancelLabel="Keep editing"
        tone="danger"
        onConfirm={() => {
          setDiscardOpen(false);
          setConfirmOpen(false);
        }}
        onCancel={() => setDiscardOpen(false)}
      >
        <p className={styles['sandbox__text']}>Your changes won&apos;t be saved.</p>
      </ConfirmDialog>

      <ConfirmDialog
        open={deleteOpen}
        title="Delete this post?"
        confirmLabel="Delete post"
        tone="danger"
        busy={deleting}
        onConfirm={deleteSomething}
        onCancel={() => setDeleteOpen(false)}
      >
        <p className={styles['sandbox__text']}>
          It&apos;s removed for everyone. This can&apos;t be undone. (Here it just waits a moment to
          show the busy state.)
        </p>
      </ConfirmDialog>

      <Drawer open={drawerOpen} onClose={() => setDrawerOpen(false)} title="Nina Alvarez">
        <p className={styles['sandbox__text']}>
          A drawer holds a detail view on small screens, such as an employee&apos;s profile. Press
          Escape, click outside or use the close button.
        </p>
      </Drawer>

      <Drawer
        side="bottom"
        open={bottomDrawerOpen}
        onClose={() => setBottomDrawerOpen(false)}
        title="Nina Alvarez"
      >
        <p className={styles['sandbox__text']}>
          A drawer from the bottom holds short details on phones, such as the person picked in the
          org chart. It&apos;s as tall as its content.
        </p>
      </Drawer>
    </div>
  );
}
