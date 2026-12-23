import { describe, expect, it, vi, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { graphql, HttpResponse } from 'msw';
import { server } from '../../test/msw';
import { createQueryWrapper } from '../../test/helpers/queryWrapper';
import WinterOutlook from '../WinterOutlook';

const storm = {
  hours: 24,
  snowIn: 1.4,
  iceIn: 0,
  snowStart: '2026-12-16T19:00:00.000Z',
  snowEnd: '2026-12-17T06:00:00.000Z',
  heaviestStart: '2026-12-16T19:00:00.000Z',
  heaviestEnd: '2026-12-17T00:00:00.000Z',
  minWindChillF: 15,
  maxGustMph: 36,
  updatedAt: '2026-12-16T18:35:58.000Z',
};

afterEach(() => vi.useRealTimers());

describe('WinterOutlook', () => {
  it('shows expected snow, timing, wind chill and gusts for the point', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-16T19:00:00Z'));
    let asked: unknown;
    server.use(
      graphql.query('WinterOutlook', ({ variables }) => {
        asked = variables;
        return HttpResponse.json({ data: { winterOutlook: storm } });
      }),
    );
    const { wrapper } = createQueryWrapper();
    render(<WinterOutlook lat={44.47591} lng={-73.21212} />, { wrapper });
    const note = await screen.findByRole('note');
    expect(note).toHaveTextContent(
      'About 1.5″ of snow in the next 24 h, heaviest 2 PM–7 PM, wind chill as low as 15°F, gusts to 36 mph',
    );
    expect(note.getAttribute('title')).toMatch(
      /^National Weather Service forecast for the next 24 hours, updated \d+ min ago$/,
    );
    expect(asked).toEqual({ lat: 44.48, lon: -73.21 }); // rounded like the weather card
  });

  it('summarizes a notable outlook when compact and restores the timing on expansion', async () => {
    server.use(
      graphql.query('WinterOutlook', () => HttpResponse.json({ data: { winterOutlook: storm } })),
    );
    const { wrapper } = createQueryWrapper();
    const { rerender } = render(<WinterOutlook lat={44.2} lng={-72.5} compact />, { wrapper });
    expect(await screen.findByRole('note')).toHaveTextContent('About 1.5″ of snow');
    expect(screen.getByRole('note')).not.toHaveTextContent('heaviest');
    rerender(<WinterOutlook lat={44.2} lng={-72.5} />);
    expect(screen.getByRole('note')).toHaveTextContent('heaviest');
  });

  it('renders nothing on a quiet day or when the request fails', async () => {
    const { wrapper } = createQueryWrapper();
    const quiet = render(<WinterOutlook lat={44.2} lng={-72.5} />, { wrapper });
    await new Promise((r) => setTimeout(r, 50));
    expect(quiet.container).toBeEmptyDOMElement();

    server.use(
      graphql.query('WinterOutlook', () => HttpResponse.json({ errors: [{ message: 'down' }] })),
    );
    const { wrapper: w2 } = createQueryWrapper();
    const failed = render(<WinterOutlook lat={44.3} lng={-72.6} />, { wrapper: w2 });
    await waitFor(() => expect(failed.container).toBeEmptyDOMElement());
  });
});
