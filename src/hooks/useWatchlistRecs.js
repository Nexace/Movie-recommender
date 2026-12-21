import { useState, useEffect, useRef } from 'react';
import { itemKey } from '../api/tmdb.js';
import { createRecommendations } from '../recommendations/recommendations.js';
import { tmdbCatalogAdapter } from '../recommendations/tmdbAdapter.js';

const recommendations = createRecommendations(tmdbCatalogAdapter);

// Recommendations from the watchlist, refreshed whenever titles or ratings change.
export function useWatchlistRecs(watchlistMovies) {
  const [recs, setRecs] = useState({ similar: [], tagBased: [], likedGenres: [] });
  const [loading, setLoading] = useState(false);
  const latest = useRef(watchlistMovies);
  latest.current = watchlistMovies;

  const signature = watchlistMovies.map((m) => `${itemKey(m)}=${m.ratings?.overall ?? ''}`).join('|');

  useEffect(() => {
    if (!signature) {
      setRecs({ similar: [], tagBased: [], likedGenres: [] });
      setLoading(false);
      return;
    }
    let cancelled = false;
    // Wait for a pause so rating several titles in a row triggers one refresh.
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const next = await recommendations.fromWatchlist(latest.current);
        if (!cancelled) setRecs(next);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 500);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [signature]);

  return { ...recs, loading };
}
