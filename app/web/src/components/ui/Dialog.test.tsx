// jsdom has no real modal dialogs: test/setup.ts stubs showModal() and close(), so these tests
// cover the component's own logic. Focus trapping and the backdrop are checked in the browser.
import { act, fireEvent, render, screen } from '@testing-library/react';
import { type ReactNode, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Dialog } from './Dialog';
import { Drawer } from './Drawer';

/** A button that opens a dialog, which closes whenever the dialog asks to. */
function Example({ drawer = false }: { drawer?: boolean }) {
  const [open, setOpen] = useState(false);
  const Overlay = drawer ? Drawer : Dialog;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Edit profile
      </button>
      <Overlay
        open={open}
        onClose={() => setOpen(false)}
        title="Edit profile"
        footer={<button type="button">Save</button>}
      >
        <input aria-label="Bio" />
      </Overlay>
    </>
  );
}

function dialogElement(): HTMLDialogElement {
  const dialog = document.querySelector('dialog');
  if (!dialog) throw new Error('no dialog');
  return dialog;
}

describe('Dialog', () => {
  it('is the default width unless asked to be wide', () => {
    const { rerender } = render(
      <Dialog open onClose={() => undefined} title="Compose">
        Body
      </Dialog>,
    );
    expect(dialogElement().className).toMatch(/dialog--centred/);
    expect(dialogElement().className).not.toMatch(/dialog--wide/);
    rerender(
      <Dialog open onClose={() => undefined} title="Compose" size="wide">
        Body
      </Dialog>,
    );
    expect(dialogElement().className).toMatch(/dialog--centred/);
    expect(dialogElement().className).toMatch(/dialog--wide/);
  });

  it('is described by the text describedBy names, and by nothing otherwise', () => {
    const { rerender } = render(
      <Dialog open onClose={() => undefined} title="Compose" describedBy="note">
        <p id="note">Posts reset every night.</p>
      </Dialog>,
    );
    expect(dialogElement()).toHaveAccessibleDescription('Posts reset every night.');
    rerender(
      <Dialog open onClose={() => undefined} title="Compose">
        <p id="note">Posts reset every night.</p>
      </Dialog>,
    );
    expect(dialogElement()).not.toHaveAttribute('aria-describedby');
  });

  describe('focus on opening', () => {
    function renderOpen(body: ReactNode, footer?: ReactNode) {
      render(
        <Dialog open onClose={() => undefined} title="Question" footer={footer}>
          {body}
        </Dialog>,
      );
    }

    it('starts in the first field of the body', () => {
      renderOpen(
        <>
          <p>Some text</p>
          <input aria-label="Title" />
          <textarea aria-label="Body" />
        </>,
      );
      expect(screen.getByRole('textbox', { name: 'Title' })).toHaveFocus();
    });

    it('starts on the checked radio of a group', () => {
      renderOpen(
        <>
          <input type="radio" name="type" aria-label="Vacation" />
          <input type="radio" name="type" aria-label="Sick" defaultChecked />
        </>,
      );
      expect(screen.getByRole('radio', { name: 'Sick' })).toHaveFocus();
    });

    it('starts on the safe button when there is no field', () => {
      renderOpen(
        <p>It will be removed for everyone.</p>,
        <>
          <button type="button" data-dialog-cancel>
            Cancel
          </button>
          <button type="button">Delete</button>
        </>,
      );
      expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();
    });

    it('starts on Close when there is neither', () => {
      renderOpen(<p>Details</p>);
      expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus();
    });
  });

  it('renders nothing inside while closed', () => {
    render(<Example />);
    expect(dialogElement().open).toBe(false);
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
  });

  it('opens as a modal named by its title, with body and footer', () => {
    render(<Example />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit profile' }));

    const dialog = screen.getByRole('dialog', { name: 'Edit profile' });
    expect((dialog as HTMLDialogElement).open).toBe(true);
    expect(screen.getByRole('heading', { level: 2, name: 'Edit profile' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Bio' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument();
  });

  it('closes with the close button and puts focus back on the opener', () => {
    render(<Example />);
    const opener = screen.getByRole('button', { name: 'Edit profile' });
    opener.focus();
    fireEvent.click(opener);
    screen.getByRole('textbox', { name: 'Bio' }).focus();

    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(dialogElement().open).toBe(false);
    expect(opener).toHaveFocus();
  });

  it('asks the parent on Escape instead of closing by itself', () => {
    const onClose = vi.fn();
    render(
      <Dialog open onClose={onClose} title="Edit profile">
        Body
      </Dialog>,
    );
    const cancel = new Event('cancel', { cancelable: true });
    dialogElement().dispatchEvent(cancel);

    expect(cancel.defaultPrevented).toBe(true);
    expect(onClose).toHaveBeenCalledOnce();
    expect(dialogElement().open).toBe(true); // still open until the parent says otherwise
  });

  it('asks once for an Escape it may not stop, whether or not the browser then closes it', async () => {
    const onClose = vi.fn(); // the parent keeps it open each time
    render(
      <Dialog open onClose={onClose} title="Edit profile">
        <input aria-label="Bio" />
      </Dialog>,
    );
    const dialog = dialogElement();
    const input = screen.getByRole('textbox', { name: 'Bio' });
    const uncancelableEscape = () => {
      fireEvent.keyDown(input, { key: 'Escape' });
      dialog.dispatchEvent(new Event('cancel', { cancelable: false }));
    };

    // Chrome sometimes closes the dialog after such an Escape...
    uncancelableEscape();
    act(() => dialog.close());
    expect(onClose).toHaveBeenCalledOnce();
    await act(() => new Promise((resolve) => setTimeout(resolve, 10)));
    expect(dialog.open).toBe(true); // shown again

    // ...and sometimes doesn't.
    uncancelableEscape();
    expect(onClose).toHaveBeenCalledTimes(2);

    // The next Escape may close it with no cancel event at all; that's a new request.
    fireEvent.keyDown(input, { key: 'Escape' });
    act(() => dialog.close());
    expect(onClose).toHaveBeenCalledTimes(3);
    await act(() => new Promise((resolve) => setTimeout(resolve, 10)));
    expect(dialog.open).toBe(true);
  });

  it('closes on a click on the backdrop, but not after a drag that started inside', () => {
    const onClose = vi.fn();
    render(
      <Dialog open onClose={onClose} title="Edit profile">
        <input aria-label="Bio" />
      </Dialog>,
    );
    const dialog = dialogElement();
    const input = screen.getByRole('textbox', { name: 'Bio' });

    // Selecting text in the input and letting go over the backdrop.
    fireEvent.mouseDown(input);
    fireEvent.click(dialog);
    expect(onClose).not.toHaveBeenCalled();

    // A click inside the dialog.
    fireEvent.mouseDown(input);
    fireEvent.click(input);
    expect(onClose).not.toHaveBeenCalled();

    // A real backdrop click: pressed and released on the dialog element itself.
    fireEvent.mouseDown(dialog);
    fireEvent.click(dialog);
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('tells the parent when the browser closes it, and stays closed once the parent agrees', async () => {
    render(<Example />);
    const opener = screen.getByRole('button', { name: 'Edit profile' });
    opener.focus();
    fireEvent.click(opener);
    const showModal = vi.spyOn(dialogElement(), 'showModal');

    act(() => dialogElement().close()); // the parent's onClose sets open to false
    await act(() => new Promise((resolve) => setTimeout(resolve, 10)));

    expect(dialogElement().open).toBe(false);
    expect(showModal).not.toHaveBeenCalled();
    expect(screen.queryByRole('textbox', { name: 'Bio' })).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });

  it('shows itself again when the browser closes it but the parent keeps it open', async () => {
    const onClose = vi.fn(); // like answering "Keep editing" to "Discard changes?"
    render(
      <Dialog open onClose={onClose} title="Edit profile">
        <input aria-label="Bio" defaultValue="Half-typed bio" />
      </Dialog>,
    );
    const dialog = dialogElement();
    const showModal = vi.spyOn(dialog, 'showModal');

    act(() => dialog.close());
    expect(onClose).toHaveBeenCalledOnce();
    await act(() => new Promise((resolve) => setTimeout(resolve, 10)));

    expect(showModal).toHaveBeenCalledOnce();
    expect(dialog.open).toBe(true);
    expect(screen.getByRole('textbox', { name: 'Bio' })).toHaveValue('Half-typed bio');
  });
  it('ignores Escape and closes from a dialog opened inside it', () => {
    const onCloseOuter = vi.fn();
    const onCloseInner = vi.fn();
    render(
      <Dialog open onClose={onCloseOuter} title="Employee profile">
        <Dialog open onClose={onCloseInner} title="Edit profile">
          Body
        </Dialog>
      </Dialog>,
    );
    const inner = screen.getByRole<HTMLDialogElement>('dialog', { name: 'Edit profile' });

    inner.dispatchEvent(new Event('cancel', { cancelable: true }));
    act(() => inner.close());

    expect(onCloseInner).toHaveBeenCalledTimes(2);
    expect(onCloseOuter).not.toHaveBeenCalled();
  });
});

describe('Drawer', () => {
  it('works like a Dialog, placed as a drawer', () => {
    render(<Example drawer />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit profile' }));

    const drawer = screen.getByRole('dialog', { name: 'Edit profile' });
    expect(drawer.className).toMatch(/drawer--right/);
    expect(drawer.className).not.toMatch(/dialog--centred/);

    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(dialogElement().open).toBe(false);
  });

  it('slides in from the bottom with side="bottom"', () => {
    render(
      <Drawer side="bottom" open onClose={() => undefined} title="Nina Alvarez">
        Details
      </Drawer>,
    );
    const drawer = screen.getByRole('dialog', { name: 'Nina Alvarez' });
    expect(drawer.className).toMatch(/drawer--bottom/);
    expect(drawer.className).not.toMatch(/drawer--right/);
  });
});
