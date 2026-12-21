import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import DetailPanel from '../DetailPanel';
import { panelItemKey } from '../../utils/panelItemKey';
import type { DetailPanelContent } from '../../types';
import {
  makeAlertFeature,
  makeVT511Incident,
  makeStation,
} from '../../__fixtures__/components/data';

// The snow/ice line has its own tests (WinterOutlook.test.tsx)
vi.mock('../../hooks/useWinterOutlook', () => ({ useWinterOutlook: () => ({ data: undefined }) }));
// The camera strip has its own tests (NearbyCameras.test.tsx)
vi.mock('../detail-views/NearbyCameras', () => ({ default: () => null }));
// Weather now and snow have their own tests (CurrentHere/SnowHere tests)
vi.mock('../detail-views/CurrentHere', () => ({ default: () => null }));
vi.mock('../detail-views/SnowHere', () => ({ default: () => null }));

vi.mock('../../hooks/useAirQuality', () => ({ useAirQuality: () => ({ data: undefined }) }));
// "Conditions near me" has its own tests (NearMeDetail.test.tsx)
vi.mock('../detail-views/NearMeDetail', () => ({ default: () => null }));
vi.mock('../../hooks/useForecast', () => ({
  useForecast: () => ({ data: undefined, isLoading: true, error: null }),
}));

describe('DetailPanel', () => {
  afterEach(() => {
    document.body.style.overflow = '';
  });

  it('renders closed with no content', () => {
    const { container } = render(<DetailPanel content={null} onClose={vi.fn()} isDark={false} />);
    expect(container.querySelector('.detail-panel')).not.toHaveClass('open');
    expect(container.querySelector('.detail-panel-backdrop')).toBeNull();
    expect(container.querySelector('.detail-panel-content')).toBeEmptyDOMElement();
    expect(document.body.style.overflow).toBe('');
  });

  it.each<[string, DetailPanelContent, string]>([
    ['alert', { type: 'alert', data: makeAlertFeature() }, 'Weather alert'],
    ['incident', { type: 'incident', data: makeVT511Incident() }, 'Traffic incident'],
    ['station', { type: 'station', data: makeStation() }, 'Weather station'],
    ['location', { type: 'location', coordinates: { lat: 44.26, lng: -72.58 } }, "What's here"],
  ])('renders the %s view with its title', async (_type, content, title) => {
    const { container } = render(<DetailPanel content={content} onClose={vi.fn()} isDark />);
    expect(screen.getByRole('heading', { name: title })).toBeInTheDocument();
    expect(container.querySelector('.detail-panel')).toHaveClass('open', 'dark');
    // The views load lazily, as their own chunk (VTL-95)
    await waitFor(() => expect(container.querySelector('.detail-view')).not.toBeNull());
    expect(container.querySelector('.detail-panel-loading')).toBeNull();
  });

  it('holds space while the views load, then shows them (VTL-95)', async () => {
    const { container } = render(
      <DetailPanel content={{ type: 'station', data: makeStation() }} onClose={vi.fn()} isDark />,
    );
    // Either the placeholder or (if the chunk is already loaded) the view, never an empty panel
    expect(
      container.querySelector('.detail-panel-loading') ?? container.querySelector('.detail-view'),
    ).not.toBeNull();
    await waitFor(() => expect(container.querySelector('.detail-view')).not.toBeNull());
  });

  it('offers a share menu for stations but not incidents (VTL-52, VTL-70)', () => {
    const getShare = vi.fn(() => ({
      url: 'https://vtliveview.com/?sel=station:KBTV',
      text: 'Weather station: Burlington',
    }));
    const onClose = vi.fn();
    const { rerender } = render(
      <DetailPanel
        content={{ type: 'station', data: makeStation() }}
        onClose={onClose}
        getShare={getShare}
        isDark={false}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Share a link to this' }));
    expect(getShare).toHaveBeenCalledTimes(1);
    const menu = screen.getByRole('dialog', { name: 'Share a link to this' });
    expect(menu).toHaveTextContent('Weather station: Burlington');
    // Escape closes the menu, not the panel behind it
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Share a link to this' })).toBeNull();
    expect(onClose).not.toHaveBeenCalled();

    rerender(
      <DetailPanel
        content={{ type: 'incident', data: makeVT511Incident() }}
        onClose={vi.fn()}
        getShare={getShare}
        isDark={false}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Share a link to this' })).toBeNull();

    // A link from "Conditions near me" would give away where the person is
    rerender(
      <DetailPanel
        content={{ type: 'nearMe', coordinates: { lat: 44.26, lng: -72.58 } }}
        onClose={vi.fn()}
        getShare={getShare}
        isDark={false}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Share a link to this' })).toBeNull();
  });

  it('starts a new item at the top, but keeps the place while the same item updates', () => {
    const station = makeStation();
    const { container, rerender } = render(
      <DetailPanel content={{ type: 'station', data: station }} onClose={vi.fn()} isDark={false} />,
    );
    const scroller = container.querySelector('.detail-panel-content')!;
    scroller.scrollTop = 300;
    // Same station, refreshed data
    rerender(
      <DetailPanel
        content={{ type: 'station', data: { ...station, name: `${station.name} ` } }}
        onClose={vi.fn()}
        isDark={false}
      />,
    );
    expect(scroller.scrollTop).toBe(300);
    rerender(
      <DetailPanel
        content={{ type: 'incident', data: makeVT511Incident() }}
        onClose={vi.fn()}
        isDark={false}
      />,
    );
    expect(scroller.scrollTop).toBe(0);
  });

  it('keys items by what they are, not their data', () => {
    expect(panelItemKey(null)).toBe('');
    expect(panelItemKey({ type: 'corridor', id: 'vt17-app-gap' })).toBe('corridor:vt17-app-gap');
    expect(panelItemKey({ type: 'corridorList', reports: [] })).toBe('corridorList');
    expect(panelItemKey({ type: 'location', coordinates: { lat: 44.2, lng: -72.5 } })).toBe(
      'location:44.2,-72.5',
    );
  });

  it('closes via the close button, the backdrop and Escape', () => {
    const onClose = vi.fn();
    const { container } = render(
      <DetailPanel
        content={{ type: 'station', data: makeStation() }}
        onClose={onClose}
        isDark={false}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Close detail panel' }));
    fireEvent.click(container.querySelector('.detail-panel-backdrop')!);
    fireEvent.keyDown(window, { key: 'Escape' });
    fireEvent.keyDown(window, { key: 'Enter' });
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it('locks body scroll while open and releases it on close/unmount', () => {
    const content: DetailPanelContent = { type: 'station', data: makeStation() };
    const { rerender, unmount } = render(
      <DetailPanel content={content} onClose={vi.fn()} isDark={false} />,
    );
    expect(document.body.style.overflow).toBe('hidden');
    rerender(<DetailPanel content={null} onClose={vi.fn()} isDark={false} />);
    expect(document.body.style.overflow).toBe('');
    rerender(<DetailPanel content={content} onClose={vi.fn()} isDark={false} />);
    unmount();
    expect(document.body.style.overflow).toBe('');
  });

  it('stops listening for Escape once closed', () => {
    const onClose = vi.fn();
    const { rerender } = render(
      <DetailPanel
        content={{ type: 'station', data: makeStation() }}
        onClose={onClose}
        isDark={false}
      />,
    );
    rerender(<DetailPanel content={null} onClose={onClose} isDark={false} />);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
  });

  describe('as a phone sheet', () => {
    const sheet = { detent: 'half' as const, onDetentChange: vi.fn() };

    it('renders nothing while closed', () => {
      const { container } = render(
        <DetailPanel content={null} onClose={vi.fn()} isDark={false} sheet={sheet} />,
      );
      expect(container).toBeEmptyDOMElement();
    });

    it('is a sheet over the map: no backdrop, no scroll lock, title and close in its header', () => {
      const onClose = vi.fn();
      const { container } = render(
        <DetailPanel
          content={{ type: 'station', data: makeStation() }}
          onClose={onClose}
          isDark={false}
          sheet={sheet}
        />,
      );
      const region = screen.getByRole('region', { name: 'Details' });
      expect(region).toHaveClass('bottom-sheet', 'detail-sheet', 'half');
      expect(region.querySelector('.bottom-sheet-header h2')).toHaveTextContent('Weather station');
      expect(container.querySelector('.detail-panel-backdrop')).toBeNull();
      expect(document.body.style.overflow).toBe('');

      fireEvent.click(screen.getByRole('button', { name: 'Expand details' }));
      expect(sheet.onDetentChange).toHaveBeenCalledWith('full');

      fireEvent.click(screen.getByRole('button', { name: 'Close detail panel' }));
      expect(onClose).toHaveBeenCalled();
    });
  });
});
