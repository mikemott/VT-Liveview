import { findDrivePlace } from '../data/drivePlaces';
import type { DetailPanelContent } from '../types';
import type { SearchItem } from './search';

export type Favorite =
  | { kind: 'drive'; fromId: string; toId: string; name: string }
  | { kind: 'camera' | 'town'; id: string; name: string };

export const FAVORITES_STORAGE_KEY = 'vt-liveview-favorites-v1';

export function favoriteKey(item: Favorite): string {
  return item.kind === 'drive'
    ? JSON.stringify([item.kind, item.fromId, item.toId])
    : JSON.stringify([item.kind, item.id]);
}

/** Only persist named places, not arbitrary pins or a person's current location. */
export function favoriteForContent(
  content: DetailPanelContent,
  searchItems: readonly SearchItem[],
): Favorite | null {
  if (content?.type === 'drive' && content.from && content.to) {
    if (content.from.isUserLocation || content.to.isUserLocation) return null;
    const from = findDrivePlace(content.from.id);
    const to = findDrivePlace(content.to.id);
    if (!from || !to || from.id === to.id) return null;
    return {
      kind: 'drive',
      fromId: from.id,
      toId: to.id,
      name: `${from.name} → ${to.name}`,
    };
  }
  if (content?.type === 'camera') {
    return {
      kind: 'camera',
      id: `camera:${content.data.id}`,
      name: content.data.name,
    };
  }
  if (content?.type === 'location') {
    const town = searchItems.find(
      (item) =>
        item.kind === 'town' &&
        item.lat === content.coordinates.lat &&
        item.lng === content.coordinates.lng,
    );
    if (town) return { kind: 'town', id: town.id, name: town.name };
  }
  return null;
}

function isFavorite(value: unknown): value is Favorite {
  if (!value || typeof value !== 'object') return false;
  const item = value as Record<string, unknown>;
  if (typeof item.name !== 'string' || !item.name.trim()) return false;
  if (item.kind === 'drive') {
    return (
      typeof item.fromId === 'string' &&
      typeof item.toId === 'string' &&
      item.fromId !== item.toId &&
      !!findDrivePlace(item.fromId) &&
      !!findDrivePlace(item.toId)
    );
  }
  return (
    (item.kind === 'camera' || item.kind === 'town') &&
    typeof item.id === 'string' &&
    item.id.startsWith(`${item.kind}:`) &&
    item.id.length > item.kind.length + 1
  );
}

export function parseFavorites(raw: string | null): Favorite[] {
  try {
    const parsed: unknown = JSON.parse(raw ?? '[]');
    if (!Array.isArray(parsed)) return [];
    const unique = new Map<string, Favorite>();
    for (const item of parsed) {
      if (isFavorite(item)) unique.set(favoriteKey(item), item);
    }
    return [...unique.values()];
  } catch {
    return [];
  }
}

export function updateFavorites(favorites: Favorite[], item: Favorite): Favorite[] {
  const key = favoriteKey(item);
  return favorites.some((favorite) => favoriteKey(favorite) === key)
    ? favorites.filter((favorite) => favoriteKey(favorite) !== key)
    : [...favorites, item];
}
