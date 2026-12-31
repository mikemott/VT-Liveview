/**
 * CameraGallery - Interactive in-app Vermont traffic camera gallery modal.
 *
 * Lets users browse live VTrans highway camera thumbnails filtered by highway
 * or town/exit search, toggle auto-refresh, and jump straight into any camera's
 * full view & time-lapse scrubber on the map.
 */
import { useEffect, useMemo, useState } from 'react';
import { RefreshCw, Search, Video, VideoOff, X } from 'lucide-react';
import { cameraSnapshotUrl, type TrafficCamera } from '../services/cameraApi';
import { groupCameraSites, type CameraSite } from '../utils/cameraSites';
import { nearestTown } from '../utils/geo';
import { sortRoadways } from '../seo/cameraPage';
import { useVisibleInterval } from '../hooks/useVisibleInterval';
import { LIVEVIEW_STATE } from '../utils/constants';
import './CameraGallery.css';

const AUTO_REFRESH_MS = 2 * 60_000;
const OTHER_ROAD = 'Other roads';

interface CameraGalleryProps {
  open: boolean;
  cameras: readonly TrafficCamera[];
  onSelectCamera: (camera: TrafficCamera) => void;
  onClose: () => void;
  isDark: boolean;
}

function roadOf(cam: TrafficCamera): string {
  return cam.roadway?.trim().toUpperCase() || OTHER_ROAD;
}

interface IndexedSite {
  site: CameraSite;
  road: string;
  townName: string;
  searchHaystack: string;
}

export default function CameraGallery({
  open,
  cameras,
  onSelectCamera,
  onClose,
  isDark,
}: CameraGalleryProps) {
  const [query, setQuery] = useState('');
  const [selectedRoad, setSelectedRoad] = useState<string | null>(null);
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [cacheBust, setCacheBust] = useState<number>(() => Date.now());
  const [failedIds, setFailedIds] = useState<Set<string>>(() => new Set());

  useVisibleInterval(
    () => {
      setFailedIds(new Set());
      setCacheBust(Date.now());
    },
    open && autoRefresh ? AUTO_REFRESH_MS : null,
  );

  // Close on Escape while open
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const { onlineSites, offlineCount, roadways, roadCounts } = useMemo(() => {
    const sites = groupCameraSites(cameras);
    const online: IndexedSite[] = [];
    let offline = 0;
    const counts = new Map<string, number>();

    for (const site of sites) {
      if (!site.primary.online) {
        offline++;
        continue;
      }
      const road = roadOf(site.primary);
      const town = LIVEVIEW_STATE === 'VT' ? nearestTown(site.primary.lat, site.primary.lng) : null;
      const townName = town?.name ?? '';
      counts.set(road, (counts.get(road) ?? 0) + 1);
      online.push({
        site,
        road,
        townName,
        searchHaystack:
          `${site.primary.name} ${road} ${townName} ${town?.county ?? ''}`.toLowerCase(),
      });
    }

    online.sort((a, b) => a.site.primary.name.localeCompare(b.site.primary.name));
    return {
      onlineSites: online,
      offlineCount: offline,
      roadways: sortRoadways(counts.keys()),
      roadCounts: counts,
    };
  }, [cameras]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return onlineSites.filter((item) => {
      if (selectedRoad && item.road !== selectedRoad) return false;
      if (q && !item.searchHaystack.includes(q)) return false;
      return true;
    });
  }, [onlineSites, selectedRoad, query]);

  if (!open) return null;

  const handleManualRefresh = (): void => {
    setFailedIds(new Set());
    setCacheBust(Date.now());
  };

  return (
    <div className={`camera-gallery-root ${isDark ? 'dark' : ''}`}>
      <div className="camera-gallery-backdrop" onClick={onClose} aria-hidden="true" />
      <div
        className="camera-gallery-modal"
        role="dialog"
        aria-modal="true"
        aria-label={`${LIVEVIEW_STATE === 'NH' ? 'New Hampshire' : 'Vermont'} traffic camera gallery`}
      >
        <div className="camera-gallery-header">
          <div className="camera-gallery-title-group">
            <Video size={18} aria-hidden="true" className="camera-gallery-title-icon" />
            <h2>{LIVEVIEW_STATE === 'NH' ? 'New Hampshire' : 'Vermont'} traffic cameras</h2>
            <span className="camera-gallery-count">
              {onlineSites.length} {LIVEVIEW_STATE === 'NH' ? 'online' : 'live'}
            </span>
          </div>
          <div className="camera-gallery-header-actions">
            <button
              type="button"
              className={`camera-gallery-action ${autoRefresh ? 'active' : ''}`}
              aria-pressed={autoRefresh}
              onClick={() => setAutoRefresh((v) => !v)}
            >
              Auto-refresh
            </button>
            <button
              type="button"
              className="camera-gallery-action"
              aria-label="Refresh camera snapshots"
              onClick={handleManualRefresh}
            >
              <RefreshCw size={14} aria-hidden="true" />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              className="camera-gallery-close"
              aria-label="Close camera gallery"
              onClick={onClose}
            >
              <X size={20} aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="camera-gallery-controls">
          <div className="camera-gallery-search">
            <Search size={15} aria-hidden="true" className="camera-gallery-search-icon" />
            <input
              type="search"
              className="camera-gallery-search-input"
              placeholder="Filter by road, town, or exit…"
              aria-label="Filter cameras"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {query && (
              <button
                type="button"
                className="camera-gallery-clear"
                aria-label="Clear filter"
                onClick={() => setQuery('')}
              >
                <X size={14} aria-hidden="true" />
              </button>
            )}
          </div>

          {roadways.length > 1 && (
            <div className="camera-gallery-pills" role="group" aria-label="Filter by highway">
              <button
                type="button"
                className={`camera-gallery-pill ${selectedRoad === null ? 'active' : ''}`}
                aria-pressed={selectedRoad === null}
                onClick={() => setSelectedRoad(null)}
              >
                All ({onlineSites.length})
              </button>
              {roadways.map((road) => (
                <button
                  key={road}
                  type="button"
                  className={`camera-gallery-pill ${selectedRoad === road ? 'active' : ''}`}
                  aria-pressed={selectedRoad === road}
                  onClick={() => setSelectedRoad((prev) => (prev === road ? null : road))}
                >
                  {road} ({roadCounts.get(road) ?? 0})
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="camera-gallery-body">
          {filtered.length === 0 ? (
            <p className="camera-gallery-empty">
              {onlineSites.length === 0
                ? 'Loading traffic cameras…'
                : 'No online cameras match your filter.'}
            </p>
          ) : (
            <div className="camera-gallery-grid">
              {filtered.map(({ site, road, townName }) => {
                const cam = site.primary;
                const failed = failedIds.has(cam.id);
                const meta = [
                  road !== OTHER_ROAD ? road : null,
                  townName || null,
                  site.views.length > 1 ? `${site.views.length} views` : null,
                  cam.frozen ? '⚠️ Feed appears frozen' : null,
                ]
                  .filter(Boolean)
                  .join(' · ');

                return (
                  <button
                    key={cam.id}
                    type="button"
                    className="camera-gallery-card"
                    onClick={() => onSelectCamera(cam)}
                  >
                    <span className="camera-gallery-thumb">
                      {failed ? (
                        <span className="camera-gallery-thumb-fallback">
                          <VideoOff size={18} aria-hidden="true" />
                          <span>No image</span>
                        </span>
                      ) : (
                        <img
                          src={cameraSnapshotUrl(cam.id, cacheBust)}
                          alt={`Camera view from ${cam.name}`}
                          loading="lazy"
                          onError={() =>
                            setFailedIds((prev) => {
                              if (prev.has(cam.id)) return prev;
                              const next = new Set(prev);
                              next.add(cam.id);
                              return next;
                            })
                          }
                        />
                      )}
                    </span>
                    <span className="camera-gallery-card-text">
                      <span className="camera-gallery-card-name">{cam.name}</span>
                      {meta && <span className="camera-gallery-card-meta">{meta}</span>}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {offlineCount > 0 && (
            <p className="camera-gallery-footer-note">
              {offlineCount} camera {offlineCount === 1 ? 'location is' : 'locations are'} currently
              offline. Click any camera above to inspect its full view.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
