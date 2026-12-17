import { describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import BottomSheet, { type SheetDetent } from '../BottomSheet';

function Harness({ onChange }: { onChange?: (d: SheetDetent) => void }) {
  const [detent, setDetent] = useState<SheetDetent>('peek');
  return (
    <BottomSheet
      detent={detent}
      onDetentChange={(d) => {
        onChange?.(d);
        setDetent(d);
      }}
      isDark={false}
      header={<input aria-label="Search places" />}
    >
      <button type="button">Body button</button>
    </BottomSheet>
  );
}

const sheet = (): HTMLElement => screen.getByRole('region', { name: 'Map controls' });

describe('BottomSheet', () => {
  it('starts at peek with the body out of reach', () => {
    render(<Harness />);
    expect(sheet()).toHaveClass('peek');
    expect(screen.getByText('Body button').closest('.bottom-sheet-body')).toHaveAttribute('inert');
    expect(screen.getByRole('textbox', { name: 'Search places' })).toBeInTheDocument();
  });

  it('a tap on the handle steps up, and from the top back to peek', () => {
    render(<Harness />);
    const handle = screen.getByRole('button', { name: 'Expand map controls' });
    fireEvent.click(handle);
    expect(sheet()).toHaveClass('half');
    expect(handle).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(handle);
    expect(sheet()).toHaveClass('full');
    fireEvent.click(screen.getByRole('button', { name: 'Collapse map controls' }));
    expect(sheet()).toHaveClass('peek');
  });

  it('arrow keys on the handle move one step', () => {
    const onChange = vi.fn<(d: SheetDetent) => void>();
    render(<Harness onChange={onChange} />);
    const handle = screen.getByRole('button', { name: 'Expand map controls' });
    fireEvent.keyDown(handle, { key: 'ArrowUp' });
    fireEvent.keyDown(handle, { key: 'ArrowUp' });
    fireEvent.keyDown(handle, { key: 'ArrowUp' });
    expect(sheet()).toHaveClass('full');
    fireEvent.keyDown(handle, { key: 'ArrowDown' });
    expect(sheet()).toHaveClass('half');
    expect(onChange.mock.calls.map(([d]) => d)).toEqual(['half', 'full', 'half']);
    expect(screen.getByText('Body button').closest('.bottom-sheet-body')).not.toHaveAttribute(
      'inert',
    );
  });
});
