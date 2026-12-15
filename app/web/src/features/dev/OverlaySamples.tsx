// Sandbox samples for Dialog and Drawer: buttons that open each, to try focus, Escape and the
// backdrop by hand. "Open confirm dialog" asks before closing, like the edit form will.
import { useState } from 'react';
import { Button } from '../../components/ui/Button';
import { Dialog } from '../../components/ui/Dialog';
import { Drawer } from '../../components/ui/Drawer';
import { TextField } from '../../components/ui/TextField';
import styles from './UiSandbox.module.css';

export function OverlaySamples() {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [bottomDrawerOpen, setBottomDrawerOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const closeDialog = () => setDialogOpen(false);
  const closeConfirm = () => {
    if (window.confirm('Discard changes?')) setConfirmOpen(false);
  };

  return (
    <div className={styles['sandbox__row']}>
      <Button onClick={() => setDialogOpen(true)}>Open dialog</Button>
      <Button onClick={() => setDrawerOpen(true)}>Open drawer</Button>
      <Button onClick={() => setBottomDrawerOpen(true)}>Open drawer from the bottom</Button>
      <Button onClick={() => setConfirmOpen(true)}>Open confirm dialog</Button>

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

      <Dialog open={confirmOpen} onClose={closeConfirm} title="Edit with a confirm">
        <TextField label="Bio" multiline defaultValue="Type something, then press Escape." />
      </Dialog>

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
