// Finished reviews, kept so a game opens instantly the second time.
//
// Only Stockfish's raw results are stored. Grades, reasons and accuracy are worked out again from them when the
// game opens, so a cached review always reads the way the current version of ChessBot would explain it.
// Reviews live in IndexedDB, not storage.local: they are bulky, replaceable, and must never use up the room that
// practice data needs.

/** Raise this when the stored shape, or the searches behind it, change. Older entries are then ignored. */
export const REVIEW_CACHE_VERSION = 1;
export const MAX_CACHED_REVIEWS = 500;

const DB_NAME = "chessbot-reviews";
const STORE = "reviews";

const lastPosition = (positions) => positions?.at(-1)?.searchOptions;

/** The game itself, as moves: the same game ID with different moves is never the same review. */
function movesOf(positions) {
  const options = lastPosition(positions);
  return options ? `${options.initialFen}|${options.history.join(" ")}` : null;
}

/** A finished review as plain data, or null when it isn't complete. */
export function snapshotReview({ positions, comparisons, initialRoots, evals, depth, engine }) {
  const moves = movesOf(positions);
  if (!moves || positions.length < 2) return null;
  for (let ply = 1; ply < positions.length; ply++) if (!comparisons?.[ply]?.root || !evals?.[ply - 1]) return null;
  if (!evals[positions.length - 1]) return null;
  return {
    version: REVIEW_CACHE_VERSION, engine, depth, moves,
    comparisons: comparisons.slice(0, positions.length),
    initialRoots: initialRoots.slice(0, positions.length),
    evals: evals.slice(0, positions.length),
  };
}

/** True when a stored review is for this game, from this engine, and searched at least as deep as asked. */
export function snapshotFits(snapshot, { positions, depth, engine }) {
  if (!snapshot || snapshot.version !== REVIEW_CACHE_VERSION || snapshot.engine !== engine) return false;
  if (!(snapshot.depth >= depth) || snapshot.moves !== movesOf(positions)) return false;
  const { comparisons, evals, initialRoots } = snapshot;
  if (![comparisons, evals, initialRoots].every((list) => Array.isArray(list) && list.length === positions.length)) return false;
  for (let ply = 1; ply < positions.length; ply++) {
    // The played line must start with the move that was played: scoring reads the reply from it.
    const played = comparisons[ply]?.played?.pv?.[0];
    if (!comparisons[ply]?.root?.eval || !evals[ply - 1]?.eval || played !== positions[ply].move.uci) return false;
  }
  return true;
}

async function pipe(bytes, stream) {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
}

/** About a tenth of the plain JSON's size. */
export async function packSnapshot(snapshot) {
  return pipe(new TextEncoder().encode(JSON.stringify(snapshot)), new CompressionStream("gzip"));
}

export async function unpackSnapshot(bytes) {
  return JSON.parse(new TextDecoder().decode(await pipe(bytes, new DecompressionStream("gzip"))));
}

const settled = (request) => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

function finished(transaction) {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = transaction.onerror = () => reject(transaction.error);
  });
}

/**
 * The review cache. Every method treats a storage failure (private window, blocked or full storage) as a miss:
 * a review that can't be cached is still a review.
 */
export function createReviewCache({ indexedDB = globalThis.indexedDB, limit = MAX_CACHED_REVIEWS, now = () => Date.now() } = {}) {
  let opening = null;
  const open = () => {
    if (!indexedDB) return Promise.reject(new Error("IndexedDB is unavailable"));
    opening ??= new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: "key" }).createIndex("usedAt", "usedAt");
      request.onsuccess = () => {
        // Let another tab upgrade or delete the database instead of blocking it.
        request.result.onversionchange = () => { request.result.close(); opening = null; };
        resolve(request.result);
      };
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error("IndexedDB is blocked"));
    }).catch((error) => { opening = null; throw error; });
    return opening;
  };
  const attempt = async (label, fallback, task) => {
    try {
      return await task(await open());
    } catch (error) {
      console.warn(`ChessBot: review cache ${label} failed`, error);
      return fallback;
    }
  };

  return {
    /** The stored review for this game, or null. Opening a review keeps it from being pruned. */
    get(key, wanted) {
      return attempt("read", null, async (db) => {
        const record = await settled(db.transaction(STORE).objectStore(STORE).get(key));
        if (!record?.packed) return null;
        const snapshot = await unpackSnapshot(record.packed);
        if (!snapshotFits(snapshot, wanted)) return null;
        const write = db.transaction(STORE, "readwrite");
        write.objectStore(STORE).put({ ...record, usedAt: now() });
        await finished(write);
        return snapshot;
      });
    },

    /** Store a finished review, then drop the least recently opened ones past the limit. */
    put(key, snapshot) {
      if (!snapshot) return Promise.resolve(false);
      return attempt("write", false, async (db) => {
        // Compress before the transaction: an IndexedDB transaction closes itself while other work is awaited.
        const packed = await packSnapshot(snapshot);
        const write = db.transaction(STORE, "readwrite");
        const store = write.objectStore(STORE);
        store.put({ key, packed, usedAt: now() });
        const count = store.count();
        count.onsuccess = () => {
          let excess = count.result - limit;
          if (excess <= 0) return;
          const cursor = store.index("usedAt").openCursor();
          cursor.onsuccess = () => {
            if (!cursor.result || excess-- <= 0) return;
            cursor.result.delete();
            cursor.result.continue();
          };
        };
        await finished(write);
        return true;
      });
    },

    /** Forget every stored review. */
    clear() {
      return attempt("clear", false, async (db) => {
        const write = db.transaction(STORE, "readwrite");
        write.objectStore(STORE).clear();
        await finished(write);
        return true;
      });
    },
  };
}
