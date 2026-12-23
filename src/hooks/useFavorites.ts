import { useCallback, useEffect, useState } from 'react';
import {
  FAVORITES_STORAGE_KEY,
  parseFavorites,
  updateFavorites,
  type Favorite,
} from '../utils/favorites';

export function useFavorites() {
  const [favorites, setFavorites] = useState<Favorite[]>(() => {
    try {
      return parseFavorites(localStorage.getItem(FAVORITES_STORAGE_KEY));
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(favorites));
    } catch {
      // Private browsing or blocked storage: favorites still work for this session.
    }
  }, [favorites]);

  const toggleFavorite = useCallback((item: Favorite) => {
    setFavorites((previous) => updateFavorites(previous, item));
  }, []);

  return { favorites, toggleFavorite };
}
