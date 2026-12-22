import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import CameraGallery from '../CameraGallery';
import type { TrafficCamera } from '../../services/cameraApi';

const CAMERAS: TrafficCamera[] = [
  {
    id: 'I-89 NB Berlin',
    name: 'I-89 NB Berlin',
    lat: 44.21,
    lng: -72.58,
    roadway: 'I-89',
    direction: 'North',
    online: true,
  },
  {
    id: 'I-91 SB Brattleboro',
    name: 'I-91 SB Brattleboro',
    lat: 42.86,
    lng: -72.56,
    roadway: 'I-91',
    direction: 'South',
    online: true,
  },
  {
    id: 'VT-108 Notch',
    name: 'VT-108 Notch',
    lat: 44.56,
    lng: -72.79,
    roadway: 'VT-108',
    direction: 'North',
    online: false,
  },
];

describe('CameraGallery', () => {
  it('renders nothing when closed', () => {
    const { container } = render(
      <CameraGallery
        open={false}
        cameras={CAMERAS}
        onSelectCamera={vi.fn()}
        onClose={vi.fn()}
        isDark={false}
      />,
    );
    expect(container.firstChild).toBeNull();
  });

  it('filters by highway pills and search query, selects a camera, and closes on Escape', () => {
    const onSelect = vi.fn();
    const onClose = vi.fn();
    render(
      <CameraGallery
        open
        cameras={CAMERAS}
        onSelectCamera={onSelect}
        onClose={onClose}
        isDark={false}
      />,
    );

    expect(screen.getByRole('dialog', { name: 'Vermont traffic camera gallery' })).toBeVisible();
    expect(screen.getByText('2 live')).toBeInTheDocument();
    expect(screen.getByText('I-89 NB Berlin')).toBeInTheDocument();
    expect(screen.getByText('I-91 SB Brattleboro')).toBeInTheDocument();

    // Filter to I-89 only
    fireEvent.click(screen.getByRole('button', { name: 'I-89 (1)' }));
    expect(screen.getByText('I-89 NB Berlin')).toBeInTheDocument();
    expect(screen.queryByText('I-91 SB Brattleboro')).toBeNull();

    // Reset to All and filter via search input
    fireEvent.click(screen.getByRole('button', { name: 'All (2)' }));
    fireEvent.change(screen.getByRole('searchbox', { name: 'Filter cameras' }), {
      target: { value: 'brattleboro' },
    });
    expect(screen.queryByText('I-89 NB Berlin')).toBeNull();
    expect(screen.getByText('I-91 SB Brattleboro')).toBeInTheDocument();

    // Clicking a camera selects it
    fireEvent.click(screen.getByRole('button', { name: /I-91 SB Brattleboro/ }));
    expect(onSelect).toHaveBeenCalledWith(CAMERAS[1]);

    // Escape closes the gallery
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
