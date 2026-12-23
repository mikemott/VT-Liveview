import { Camera, ChevronDown, MapPin, Route, Star, X } from 'lucide-react';
import { favoriteKey, type Favorite } from '../utils/favorites';
import './FavoritesMenu.css';

interface FavoritesMenuProps {
  favorites: readonly Favorite[];
  onOpen: (favorite: Favorite) => void;
  onRemove: (favorite: Favorite) => void;
}

const GROUPS = [
  { kind: 'drive', label: 'Drives', Icon: Route },
  { kind: 'camera', label: 'Cameras', Icon: Camera },
  { kind: 'town', label: 'Towns', Icon: MapPin },
] as const;

export default function FavoritesMenu({ favorites, onOpen, onRemove }: FavoritesMenuProps) {
  return (
    <details className="favorites-menu">
      <summary>
        <Star size={16} aria-hidden="true" />
        <span>Favorites</span>
        {favorites.length > 0 && <span className="favorites-count">{favorites.length}</span>}
        <ChevronDown size={16} className="favorites-chevron" aria-hidden="true" />
      </summary>
      <div className="favorites-list">
        {favorites.length === 0 && (
          <p>Tap the star on a drive, camera or town to save it for next time.</p>
        )}
        {GROUPS.map(({ kind, label, Icon }) => {
          const items = favorites.filter((favorite) => favorite.kind === kind);
          if (!items.length) return null;
          return (
            <div className="favorites-group" key={kind}>
              <h3>{label}</h3>
              {items.map((item) => (
                <div className="favorites-item" key={favoriteKey(item)}>
                  <button type="button" onClick={() => onOpen(item)} className="favorites-open">
                    <Icon size={16} aria-hidden="true" />
                    <span>{item.name}</span>
                  </button>
                  <button
                    type="button"
                    className="favorites-remove"
                    aria-label={`Remove ${item.name} from favorites`}
                    onClick={() => onRemove(item)}
                  >
                    <X size={16} aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </details>
  );
}
