import { useState, useCallback, useEffect, useMemo } from 'react';
import { supabase } from '../api/supabase.js';
import { useAuth } from '../contexts/AuthContext';
import { createWatchlist } from '../watchlist/watchlist.js';
import { createLocalWatchlistAdapter } from '../watchlist/localAdapter.js';
import { createCloudWatchlistAdapter } from '../watchlist/cloudAdapter.js';

export function useWatchlist() {
  const { user } = useAuth();
  const [movies, setMovies] = useState([]);
  const [loading, setLoading] = useState(true);

  const online = !!supabase && !!user;

  const watchlist = useMemo(
    () => createWatchlist({
      local: createLocalWatchlistAdapter(),
      cloud: online ? createCloudWatchlistAdapter(user.id) : null,
      isOnline: online,
    }),
    [online, user]
  );

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const all = await watchlist.load();
      setMovies(all);
    } finally {
      setLoading(false);
    }
  }, [watchlist]);

  useEffect(() => { refresh(); }, [refresh]);

  const addMovie = useCallback(async (movie, ratings) => {
    const entry = await watchlist.add(movie, ratings);
    setMovies((prev) => [entry, ...prev]);
    return entry;
  }, [watchlist]);

  const updateRatings = useCallback(async (id, ratings) => {
    const updated = await watchlist.updateRatings(id, ratings);
    setMovies((prev) => prev.map((m) => (m.id === id ? (updated ?? { ...m, ratings }) : m)));
  }, [watchlist]);

  const updateNotes = useCallback(async (id, notes) => {
    const updated = await watchlist.updateNotes(id, notes);
    setMovies((prev) => prev.map((m) => (m.id === id ? (updated ?? { ...m, notes }) : m)));
  }, [watchlist]);

  const removeMovie = useCallback(async (id) => {
    await watchlist.remove(id);
    setMovies((prev) => prev.filter((m) => m.id !== id));
  }, [watchlist]);

  const isInWatchlist = useCallback(async (id) => {
    if (movies.some((m) => m.id === id)) return true;
    return watchlist.has(id);
  }, [movies, watchlist]);

  const getMovie = useCallback(async (id) => {
    const local = movies.find((m) => m.id === id);
    if (local) return local;
    return watchlist.get(id);
  }, [movies, watchlist]);

  return { movies, loading, refresh, addMovie, updateRatings, updateNotes, removeMovie, isInWatchlist, getMovie };
}
