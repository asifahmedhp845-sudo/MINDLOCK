/**
 * MINDLOCK-V1 : js/storage.js
 * Saves and loads game progress. No DOM rendering and no Three.js.
 *
 * SAVE SCHEMA (LocalStorage key "mindlock_save_v1")
 * {
 *   version: 1,
 *   completedPuzzles: string[],   // "puzzle-01" to "puzzle-10"
 *   unlockedRooms: string[],      // "room1", "room2", "room3"
 *   currentRoom: string,          // always one of unlockedRooms
 *   puzzleStates: { [puzzleId]: object },  // partial progress, JSON data only
 *   hintsUsed: { [puzzleId]: 1 | 2 | 3 },  // highest hint stage revealed
 *   playTimeSeconds: number,
 *   updatedAt: number | null      // ms timestamp; null means never saved
 * }
 *
 * ROOMS AND PUZZLES (puzzles.js must use these IDs)
 *   room1: puzzle-01, puzzle-02, puzzle-03
 *   room2: puzzle-04, puzzle-05, puzzle-06, puzzle-07
 *   room3: puzzle-08, puzzle-09, puzzle-10
 *
 * unlockedRooms is derived from completedPuzzles, so the two cannot disagree.
 *
 * USAGE
 *   loadProgress() returns a fresh copy. Change it, then pass the whole
 *   object to saveProgress(). Do not call the loading or "is..." functions
 *   every frame, because each call reads LocalStorage.
 */

const STORAGE_KEY = 'mindlock_save_v1';
const BACKUP_KEY = 'mindlock_save_v1_backup';
const SAVE_VERSION = 1;
const MAX_HINT_STAGE = 3;
const MAX_STATE_LENGTH = 10000;

const ROOM_PUZZLES = Object.freeze({
  room1: Object.freeze(['puzzle-01', 'puzzle-02', 'puzzle-03']),
  room2: Object.freeze(['puzzle-04', 'puzzle-05', 'puzzle-06', 'puzzle-07']),
  room3: Object.freeze(['puzzle-08', 'puzzle-09', 'puzzle-10'])
});

const ROOM_IDS = Object.freeze(Object.keys(ROOM_PUZZLES));
const PUZZLE_IDS = Object.freeze(ROOM_IDS.flatMap((roomId) => ROOM_PUZZLES[roomId]));

// Holds progress that could not be written, so the current session keeps it.
let sessionProgress = null;

/* ---------- Validation helpers ---------- */

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function hasOwn(object, key) {
  return Object.prototype.hasOwnProperty.call(object, key);
}

/** A room is open only when every earlier room is fully solved. */
function getUnlockedRooms(completedPuzzles) {
  const unlocked = [ROOM_IDS[0]];

  for (let index = 1; index < ROOM_IDS.length; index += 1) {
    const previousRoom = ROOM_IDS[index - 1];
    const solved = ROOM_PUZZLES[previousRoom].every((id) => completedPuzzles.includes(id));
    if (!solved) break;
    unlocked.push(ROOM_IDS[index]);
  }

  return unlocked;
}

function sanitizePuzzleStates(states) {
  const clean = {};
  if (!isPlainObject(states)) return clean;

  for (const id of PUZZLE_IDS) {
    if (!hasOwn(states, id) || !isPlainObject(states[id])) continue;

    try {
      const json = JSON.stringify(states[id]);
      if (json.length > MAX_STATE_LENGTH) continue;
      const copy = JSON.parse(json);
      if (isPlainObject(copy)) clean[id] = copy;
    } catch {
      console.warn(`MINDLOCK: skipped unreadable state for ${id}.`);
    }
  }

  return clean;
}

function sanitizeHints(hints) {
  const clean = {};
  if (!isPlainObject(hints)) return clean;

  for (const id of PUZZLE_IDS) {
    if (hasOwn(hints, id) && Number.isInteger(hints[id]) && hints[id] > 0) {
      clean[id] = Math.min(hints[id], MAX_HINT_STAGE);
    }
  }

  return clean;
}

/** Builds a complete, safe progress object from any plain object. */
function normalizeProgress(data) {
  const stored = Array.isArray(data.completedPuzzles) ? data.completedPuzzles : [];
  const completedPuzzles = PUZZLE_IDS.filter((id) => stored.includes(id));
  const unlockedRooms = getUnlockedRooms(completedPuzzles);
  const { playTimeSeconds, updatedAt } = data;

  return {
    version: SAVE_VERSION,
    completedPuzzles,
    unlockedRooms,
    currentRoom: unlockedRooms.includes(data.currentRoom)
      ? data.currentRoom
      : unlockedRooms[unlockedRooms.length - 1],
    puzzleStates: sanitizePuzzleStates(data.puzzleStates),
    hintsUsed: sanitizeHints(data.hintsUsed),
    playTimeSeconds: Number.isFinite(playTimeSeconds) && playTimeSeconds > 0
      ? Math.floor(playTimeSeconds)
      : 0,
    updatedAt: Number.isFinite(updatedAt) && updatedAt > 0 ? updatedAt : null
  };
}

/* ---------- LocalStorage access ---------- */

/** Some privacy modes throw as soon as localStorage is accessed. */
function getStorage() {
  try {
    return globalThis.localStorage || null;
  } catch {
    return null;
  }
}

/**
 * Reads and classifies the stored value.
 * status: "ok" | "empty" | "corrupt" | "newer" | "unavailable"
 */
function readStored() {
  const storage = getStorage();
  if (!storage) return { status: 'unavailable' };

  let raw;
  try {
    raw = storage.getItem(STORAGE_KEY);
  } catch {
    return { status: 'unavailable' };
  }

  if (raw === null) return { status: 'empty' };

  try {
    const data = JSON.parse(raw);
    if (isPlainObject(data)) {
      if (Number.isInteger(data.version) && data.version > SAVE_VERSION) {
        return { status: 'newer', raw };
      }
      if (data.version === SAVE_VERSION && Array.isArray(data.completedPuzzles)) {
        return { status: 'ok', raw, data };
      }
    }
  } catch {
    // Invalid JSON is reported as corrupt below.
  }

  return { status: 'corrupt', raw };
}

function writeStored(progress) {
  const storage = getStorage();
  if (!storage) return false;

  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(progress));
    return true;
  } catch (error) {
    console.warn('MINDLOCK: progress could not be saved.', error);
    return false;
  }
}

/* ---------- Public API ---------- */

/** @returns {object} A new progress object in the initial state. */
export function getDefaultProgress() {
  return normalizeProgress({});
}

/**
 * Never writes or deletes anything.
 * @returns {object} Saved progress, or default progress if none is usable.
 */
export function loadProgress() {
  if (sessionProgress) return normalizeProgress(sessionProgress);

  const stored = readStored();
  if (stored.status === 'ok') return normalizeProgress(stored.data);

  if (stored.status === 'corrupt' || stored.status === 'newer') {
    console.warn(`MINDLOCK: the stored save is ${stored.status}. Using a new game.`);
  }

  return getDefaultProgress();
}

/**
 * Saves a complete progress object.
 * A damaged save is backed up before it is replaced. A save from a newer
 * game version is never overwritten.
 * @param {object} progress
 * @returns {boolean} True only if the data reached LocalStorage.
 */
export function saveProgress(progress) {
  // Reject partial objects, which would otherwise wipe solved puzzles.
  if (!isPlainObject(progress) || !Array.isArray(progress.completedPuzzles)) {
    console.warn('MINDLOCK: saveProgress needs a complete progress object.');
    return false;
  }

  const clean = normalizeProgress(progress);
  clean.updatedAt = Date.now();

  const stored = readStored();
  let canWrite = stored.status !== 'newer' && stored.status !== 'unavailable';

  if (stored.status === 'corrupt') {
    try {
      getStorage().setItem(BACKUP_KEY, stored.raw);
    } catch {
      canWrite = false;
    }
  }

  const saved = canWrite && writeStored(clean);
  sessionProgress = saved ? null : clean;
  return saved;
}

/**
 * Erases progress. Call only after the player has confirmed.
 * @returns {{success: boolean, progress: object}} "success" is false if the
 *   reset applies to this session only.
 */
export function resetProgress() {
  const progress = getDefaultProgress();
  const success = writeStored(progress);
  sessionProgress = success ? null : progress;
  return { success, progress: normalizeProgress(progress) };
}

/** @param {string} roomId @returns {boolean} */
export function isRoomUnlocked(roomId) {
  return loadProgress().unlockedRooms.includes(roomId);
}

/** @param {string} puzzleId @returns {boolean} */
export function isPuzzleCompleted(puzzleId) {
  return loadProgress().completedPuzzles.includes(puzzleId);
}
