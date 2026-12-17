import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import HighwaySignLayer from '../HighwaySignLayer';
import HighwaySignDetail from '../detail-views/HighwaySignDetail';
import { fetchHighwaySigns, type HighwaySign } from '../../services/highwaySignApi';
import { signMessage, signRoad } from '../../utils/highwaySigns';
import { FakeMap, liveMarkers, resetMaplibreMock } from '../../test/maplibreMock';

vi.mock('maplibre-gl', async () => (await import('../../test/maplibreMock')).maplibreModule);
vi.mock('../../services/highwaySignApi', () => ({ fetchHighwaySigns: vi.fn() }));
const fetchMock = vi.mocked(fetchHighwaySigns);

// Signs as they read on Dec 16 2026
const SIGNS: HighwaySign[] = [
  {
    id: 'I-91 NB MM 0.55 VERNON - 19637',
    name: 'I-91 NB MM 0 - Guilford',
    lat: 42.75,
    lng: -72.56,
    roadway: 'I-91',
    direction: 'North',
    pages: [
      ['-TRUCKS-', 'VT RT 9', 'WEST'],
      ['CHAIN', 'UP', 'REQUIRED'],
    ],
    postedAt: '2026-12-16T17:55:39.000Z',
  },
  {
    id: 'Portable - 1',
    name: 'Park & Ride <b>Berlin</b>',
    lat: 44.21,
    lng: -72.58,
    roadway: null,
    direction: null,
    pages: [['<img src=x onerror=alert(1)>']],
    postedAt: null,
  },
];

beforeEach(() => {
  resetMaplibreMock();
  fetchMock.mockResolvedValue(SIGNS);
});
afterEach(() => vi.clearAllMocks());

describe('highway sign text', () => {
  it('joins pages and lines', () => {
    expect(signMessage(SIGNS[0]!)).toBe('-TRUCKS- VT RT 9 WEST / CHAIN UP REQUIRED');
    expect(signRoad(SIGNS[0]!)).toBe('I-91 · Northbound');
    expect(signRoad(SIGNS[1]!)).toBe('');
  });
});

describe('HighwaySignLayer', () => {
  it('loads while hidden (shared links) but draws markers only when shown', async () => {
    const fake = new FakeMap();
    const onLoaded = vi.fn();
    const { rerender } = render(
      <HighwaySignLayer
        map={fake.asMap()}
        visible={false}
        onSelect={vi.fn()}
        onLoaded={onLoaded}
      />,
    );
    await waitFor(() => expect(onLoaded).toHaveBeenCalledWith(SIGNS));
    expect(liveMarkers()).toHaveLength(0);

    const onSelect = vi.fn();
    rerender(<HighwaySignLayer map={fake.asMap()} visible onSelect={onSelect} />);
    await waitFor(() => expect(liveMarkers()).toHaveLength(2));
    const marker = liveMarkers()[0]!.getElement();
    expect(marker.getAttribute('aria-label')).toBe(
      'Highway message: I-91 NB MM 0 - Guilford, -TRUCKS- VT RT 9 WEST / CHAIN UP REQUIRED',
    );
    expect(marker.getAttribute('title')).toBe('-TRUCKS- VT RT 9 WEST / CHAIN UP REQUIRED');
    marker.click();
    expect(onSelect).toHaveBeenCalledWith(SIGNS[0]);
  });

  it('never puts feed text into the DOM as markup', async () => {
    const fake = new FakeMap();
    render(<HighwaySignLayer map={fake.asMap()} visible onSelect={vi.fn()} />);
    await waitFor(() => expect(liveMarkers()).toHaveLength(2));
    const el = liveMarkers()[1]!.getElement();
    expect(el.querySelector('img, b')).toBeNull();
  });
});

describe('HighwaySignDetail', () => {
  it('draws each page as a board, in order, with road and posting time', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-16T18:25:39Z'));
    try {
      render(<HighwaySignDetail sign={SIGNS[0]!} isDark={false} />);
    } finally {
      vi.useRealTimers();
    }
    expect(screen.getByText('Highway message sign')).toBeInTheDocument();
    expect(screen.getByText('I-91 · Northbound')).toBeInTheDocument();
    const boards = screen.getAllByRole('listitem');
    expect(boards.map((b) => b.textContent)).toEqual(['-TRUCKS-VT RT 9WEST', 'CHAINUPREQUIRED']);
    expect(screen.getByRole('list', { name: '2 pages, shown in turn' })).toBeInTheDocument();
    expect(screen.getByText(/message posted 30 min ago/)).toBeInTheDocument();
  });

  it('shows feed text as text', () => {
    const { container } = render(<HighwaySignDetail sign={SIGNS[1]!} isDark={false} />);
    expect(container.querySelector('.sign-board img, .station-name b')).toBeNull();
    expect(screen.getByText('<img src=x onerror=alert(1)>')).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Sign' })).toBeInTheDocument();
  });
});
