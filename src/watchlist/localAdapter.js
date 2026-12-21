import {
  getAllMovies,
  addMovie,
  updateMovieRatings,
  updateMovie,
  removeMovie,
  isInWatchlist,
  getMovie,
} from '../api/db.js';

export function createLocalWatchlistAdapter() {
  return {
    load: () => getAllMovies(),
    add: (movie) => addMovie(movie),
    updateRatings: (id, ratings) => updateMovieRatings(id, ratings),
    updateNotes: (id, notes) => updateMovie(id, { notes }),
    remove: (id) => removeMovie(id),
    get: (id) => getMovie(id),
    has: (id) => isInWatchlist(id),
  };
}
