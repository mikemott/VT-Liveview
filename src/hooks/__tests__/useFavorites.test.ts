import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { FAVORITES_STORAGE_KEY, type Favorite } from '../../utils/favorites';
import { useFavorites } from '../useFavorites';

afterEach(() => localStorage.removeItem(FAVORITES_STORAGE_KEY));

describe('useFavorites', () => {
  it('remembers favorites after a remount and persists removal', () => {
    const favorite: Favorite = { kind: 'camera', id: 'camera:123', name: 'I-89' };
    const first = renderHook(() => useFavorites());
    act(() => first.result.current.toggleFavorite(favorite));
    expect(first.result.current.favorites).toEqual([favorite]);
    first.unmount();

    const second = renderHook(() => useFavorites());
    expect(second.result.current.favorites).toEqual([favorite]);
    act(() => second.result.current.toggleFavorite(favorite));
    expect(second.result.current.favorites).toEqual([]);
    expect(localStorage.getItem(FAVORITES_STORAGE_KEY)).toBe('[]');
  });
});
