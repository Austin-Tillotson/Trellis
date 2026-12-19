// Switch and ConfirmDialog. jsdom has no real modal dialogs (test/setup.ts stubs showModal), so
// ConfirmDialog's tests cover its buttons and the busy state; Dialog.test.tsx covers the rest.
import { act, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { ConfirmDialog } from './ConfirmDialog';
import { Switch } from './Switch';

describe('Switch', () => {
  it('shows a problem under the description, marked invalid, and takes a given ID', () => {
    render(
      <Switch
        id="pin"
        label="Pin to top"
        description="Stays first until unpinned"
        error="Drafts can't be pinned."
        checked
        onChange={() => undefined}
      />,
    );
    const toggle = screen.getByRole('switch', { name: 'Pin to top' });
    expect(toggle).toHaveAttribute('id', 'pin');
    expect(toggle).toHaveAttribute('aria-invalid', 'true');
    expect(toggle).toHaveAccessibleDescription(
      "Stays first until unpinned Drafts can't be pinned.",
    );
  });

  function Example({ disabled = false }: { disabled?: boolean }) {
    const [on, setOn] = useState(false);
    return (
      <Switch
        label="Pin to top"
        description="Stays first until unpinned"
        checked={on}
        onChange={setOn}
        disabled={disabled}
      />
    );
  }

  it('is a switch named by its label and described by its description', () => {
    render(<Example />);
    const toggle = screen.getByRole('switch', { name: 'Pin to top' });
    expect(toggle).toHaveAccessibleDescription('Stays first until unpinned');
    expect(toggle).not.toBeChecked();
  });

  it('toggles on a click of the input or the label, and reports the new state', () => {
    const onChange = vi.fn();
    render(<Switch label="Pin to top" checked={false} onChange={onChange} />);
    fireEvent.click(screen.getByText('Pin to top'));
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it('shows the state it is given', () => {
    render(<Example />);
    const toggle = screen.getByRole('switch', { name: 'Pin to top' });
    fireEvent.click(toggle);
    expect(toggle).toBeChecked();
    fireEvent.click(toggle);
    expect(toggle).not.toBeChecked();
  });

  // A disabled input gets no clicks in a browser (jsdom's fireEvent would still toggle it).
  it('can be disabled', () => {
    render(<Example disabled />);
    expect(screen.getByRole('switch', { name: 'Pin to top' })).toBeDisabled();
  });

  it('has no description link without a description', () => {
    render(<Switch label="Pin to top" checked onChange={() => undefined} />);
    expect(screen.getByRole('switch')).not.toHaveAttribute('aria-describedby');
  });
});

describe('ConfirmDialog', () => {
  const props = {
    open: true,
    title: 'Discard this post?',
    confirmLabel: 'Discard',
    onConfirm: () => undefined,
    onCancel: () => undefined,
  };

  it('asks the question, with the explanation and both buttons', () => {
    render(
      <ConfirmDialog {...props} tone="danger">
        Your changes won&apos;t be saved.
      </ConfirmDialog>,
    );
    expect(screen.getByRole('dialog', { name: 'Discard this post?' })).toBeInTheDocument();
    expect(screen.getByText("Your changes won't be saved.")).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Discard' })).toBeInTheDocument();
  });

  it('calls onConfirm and onCancel from their buttons', () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(
      <ConfirmDialog
        {...props}
        cancelLabel="Keep editing"
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('cancels on Escape or the close button', () => {
    const onCancel = vi.fn();
    render(<ConfirmDialog {...props} onCancel={onCancel} />);
    act(() => {
      document.querySelector('dialog')!.dispatchEvent(new Event('cancel', { cancelable: true }));
    });
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onCancel).toHaveBeenCalledTimes(2);
  });

  it('uses the danger button for tone="danger" and the primary one by default', () => {
    const { rerender } = render(<ConfirmDialog {...props} />);
    expect(screen.getByRole('button', { name: 'Discard' }).className).toMatch(/button--primary/);
    rerender(<ConfirmDialog {...props} tone="danger" />);
    expect(screen.getByRole('button', { name: 'Discard' }).className).toMatch(/button--danger/);
  });

  it('while busy, shows progress and ignores closing', () => {
    const onCancel = vi.fn();
    const onConfirm = vi.fn();
    render(<ConfirmDialog {...props} busy onCancel={onCancel} onConfirm={onConfirm} />);
    const confirm = screen.getByRole('button', { name: 'Discard' });
    expect(confirm).toHaveAttribute('aria-disabled', 'true');
    expect(confirm).toHaveAttribute('aria-busy', 'true');
    fireEvent.click(confirm);
    expect(onConfirm).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    act(() => {
      document.querySelector('dialog')!.dispatchEvent(new Event('cancel', { cancelable: true }));
    });
    expect(onCancel).not.toHaveBeenCalled();
  });
});
