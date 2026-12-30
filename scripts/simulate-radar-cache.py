#!/usr/bin/env python3
"""Fixture-only model of a possible radar cache; performs no network requests.

Identical clients request the same tiles once each per session, possibly at
once. Each tile takes a configurable time to load; in-flight requests are
coalesced and successful results expire after the configurable TTL. This is
an analytical simulation, not a production cache or NOAA permission.
"""
from dataclasses import dataclass
import argparse


@dataclass
class Entry:
    ready_at: float
    expires_at: float


def simulate(clients, tiles, frame_count, horizon, ttl, latency):
    cache = {}
    counts = {'requests': 0, 'upstream': 0, 'hits': 0, 'coalesced': 0}
    for i in range(clients):
        timestamp = 0 if clients == 1 else i * horizon / (clients - 1)
        for frame in range(frame_count):
            for tile in range(tiles):
                counts['requests'] += 1
                key = (frame, tile)
                entry = cache.get(key)
                if entry is not None and timestamp < entry.ready_at:
                    counts['coalesced'] += 1
                elif entry is not None and timestamp < entry.expires_at:
                    counts['hits'] += 1
                else:
                    counts['upstream'] += 1
                    cache[key] = Entry(timestamp + latency, timestamp + latency + ttl)
    assert counts['requests'] == counts['upstream'] + counts['hits'] + counts['coalesced']
    return counts


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--clients', type=int, default=1000)
    ap.add_argument('--tiles', type=int, default=12)
    ap.add_argument('--frames', type=int, default=4)
    ap.add_argument('--seconds', type=float, default=300)
    ap.add_argument('--ttl', type=float, default=60)
    ap.add_argument('--latency', type=float, default=2)
    a = ap.parse_args()
    if min(a.clients, a.tiles, a.frames) < 1 or min(a.seconds, a.ttl, a.latency) < 0:
        ap.error('clients, tiles and frames must be positive; times must be nonnegative')
    result = simulate(a.clients, a.tiles, a.frames, a.seconds, a.ttl, a.latency)
    print('Scenario:', vars(a))
    print('Results:', result)
    print('Estimated upstream reduction:', round(100 * (1 - result['upstream'] / result['requests']), 2), '%')


if __name__ == '__main__':
    main()
