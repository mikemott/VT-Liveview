/**
 * CorridorList - "Check a road": the corridors by kind, each with its status
 * right now, so the list itself answers "anything on my road?".
 */
import { ChevronRight } from 'lucide-react';
import { CORRIDOR_KIND_LABELS, type CorridorKind } from '../../data/corridors';
import type { DetailPanelContent } from '../../types/detailPanel';
import type { CorridorReport } from '../../utils/corridors';
import { DetailSource } from './DetailParts';
import { SOURCES } from '../../utils/sourceLinks';
import './DetailViews.css';
import './Corridor.css';

interface CorridorListProps {
  reports: CorridorReport[];
  onOpen?: ((content: DetailPanelContent) => void) | undefined;
  isDark: boolean;
}

const KINDS: CorridorKind[] = ['interstate', 'highway', 'pass'];
const TONE_LABEL = { bad: 'Problem reported', warn: 'Use caution', ok: 'Nothing reported' };

export default function CorridorList({ reports, onOpen, isDark }: CorridorListProps) {
  return (
    <div className={`detail-view corridor-list ${isDark ? 'dark' : ''}`}>
      <p className="detail-note corridor-intro">
        Pick a road to see what VTrans, 511 and the National Weather Service report along it.
      </p>
      {KINDS.map((kind) => {
        const group = reports.filter((r) => r.corridor.kind === kind);
        if (group.length === 0) return null;
        return (
          <section key={kind} className="detail-section" aria-label={CORRIDOR_KIND_LABELS[kind]}>
            <div className="section-label">{CORRIDOR_KIND_LABELS[kind]}</div>
            <ul className="corridor-items">
              {group.map((r) => (
                <li key={r.corridor.id}>
                  <button
                    type="button"
                    className={`corridor-item tone-${r.status.tone}`}
                    onClick={() => onOpen?.({ type: 'corridor', id: r.corridor.id })}
                    disabled={!onOpen}
                  >
                    <span className="corridor-route">{r.corridor.route}</span>
                    <span className="corridor-item-text">
                      <span className="corridor-item-name">{r.corridor.name}</span>
                      <span className="corridor-item-status">
                        <span className="corridor-dot" aria-hidden="true" />
                        <span className="sr-only">{TONE_LABEL[r.status.tone]}: </span>
                        <span className="corridor-item-headline">{r.status.headline}</span>
                      </span>
                    </span>
                    <ChevronRight size={16} aria-hidden="true" className="corridor-item-chevron" />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      <p className="detail-note corridor-page-link">
        <a href="/roads">All roads on one page</a>, handy to bookmark or share.
      </p>
      <DetailSource sources={[SOURCES.vtrans, SOURCES.newEngland511, SOURCES.nws]} />
    </div>
  );
}
