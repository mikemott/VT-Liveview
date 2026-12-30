/**
 * DetailPanel - Unified sliding panel for displaying details
 * Replaces MapLibre popups with a consistent glassmorphic design
 */

import { lazy, Suspense, useEffect, useRef } from 'react';
import { Star, X } from 'lucide-react';
import type { DetailPanelContent } from '../types';
import ShareMenu from './ShareMenu';
import BottomSheet, { type SheetDetent } from './BottomSheet';
import { panelItemKey } from '../utils/panelItemKey';
import './DetailPanel.css';

// The views load as their own chunk so they stay out of the first download (VTL-95)
const loadDetailContent = () => import('./detail-views/DetailContent');
const DetailContent = lazy(loadDetailContent);

/** How long after mount to fetch the views in the background, so a first tap rarely waits */
const PRELOAD_DELAY_MS = 3000;

interface DetailPanelProps {
  content: DetailPanelContent;
  onClose: () => void;
  /** The link and share text for what the panel shows (VTL-70); no share button without it */
  getShare?: () => import('../utils/conditionsShare').ShareContent;
  /** Open another item in the panel (from "What's here?" alerts and nearby) */
  onNavigate?: (content: DetailPanelContent) => void;
  /** Open the in-app traffic camera gallery modal */
  onOpenCameraGallery?: () => void;
  isDark: boolean;
  favorite?: { saved: boolean; onToggle: () => void };
  /**
   * Phones: the card is a bottom sheet over the map instead of a full-screen
   * panel, opening at half height so the map stays in view above it
   */
  sheet?: {
    detent: SheetDetent;
    onDetentChange: (detent: SheetDetent) => void;
    /** The card's lowest height, so map controls can sit above it */
    onPeekHeight?: (px: number) => void;
  };
}

export default function DetailPanel({
  content,
  onClose,
  getShare,
  onNavigate,
  onOpenCameraGallery,
  isDark,
  favorite,
  sheet,
}: DetailPanelProps) {
  const isOpen = content !== null;
  const scrollRef = useRef<HTMLDivElement>(null);
  const itemKey = panelItemKey(content);

  // A new item starts at the top, not where the last one was scrolled to
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTop = 0;
    // As a phone sheet, the sheet's body is what scrolls
    const sheetBody = el.closest('.bottom-sheet-body');
    if (sheetBody) sheetBody.scrollTop = 0;
  }, [itemKey]);

  // Fetch the views once the page has settled
  useEffect(() => {
    const timer = setTimeout(() => {
      loadDetailContent().catch(() => {
        // A failed preload is retried by the lazy import when the panel opens
      });
    }, PRELOAD_DELAY_MS);
    return () => clearTimeout(timer);
  }, []);

  // Close on Escape key
  useEffect(() => {
    if (!isOpen) return;

    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, [isOpen, onClose]);

  // Prevent body scroll when the full-height panel is open
  useEffect(() => {
    if (isOpen && !sheet) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }

    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen, sheet]);

  const getTitle = (): string => {
    if (!content) return '';

    switch (content.type) {
      case 'alert':
        return 'Weather alert';
      case 'incident':
        return 'Traffic incident';
      case 'station':
        return 'Weather station';
      case 'camera':
        return 'Traffic camera';
      case 'seasonalRoad':
        return 'Seasonal road';
      case 'roadWeather':
        return 'Road weather';
      case 'highwaySign':
        return 'Highway message';
      case 'plow':
        return 'Plow truck';
      case 'drive':
        return 'Check a drive';
      case 'corridor':
        return 'Check a road';
      case 'airQuality':
        return 'Air quality';
      case 'river':
        return 'River level';
      case 'evCharger':
        return 'EV charger';
      case 'fireDanger':
        return 'Fire danger';
      case 'outageTown':
      case 'outageIncident':
        return 'Power outages';
      case 'ferry':
        return 'Ferry';
      case 'ski':
        return 'Ski area';
      case 'beach':
        return 'Beach';
      case 'creemee':
        return 'Creemee stand';
      case 'campground':
        return 'Campground';
      case 'campingArea':
        return 'Backcountry camping';
      case 'darkSky':
        return 'Stargazing';
      case 'nearMe':
        return 'Conditions near you';
      case 'location':
        return "What's here";
      default:
        return 'Details';
    }
  };

  const header = (
    <div className="detail-panel-header">
      <h2>{getTitle()}</h2>
      {favorite && (
        <button
          type="button"
          className="detail-panel-close detail-panel-favorite"
          aria-label={favorite.saved ? 'Remove from favorites' : 'Save to favorites'}
          aria-pressed={favorite.saved}
          title={favorite.saved ? 'Remove from favorites' : 'Save to favorites'}
          onClick={favorite.onToggle}
        >
          <Star size={20} fill={favorite.saved ? 'currentColor' : 'none'} aria-hidden="true" />
        </button>
      )}
      {/* Incidents aren't in the shareable URL yet, and a plow won't be where a link
          says by the time it's opened, so no share button for them */}
      {/* "Near me" isn't shared either: the map is centred on the person's location */}
      {getShare &&
        content?.type !== 'incident' &&
        content?.type !== 'plow' &&
        content?.type !== 'nearMe' &&
        !(
          content?.type === 'drive' &&
          (!content.from || !content.to || content.from.isUserLocation || content.to.isUserLocation)
        ) && (
          <ShareMenu
            getShare={getShare}
            isDark={isDark}
            variant="panel"
            label="Share a link to this"
          />
        )}
      <button className="detail-panel-close" onClick={onClose} aria-label="Close detail panel">
        <X size={20} />
      </button>
    </div>
  );

  const body = (
    <div className="detail-panel-content" ref={scrollRef}>
      {content && (
        <Suspense fallback={<div className="detail-panel-loading" aria-busy="true" />}>
          <DetailContent
            content={content}
            onNavigate={onNavigate}
            onOpenCameraGallery={onOpenCameraGallery}
            isDark={isDark}
          />
        </Suspense>
      )}
    </div>
  );

  // Phones: a sheet over the map; no backdrop, so the map stays in use
  if (sheet) {
    if (!isOpen) return null;
    return (
      <div className={`detail-panel detail-panel--sheet open ${isDark ? 'dark' : ''}`}>
        <BottomSheet
          label="Details"
          className="detail-sheet"
          detent={sheet.detent}
          onDetentChange={sheet.onDetentChange}
          isDark={isDark}
          header={header}
          {...(sheet.onPeekHeight ? { onPeekHeight: sheet.onPeekHeight } : {})}
        >
          {body}
        </BottomSheet>
      </div>
    );
  }

  return (
    <>
      {/* Backdrop overlay for mobile */}
      {isOpen && (
        <div
          className={`detail-panel-backdrop ${isOpen ? 'open' : ''}`}
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      {/* Detail panel */}
      <div className={`detail-panel ${isOpen ? 'open' : ''} ${isDark ? 'dark' : ''}`}>
        {header}
        {body}
      </div>
    </>
  );
}
