import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import NearbyCameras from '../NearbyCameras';
import { fetchCameraImage, fetchCameras, type TrafficCamera } from '../../../services/cameraApi';
import { createQueryWrapper } from '../../../test/helpers/queryWrapper';

vi.mock('../../../services/cameraApi', () => ({
  fetchCameras: vi.fn(),
  fetchCameraImage: vi.fn(),
}));
const listMock = vi.mocked(fetchCameras);
const imageMock = vi.mocked(fetchCameraImage);

const cam = (id: string, lat: number, lng: number, name: string): TrafficCamera => ({
  id,
  name,
  lat,
  lng,
  roadway: 'I-89',
  direction: 'North',
  online: true,
});
const CAMERAS = [
  cam('n', 44.212, -72.583, 'BERLIN I-89 North'),
  cam('s', 44.2122, -72.5831, 'BERLIN I-89 South'),
  cam('mx', 44.29, -72.67, 'MIDDLESEX I-89 North'),
  cam('far', 44.9, -72.5, 'DERBY I-91 North'),
];

afterEach(() => vi.clearAllMocks());

describe('NearbyCameras', () => {
  it('shows the closest sites as pictures and opens one with its views', async () => {
    listMock.mockResolvedValue(CAMERAS);
    imageMock.mockImplementation((id) =>
      Promise.resolve(
        id === 'mx' ? null : { url: `blob:${id}`, takenAt: new Date(Date.now() - 4 * 60_000) },
      ),
    );
    const onOpen = vi.fn();
    const { wrapper } = createQueryWrapper();
    render(<NearbyCameras lat={44.26} lng={-72.58} onOpen={onOpen} />, { wrapper });

    expect(await screen.findByText('Cameras nearby')).toBeInTheDocument();
    const berlin = await screen.findByRole('img', { name: 'Latest view from BERLIN I-89 North' });
    expect(berlin).toHaveAttribute('src', 'blob:n');
    expect(screen.getByText(/^3 mi · 4 min ago$/)).toBeInTheDocument();
    // A camera with no current picture says so, and DERBY is too far to list
    await waitFor(() => expect(screen.getByText('No current image')).toBeInTheDocument());
    expect(screen.queryByText('DERBY I-91 North')).toBeNull();
    expect(screen.queryByText('BERLIN I-89 South')).toBeNull(); // same site as North

    fireEvent.click(screen.getByRole('button', { name: /BERLIN I-89 North/ }));
    expect(onOpen).toHaveBeenCalledWith(
      CAMERAS[0],
      expect.arrayContaining([expect.objectContaining({ label: 'South' })]),
    );
  });

  it('renders nothing when no camera is near or the list fails', async () => {
    listMock.mockResolvedValue(CAMERAS);
    const { wrapper } = createQueryWrapper();
    const far = render(<NearbyCameras lat={43.0} lng={-73.2} />, { wrapper });
    await waitFor(() => expect(listMock).toHaveBeenCalled());
    expect(far.container).toBeEmptyDOMElement();

    listMock.mockRejectedValue(new Error('502'));
    const { wrapper: w2 } = createQueryWrapper();
    const failed = render(<NearbyCameras lat={44.26} lng={-72.58} />, { wrapper: w2 });
    await new Promise((r) => setTimeout(r, 50));
    expect(failed.container).toBeEmptyDOMElement();
  });
});
