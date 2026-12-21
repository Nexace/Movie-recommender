import test from 'node:test';
import assert from 'node:assert/strict';
import { createRecommendations } from '../src/recommendations/recommendations.js';
import { normalize } from '../src/api/tmdb.js';

function makeMovie(id, overrides = {}) {
  return normalize(
    {
      id,
      title: `Movie ${id}`,
      poster_path: `/poster-${id}.jpg`,
      release_date: '2022-06-01',
      original_language: 'en',
      vote_average: 7.8,
      vote_count: 1500,
      popularity: 50,
      genre_ids: [878, 53],
      ...overrides,
    },
    'movie'
  );
}

function makeTv(id, overrides = {}) {
  return normalize(
    {
      id,
      name: `Show ${id}`,
      poster_path: `/tv-${id}.jpg`,
      first_air_date: '2021-04-01',
      original_language: 'en',
      vote_average: 8.2,
      vote_count: 900,
      popularity: 60,
      genre_ids: [10765, 9648],
      ...overrides,
    },
    'tv'
  );
}

test('fromQuiz ranks best genre/era/language fits first, dedupes, and filters missing posters', async () => {
  const bestFit = makeMovie(1, { genre_ids: [878, 53], vote_average: 8.6, vote_count: 5000, release_date: '2023-05-01' });
  const offGenre = makeMovie(2, { genre_ids: [35], vote_average: 7.0, vote_count: 400, release_date: '2023-05-01' });
  const noPoster = makeMovie(3, { poster_path: null, genre_ids: [878] });
  const wrongEra = makeMovie(4, { genre_ids: [878], release_date: '1985-05-01' });

  const catalog = {
    async discover(mediaType, params) {
      assert.equal(mediaType, 'movie');
      // Only return wrongEra once era filter is relaxed.
      if (!params['primary_release_date.gte']) return [bestFit, wrongEra];
      return [offGenre, bestFit, noPoster, wrongEra];
    },
    async getRuntime() { return 110; },
    async getDetails() { return null; },
  };

  const recs = createRecommendations(catalog);
  const { primary, secondary } = await recs.fromQuiz(
    { format: 'movie', genre: ['scifi'], vibe: ['mindbending'], era: ['recent'], language: ['en'] },
    { primaryCount: 2, secondaryCount: 2 }
  );

  // noPoster must be excluded, bestFit must rank #1, and primary/secondary must not overlap.
  const all = [...primary, ...secondary];
  assert.equal(all.some((m) => m.id === 3), false);
  assert.equal(primary[0].id, 1);
  assert.ok(primary[0].match > offGenre.match || primary[0].match >= 80);
  const keys = all.map((m) => m.key);
  assert.equal(new Set(keys).size, keys.length);
});

test('fromQuiz interleaves movies and TV when format is either and checks short film runtimes', async () => {
  const movies = [makeMovie(10, { genre_ids: [28] }), makeMovie(11, { genre_ids: [28] })];
  const shows = [makeTv(10, { genre_ids: [10759] }), makeTv(11, { genre_ids: [10759] })];

  const catalog = {
    async discover(mediaType) {
      return mediaType === 'tv' ? shows : movies;
    },
    async getRuntime(id) {
      return id === 10 ? 25 : 95;
    },
    async getDetails() { return null; },
  };

  const recs = createRecommendations(catalog);

  // format: 'either' should alternate movie and tv (even with colliding numeric IDs).
  const either = await recs.fromQuiz({ format: 'either', genre: ['action'] });
  assert.deepEqual(
    either.primary.map((m) => m.key),
    ['movie:10', 'tv:10', 'movie:11', 'tv:11']
  );

  // format: 'short' must drop titles longer than 45 minutes.
  const shorts = await recs.fromQuiz({ format: 'short', genre: ['action'] });
  assert.deepEqual(shorts.primary.map((m) => m.id), [10]);
  assert.equal(shorts.primary[0].runtime, 25);
});

test('fromWatchlist returns empty result for empty watchlist', async () => {
  let called = false;
  const recs = createRecommendations({
    async discover() { called = true; return []; },
    async getDetails() { called = true; return null; },
    async getRuntime() { called = true; return null; },
  });

  const res = await recs.fromWatchlist([]);
  assert.deepEqual(res, { similar: [], tagBased: [], likedGenres: [] });
  assert.equal(called, false);
});

test('fromWatchlist computes taste weights, excludes owned and disliked genres, and dedupes similar vs tagBased', async () => {
  const watchlist = [
    { id: 1, media_type: 'movie', title: 'Fav Sci-Fi 1', genres: [{ id: 878 }], ratings: { overall: 9 } },
    { id: 2, media_type: 'movie', title: 'Fav Sci-Fi 2', genres: [{ id: 878 }, { id: 53 }], ratings: { overall: 8 } },
    { id: 3, media_type: 'movie', title: 'Hated Horror', genres: [{ id: 27 }], ratings: { overall: 1 } },
  ];

  const agreedRec = makeMovie(100, { genre_ids: [878], vote_average: 8.0 });
  const singleRec = makeMovie(101, { genre_ids: [878], vote_average: 8.5 });
  const horrorRec = makeMovie(102, { genre_ids: [27], vote_average: 9.0 });
  const ownedRec = makeMovie(2, { genre_ids: [878], vote_average: 9.0 });
  const discoveredNew = makeMovie(200, { genre_ids: [878, 53], vote_average: 8.1 });

  const seenDiscoverParams = [];
  const catalog = {
    async getDetails(id) {
      if (id === 1) return { recommendations: [agreedRec, horrorRec, ownedRec] };
      if (id === 2) return { recommendations: [agreedRec, singleRec] };
      return { recommendations: [] };
    },
    async discover(mediaType, params) {
      seenDiscoverParams.push({ mediaType, params });
      return [ownedRec, agreedRec, discoveredNew];
    },
    async getRuntime() { return null; },
  };

  const recs = createRecommendations(catalog);
  const { similar, tagBased, likedGenres } = await recs.fromWatchlist(watchlist);

  // agreedRec appears in both favourites, so it outranks singleRec; ownedRec and horrorRec are filtered out.
  assert.deepEqual(similar.map((m) => m.id), [100, 101]);
  // tagBased excludes owned (2) and already-shown similar (100).
  assert.deepEqual(tagBased.map((m) => m.id), [200]);
  assert.deepEqual(likedGenres, ['Sci-Fi', 'Thriller']);
  // Disliked genre (27 Horror) passed to discover via without_genres.
  assert.ok(seenDiscoverParams.every((c) => c.params.without_genres === '27'));
});

test('recommendations propagate catalog adapter errors', async () => {
  const failingCatalog = {
    async discover() { throw new Error('TMDB unreachable'); },
    async getDetails() { throw new Error('TMDB details failed'); },
    async getRuntime() { throw new Error('TMDB runtime failed'); },
  };

  const recs = createRecommendations(failingCatalog);
  await assert.rejects(() => recs.fromQuiz({ format: 'movie', genre: ['action'] }), /TMDB unreachable/);
  await assert.rejects(
    () => recs.fromWatchlist([{ id: 1, media_type: 'movie', genres: [{ id: 28 }], ratings: { overall: 8 } }]),
    /TMDB details failed/
  );
});
