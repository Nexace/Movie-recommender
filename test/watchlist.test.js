import test from 'node:test';
import assert from 'node:assert/strict';
import { createWatchlist } from '../src/watchlist/watchlist.js';

function createFakeStore(initial = [], { withBatch = false, withDirectLookup = true } = {}) {
  const items = new Map(initial.map((m) => [m.id, structuredClone(m)]));
  let clock = 1000;
  const calls = [];

  const sorted = () => [...items.values()].sort((a, b) => (b.dateAdded ?? b.date_added ?? 0) - (a.dateAdded ?? a.date_added ?? 0));

  const adapter = {
    calls,
    async load() {
      calls.push('load');
      return sorted().map((m) => structuredClone(m));
    },
    async add(movie) {
      calls.push(['add', movie.id]);
      const entry = {
        ...structuredClone(movie),
        media_type: movie.media_type === 'tv' ? 'tv' : 'movie',
        ratings: { plot: null, cinematography: null, soundtrack: null, overall: null, ...(movie.ratings || {}) },
        notes: movie.notes || '',
        dateAdded: movie.dateAdded ?? movie.date_added ?? ++clock,
      };
      items.set(entry.id, entry);
      return structuredClone(entry);
    },
    async updateRatings(id, ratings) {
      calls.push(['updateRatings', id]);
      const existing = items.get(id);
      if (!existing) throw new Error('Movie not found');
      existing.ratings = { ...existing.ratings, ...ratings };
      return structuredClone(existing);
    },
    async updateNotes(id, notes) {
      calls.push(['updateNotes', id]);
      const existing = items.get(id);
      if (!existing) throw new Error('Movie not found');
      existing.notes = notes;
      return structuredClone(existing);
    },
    async remove(id) {
      calls.push(['remove', id]);
      items.delete(id);
      return true;
    },
  };

  if (withDirectLookup) {
    adapter.get = async (id) => {
      calls.push(['get', id]);
      const found = items.get(id);
      return found ? structuredClone(found) : null;
    };
    adapter.has = async (id) => {
      calls.push(['has', id]);
      return items.has(id);
    };
  }

  if (withBatch) {
    adapter.getIds = async () => {
      calls.push('getIds');
      return [...items.keys()];
    };
    adapter.addMany = async (movies) => {
      calls.push(['addMany', movies.map((m) => m.id)]);
      for (const m of movies) await adapter.add(m);
    };
  }

  return adapter;
}

test('watchlist selects local adapter when offline and cloud adapter when online', async () => {
  const local = createFakeStore([{ id: 1, title: 'Local Movie', dateAdded: 100 }]);
  const cloud = createFakeStore([{ id: 2, title: 'Cloud Movie', dateAdded: 200 }], { withDirectLookup: false });

  const offlineWatchlist = createWatchlist({ local, cloud, isOnline: false });
  assert.deepEqual((await offlineWatchlist.load()).map((m) => m.id), [1]);

  const onlineWatchlist = createWatchlist({ local, cloud, isOnline: true });
  assert.deepEqual((await onlineWatchlist.load()).map((m) => m.id), [2]);

  // Falls back to local if cloud adapter is absent even when isOnline is true.
  const noCloudWatchlist = createWatchlist({ local, cloud: null, isOnline: true });
  assert.deepEqual((await noCloudWatchlist.load()).map((m) => m.id), [1]);
});

test('watchlist supports add, updateRatings, updateNotes, remove, get, has, and preserves TV media_type', async () => {
  const local = createFakeStore();
  const watchlist = createWatchlist({ local, isOnline: false });

  const addedMovie = await watchlist.add({ id: 10, title: 'Inception' }, { overall: 9 });
  assert.equal(addedMovie.ratings.overall, 9);
  assert.equal(addedMovie.media_type, 'movie');

  const addedShow = await watchlist.add({ id: 20, title: 'Dark', media_type: 'tv' });
  assert.equal(addedShow.media_type, 'tv');

  // Newest added appears first.
  const list = await watchlist.load();
  assert.deepEqual(list.map((m) => m.id), [20, 10]);

  const rated = await watchlist.updateRatings(10, { plot: 10, overall: 9.5 });
  assert.equal(rated.ratings.plot, 10);
  assert.equal(rated.ratings.overall, 9.5);

  const noted = await watchlist.updateNotes(20, 'Mind-bending German sci-fi');
  assert.equal(noted.notes, 'Mind-bending German sci-fi');

  assert.equal(await watchlist.has(20), true);
  assert.equal((await watchlist.get(20)).notes, 'Mind-bending German sci-fi');

  await watchlist.remove(10);
  assert.equal(await watchlist.has(10), false);
  assert.equal(await watchlist.get(10), null);
});

test('watchlist get and has work when adapter does not implement direct lookup', async () => {
  const cloud = createFakeStore([{ id: 42, title: 'Arrival', dateAdded: 500 }], { withDirectLookup: false });
  const watchlist = createWatchlist({ local: createFakeStore(), cloud, isOnline: true });

  assert.equal(await watchlist.has(42), true);
  assert.equal(await watchlist.has(999), false);
  assert.equal((await watchlist.get(42)).title, 'Arrival');
  assert.equal(await watchlist.get(999), null);
});

test('migrateLocalToCloud uploads only missing local items and preserves TV rows', async () => {
  const local = createFakeStore([
    { id: 1, title: 'Already In Cloud', dateAdded: 100 },
    { id: 2, title: 'Local Only Film', notes: 'Great', ratings: { overall: 8 }, dateAdded: 200 },
    { id: 3, title: 'Local Only Show', media_type: 'tv', dateAdded: 300 },
  ]);
  const cloud = createFakeStore([{ id: 1, title: 'Already In Cloud', dateAdded: 100 }], {
    withBatch: true,
    withDirectLookup: false,
  });

  const watchlist = createWatchlist({ local, cloud, isOnline: true });
  const migratedCount = await watchlist.migrateLocalToCloud();

  assert.equal(migratedCount, 2);
  const cloudItems = await cloud.load();
  assert.deepEqual(cloudItems.map((m) => m.id), [3, 2, 1]);
  assert.equal(cloudItems.find((m) => m.id === 3).media_type, 'tv');
  assert.equal(cloudItems.find((m) => m.id === 2).notes, 'Great');

  // Re-running migration is a no-op.
  assert.equal(await watchlist.migrateLocalToCloud(), 0);
});

test('migrateLocalToCloud returns 0 when cloud is absent or local is empty', async () => {
  const emptyLocal = createFakeStore();
  const cloud = createFakeStore();
  assert.equal(await createWatchlist({ local: emptyLocal, cloud, isOnline: true }).migrateLocalToCloud(), 0);
  assert.equal(await createWatchlist({ local: createFakeStore([{ id: 1, title: 'A' }]), cloud: null }).migrateLocalToCloud(), 0);
});

test('watchlist propagates storage adapter errors', async () => {
  const failingAdapter = {
    async load() { throw new Error('disk offline'); },
    async add() { throw new Error('write denied'); },
    async updateRatings() { throw new Error('Movie not found'); },
    async updateNotes() { throw new Error('Movie not found'); },
    async remove() { throw new Error('delete failed'); },
  };

  const watchlist = createWatchlist({ local: failingAdapter, cloud: failingAdapter, isOnline: false });
  await assert.rejects(() => watchlist.load(), /disk offline/);
  await assert.rejects(() => watchlist.add({ id: 1, title: 'X' }), /write denied/);
  await assert.rejects(() => watchlist.updateRatings(1, { overall: 8 }), /Movie not found/);
  await assert.rejects(() => watchlist.updateNotes(1, 'hi'), /Movie not found/);
  await assert.rejects(() => watchlist.remove(1), /delete failed/);
  await assert.rejects(() => watchlist.migrateLocalToCloud(), /disk offline/);
});
