// Watchlist Module: owns storage selection (local vs cloud) and local-to-cloud migration
// behind a small Interface. Storage Adapters sit at the storage Seam.

export function createWatchlist({ local, cloud = null, isOnline = Boolean(cloud) }) {
  const isCloudActive = () => (typeof isOnline === 'function' ? isOnline() : Boolean(isOnline)) && Boolean(cloud);
  const store = () => (isCloudActive() ? cloud : local);

  return {
    load() {
      return store().load();
    },

    add(movie, ratings) {
      const entry = ratings ? { ...movie, ratings } : movie;
      return store().add(entry);
    },

    updateRatings(id, ratings) {
      return store().updateRatings(id, ratings);
    },

    updateNotes(id, notes) {
      return store().updateNotes(id, notes);
    },

    remove(id) {
      return store().remove(id);
    },

    async get(id) {
      const active = store();
      if (active.get) return active.get(id);
      const all = await active.load();
      return all.find((m) => m.id === id) || null;
    },

    async has(id) {
      const active = store();
      if (active.has) return active.has(id);
      const item = await this.get(id);
      return Boolean(item);
    },

    async migrateLocalToCloud() {
      if (!cloud || !local) return 0;
      const localMovies = await local.load();
      if (localMovies.length === 0) return 0;

      const existingIds = new Set(
        cloud.getIds ? await cloud.getIds() : (await cloud.load()).map((m) => m.id)
      );
      const toUpload = localMovies.filter((m) => !existingIds.has(m.id));
      if (toUpload.length === 0) return 0;

      if (cloud.addMany) {
        await cloud.addMany(toUpload);
      } else {
        for (const movie of toUpload) {
          await cloud.add(movie);
        }
      }
      return toUpload.length;
    },
  };
}
