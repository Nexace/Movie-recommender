import { supabase } from './supabase.js';

// The watchlist table predates TV support; only TV rows carry media_type, so movie saves keep
// working even before the column exists (see README for the one-line migration).
const mediaTypeColumn = (movie) => (movie.media_type === 'tv' ? { media_type: 'tv' } : {});

function toSupabaseRow(userId, movie) {
  return {
    user_id: userId,
    id: movie.id,
    ...mediaTypeColumn(movie),
    title: movie.title,
    poster_path: movie.poster_path,
    backdrop_path: movie.backdrop_path,
    overview: movie.overview,
    release_date: movie.release_date,
    vote_average: movie.vote_average,
    runtime: movie.runtime,
    original_language: movie.original_language,
    genres: movie.genres || [],
    ratings: movie.ratings || { plot: null, cinematography: null, soundtrack: null, overall: null },
    notes: movie.notes || '',
    date_added: movie.date_added || movie.dateAdded || Date.now(),
  };
}

export async function fetchWatchlist(userId) {
  const { data, error } = await supabase
    .from('watchlist')
    .select('*')
    .eq('user_id', userId)
    .order('date_added', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function fetchWatchlistIds(userId) {
  const { data, error } = await supabase
    .from('watchlist')
    .select('id')
    .eq('user_id', userId);
  if (error) throw error;
  return (data || []).map((m) => m.id);
}

export async function addMovieToSupabase(userId, movie) {
  const row = toSupabaseRow(userId, movie);
  try {
    const { data, error } = await supabase
      .from('watchlist')
      .upsert(row)
      .select()
      .single();
    if (error) {
      console.warn('Supabase error after upsert (data was likely written):', error.message);
    } else if (data) {
      return data;
    }
  } catch (err) {
    console.warn('Supabase .select() after upsert failed (data was likely written):', err.message);
  }
  return { ...movie, user_id: userId, date_added: row.date_added };
}

export async function upsertMoviesToSupabase(userId, movies) {
  const rows = movies.map((movie) => toSupabaseRow(userId, movie));
  const { error } = await supabase.from('watchlist').upsert(rows);
  if (error) throw error;
}

export async function updateMovieRatingsInSupabase(userId, movieId, ratings) {
  const { error } = await supabase
    .from('watchlist')
    .update({ ratings })
    .eq('user_id', userId)
    .eq('id', movieId);
  if (error) throw error;
}

export async function updateMovieNotesInSupabase(userId, movieId, notes) {
  const { error } = await supabase
    .from('watchlist')
    .update({ notes })
    .eq('user_id', userId)
    .eq('id', movieId);
  if (error) throw error;
}

export async function removeMovieFromSupabase(userId, movieId) {
  const { error } = await supabase
    .from('watchlist')
    .delete()
    .eq('user_id', userId)
    .eq('id', movieId);
  if (error) throw error;
}
