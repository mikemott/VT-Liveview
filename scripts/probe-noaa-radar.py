#!/usr/bin/env python3
"""Low-volume NOAA radar check: one metadata query and two current-image requests.

Run manually: python3 scripts/probe-noaa-radar.py
No load testing, files, image retention, or endpoint credentials are involved.
"""
import datetime
import hashlib
import json
import time
import urllib.parse
import urllib.request

ROOT = 'https://mapservices.weather.noaa.gov/eventdriven'
SERVICE = ROOT + '/rest/services/radar/radar_base_reflectivity_time/ImageServer'
WMS = ROOT + '/services/radar/radar_base_reflectivity_time/ImageServer/WMSServer'
HEADERS = {'Origin': 'https://vtliveview.com', 'User-Agent': 'VTLiveView-Radar-Discovery/1.0 (hello@vtliveview.com)'}
PNG = bytes.fromhex('89504e470d0a1a0a')


def get(url):
    start = time.monotonic()
    req = urllib.request.Request(url, headers=HEADERS)
    with urllib.request.urlopen(req, timeout=30) as response:
        body = response.read()
        return body, {'http': response.status, 'seconds': round(time.monotonic() - start, 2),
                      'bytes': len(body), 'content_type': response.headers.get('Content-Type'),
                      'cache_control': response.headers.get('Cache-Control'),
                      'age': response.headers.get('Age'),
                      'allow_origin': response.headers.get('Access-Control-Allow-Origin')}


def utc(ms):
    return datetime.datetime.fromtimestamp(ms / 1000, datetime.timezone.utc).isoformat()


def main():
    body, info = get(SERVICE + '?f=json')
    metadata = json.loads(body)
    extent = metadata.get('timeInfo', {}).get('timeExtent') or []
    info['frame_extent_utc'] = [utc(t) for t in extent]
    print('metadata', json.dumps(info), flush=True)
    params = {'service': 'WMS', 'request': 'GetMap', 'version': '1.3.0',
              'layers': 'radar_base_reflectivity_time', 'styles': '', 'format': 'image/png',
              'transparent': 'true', 'width': 512, 'height': 512, 'crs': 'EPSG:3857',
              'bbox': '-8280000,5200000,-7850000,5650000'}
    url = WMS + '?' + urllib.parse.urlencode(params)
    for i in range(2):
        try:
            image, sample = get(url)
            sample['valid_png_signature'] = image.startswith(PNG)
            sample['sha256_prefix'] = hashlib.sha256(image).hexdigest()[:16]
            print('image_' + str(i + 1), json.dumps(sample), flush=True)
        except Exception as exc:
            print('image_' + str(i + 1), json.dumps({'error': str(exc)}), flush=True)


if __name__ == '__main__':
    main()
