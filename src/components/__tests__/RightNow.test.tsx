import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import RightNow from '../RightNow';
import type { RightNowItem } from '../../utils/rightNow';

const item = (id: string, detail: string): RightNowItem => ({
  key: `river:${id}`,
  kind: 'river',
  id,
  layer: 'riverGauges',
  title: `Gauge ${id}`,
  detail,
  severity: 2,
});

describe('RightNow', () => {
  it('renders nothing when there is nothing to report', () => {
    const { container } = render(<RightNow items={[]} onOpen={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('lists every item, each opening its card', () => {
    const onOpen = vi.fn();
    render(
      <RightNow
        items={[item('a', 'Major flooding'), item('b', 'Minor flooding')]}
        onOpen={onOpen}
      />,
    );
    expect(screen.getByRole('region', { name: 'Right now' })).toBeInTheDocument();
    // Starts collapsed: a button with the count
    const toggle = screen.getByRole('button', { name: /Right now/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(toggle).toHaveTextContent('2');
    expect(screen.queryByRole('button', { name: /Minor flooding/ })).toBeNull();
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(screen.getByRole('button', { name: /Minor flooding/ }));
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ id: 'b' }));
  });

  it('compact: the most serious item, and a count that opens the rest', () => {
    const onOpen = vi.fn();
    const onShowAll = vi.fn();
    render(
      <RightNow
        compact
        items={[
          item('a', 'Major flooding'),
          item('b', 'Minor flooding'),
          item('c', 'Action stage'),
        ]}
        onOpen={onOpen}
        onShowAll={onShowAll}
      />,
    );
    expect(screen.queryByText('Minor flooding')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Major flooding/ }));
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ id: 'a' }));
    fireEvent.click(screen.getByRole('button', { name: '2 more right now' }));
    expect(onShowAll).toHaveBeenCalled();
  });
});
