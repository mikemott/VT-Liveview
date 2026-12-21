/**
 * "Right now" (utils/rightNow.ts): serious things in layers that are off.
 * On phones a single line in the bottom sheet's header (the most serious item,
 * plus a count that opens the full list); elsewhere a button like "Check a
 * road" that starts collapsed and opens to the list.
 */
import { useState } from 'react';
import { AlertTriangle, ChevronDown, ChevronRight } from 'lucide-react';
import type { RightNowItem } from '../utils/rightNow';
import './RightNow.css';

interface RightNowProps {
  items: RightNowItem[];
  onOpen: (item: RightNowItem) => void;
  /** Phone sheet header: one line; `onShowAll` opens the full list */
  compact?: boolean;
  onShowAll?: () => void;
}

export default function RightNow({ items, onOpen, compact = false, onShowAll }: RightNowProps) {
  const [open, setOpen] = useState(false);
  const [first, ...rest] = items;
  if (!first) return null;

  if (compact) {
    return (
      <div className="right-now right-now--compact" role="group" aria-label="Right now">
        <button
          type="button"
          className="right-now-item"
          onClick={() => onOpen(first)}
          title={`${first.title}: ${first.detail}`}
        >
          <AlertTriangle size={14} strokeWidth={2.5} aria-hidden="true" />
          <span className="right-now-text">
            <span className="right-now-detail">{first.detail}</span>
            <span className="right-now-title">{first.title}</span>
          </span>
        </button>
        {rest.length > 0 && onShowAll && (
          <button
            type="button"
            className="right-now-more"
            onClick={onShowAll}
            aria-label={`${rest.length} more right now`}
          >
            +{rest.length}
          </button>
        )}
      </div>
    );
  }

  return (
    <section className="right-now check-road" aria-label="Right now">
      <button
        type="button"
        className="check-road-button right-now-toggle"
        aria-expanded={open}
        aria-controls="right-now-list"
        onClick={() => setOpen(!open)}
      >
        <AlertTriangle size={16} aria-hidden="true" className="right-now-toggle-icon" />
        <span>Right now</span>
        <span className="right-now-count">{items.length}</span>
        {open ? (
          <ChevronDown size={16} aria-hidden="true" className="right-now-toggle-chevron" />
        ) : (
          <ChevronRight size={16} aria-hidden="true" className="right-now-toggle-chevron" />
        )}
      </button>
      <ul className="right-now-list" id="right-now-list" hidden={!open}>
        {items.map((item) => (
          <li key={item.key}>
            <button type="button" className="right-now-item" onClick={() => onOpen(item)}>
              <AlertTriangle size={14} strokeWidth={2.5} aria-hidden="true" />
              <span className="right-now-text">
                <span className="right-now-detail">{item.detail}</span>
                <span className="right-now-title">{item.title}</span>
              </span>
              <ChevronRight size={14} aria-hidden="true" className="right-now-chevron" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
