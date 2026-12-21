import {
  fetchWatchlist,
  fetchWatchlistIds,
  addMovieToSupabase,
  upsertMoviesToSupabase,
  updateMovieRatingsInSupabase,
  updateMovieNotesInSupabase,
  removeMovieFromSupabase,
} from '../api/supabaseWatchlist.js';

export function createCloudWatchlistAdapter(userId) {
  return {
    load: () => fetchWatchlist(userId),
    getIds: () => fetchWatchlistIds(userId),
    add: (movie) => addMovieToSupabase(userId, movie),
    addMany: (movies) => upsertMoviesToSupabase(userId, movies),
    updateRatings: (id, ratings) => updateMovieRatingsInSupabase(userId, id, ratings),
    updateNotes: (id, notes) => updateMovieNotesInSupabase(userId, id, notes),
    remove: (id) => removeMovieFromSupabase(userId, id),
  };
}
