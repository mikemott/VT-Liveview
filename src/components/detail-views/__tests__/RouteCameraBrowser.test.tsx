import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { TrafficCamera } from '../../../services/cameraApi';
import { CameraStrip, type CameraStripItem } from '../NearbyCameras';

vi.mock('../../../hooks/useCameraImage', () => ({
  useCameraImage: () => ({ status: 'none' }),
}));

function camera(id: string, name: string): TrafficCamera {
  return { id, name, lat: 44.4, lng: -72.9, roadway: 'I-89', direction: null, online: true };
}

describe('route camera viewer', () => {
  it('browses all sites in order, switches views, and returns to the preview', () => {
    const first = camera('1', 'First camera');
    const alternate = camera('1b', 'First camera south');
    const second = camera('2', 'Second camera');
    const third = camera('3', 'Third camera');
    const items: CameraStripItem[] = [
      {
        camera: first,
        views: [
          { camera: first, label: 'North' },
          { camera: alternate, label: 'South' },
        ],
      },
      { camera: second, views: [] },
      { camera: third, views: [] },
    ];
    const onOpen = vi.fn();
    render(
      <CameraStrip
        label="Cameras along the way"
        items={[items[0]!, items[2]!]}
        browseItems={items}
        onOpen={onOpen}
      />,
    );
    expect(screen.queryByText(second.name)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Browse all 3 cameras' }));
    expect(screen.getByText('1 of 3')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Previous route camera' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'South' }));
    fireEvent.click(screen.getByRole('button', { name: /First camera south/ }));
    expect(onOpen).toHaveBeenCalledWith(alternate, items[0]!.views);

    fireEvent.click(screen.getByRole('button', { name: 'Next route camera' }));
    expect(screen.getByText('2 of 3')).toBeInTheDocument();
    expect(screen.getByText(second.name)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Next route camera' }));
    expect(screen.getByText('3 of 3')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next route camera' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Previous route camera' }));
    expect(screen.getByText(second.name)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Show thumbnails' }));
    expect(screen.getByText(first.name)).toBeInTheDocument();
    expect(screen.getByText(third.name)).toBeInTheDocument();
    expect(screen.queryByText(second.name)).not.toBeInTheDocument();
  });
});
