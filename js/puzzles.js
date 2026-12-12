/**
 * MINDLOCK-V1 : js/puzzles.js
 * Data-driven puzzle engine. No DOM access and no Three.js.
 *
 * ==========================================================================
 * OBJECT CONTRACT FOR scene.js
 * Create each object with exactly this ID, pass it to interact(), and draw
 * what is described. "Flags" come from getSceneState().puzzles[puzzleId].
 *
 * ROOM 1 (room1): The First Room
 *  puzzle-01
 *   p1-photograph    Framed photo of the side table.
 *   p1-candles       Three candles: two lit, one unlit.
 *   p1-hourglass     Hourglass with all sand in the lower bulb.
 *   p1-book          Closed book.
 *   p1-cup-key       Cup with a key on its RIGHT (the photo shows it LEFT).
 *  puzzle-02
 *   p2-plaque        Wall plaque.
 *   p2-owl           Owl statue on a coffer.
 *   p2-stag          Stag statue on a coffer.
 *   p2-raven         Raven statue on a coffer.
 *  puzzle-03
 *   p3-mural         3x3 tile wall. Each tile is a shape with 1-3 lines:
 *                    circle1, triangle2, square3 /
 *                    triangle3, square1, circle2 /
 *                    square2, circle3, (empty)
 *   p3-inscription   Stone inscription.
 *
 * ROOM 2 (room2): False Reality
 *  puzzle-04
 *   p4-plaque             Brass plaque.
 *   p4-portrait-scholar   Portrait.
 *   p4-portrait-warden    Portrait.
 *   p4-covered-frame      Cloth-covered frame. Flag "uncovered": show a mirror.
 *  puzzle-05
 *   p5-plaque        Plaque.
 *   p5-mark-above    Floor mark; its screen shows a CIRCLE.
 *   p5-mark-front    Floor mark; its screen shows a SQUARE.
 *   p5-mark-side     Floor mark; its screen shows a TRIANGLE.
 *  puzzle-06
 *   p6-note-a, p6-note-b, p6-note-c    Three separate paper notes.
 *   p6-lever-seed, p6-lever-rain,
 *   p6-lever-tree, p6-lever-fire       Levers marked with those pictures.
 *                    Flag "pressed": array of names; show those levers down.
 *  puzzle-07
 *   p7-scale-one     Balanced scale: 1 sun | 2 moons.
 *   p7-scale-two     Balanced scale: 1 moon | 3 stars.
 *   p7-scale-three   Unbalanced scale: 1 sun + 1 star | empty pan.
 *
 * ROOM 3 (room3): The Contradiction
 *  puzzle-08
 *   p8-note          Note on the desk.
 *   p8-desk          Writing desk.
 *   p8-chair         Chair, with arc scratches on the floor.
 *                    Flag "chairMoved": pull it out.
 *   p8-latch         Small latch under the desk. Show only when "chairMoved".
 *   p8-drawer        Drawer. Flag "drawerOpen": slide out. It holds a lens
 *                    until flag "lensTaken".
 *   p8-blank-page    Blank page. Flag "solved": show faint writing.
 *  puzzle-09
 *   p9-plaque        Plaque.
 *   p9-lever-sun, p9-lever-star,
 *   p9-lever-moon, p9-lever-eye        Two-position levers.
 *                    Flag "levers": { sun, star, moon, eye }, true = raised.
 *   p9-seal          Round floor or wall seal marked "DO NOT PRESS".
 *  puzzle-10
 *   p10-riddle       Tall inscribed stone.
 *   p10-ledger       Open ledger.
 *   p10-vault        Vault door. Flag "stage" 1: first lock open.
 *                    Flag "solved": door open.
 *
 * ==========================================================================
 * INPUT CONTRACT FOR ui.js : getPuzzleState().input
 *   { type: 'none' }                              solved in the 3D world
 *   { type: 'text', placeholder, maxLength }      submit a string
 *   { type: 'choice', options: [{id, label}] }    submit one option id
 *   { type: 'sequence', options, length }         submit an array of ids
 */

import { loadProgress, saveProgress, resetProgress } from './storage.js';

/* ---------- Rooms ---------- */

const ROOMS = Object.freeze({
  room1: { id: 'room1', number: 1, name: 'The First Room' },
  room2: { id: 'room2', number: 2, name: 'False Reality' },
  room3: { id: 'room3', number: 3, name: 'The Contradiction' }
});

/* ---------- Helpers ---------- */

const options = (...labels) => labels.map((label) => ({
  id: label.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
  label
}));

const normalizeText = (value) => String(value ?? '')
  .toLowerCase()
  .replace(/[^a-z ]/g, '')
  .trim()
  .replace(/^the /, '');

const sameList = (a, b) => Array.isArray(a) && a.length === b.length
  && a.every((item, index) => item === b[index]);

const copy = (value) => JSON.parse(JSON.stringify(value));

const LEVER_START = Object.freeze({ sun: true, star: false, moon: false, eye: true });
const LEVER_GOAL = Object.freeze({ sun: false, star: true, moon: true, eye: true });
const GROWTH_ORDER = Object.freeze(['seed', 'rain', 'tree', 'fire']);

/* ---------- Puzzle definitions ----------
 * clues: objects whose text is added to the clue list when examined.
 * props: objects that can be examined but are not recorded.
 * Each entry is objectId: [label, text].
 * check(answer, state) validates panel answers.
 * act(objectId, state) handles world actions; return null to just examine.
 */

const PUZZLES = [
  {
    id: 'puzzle-01',
    roomId: 'room1',
    category: 'Observation',
    title: 'The Faithful Photograph',
    description: 'A photograph shows the side table as it was. One thing has changed since.',
    objective: 'Name the object that no longer matches the photograph.',
    requires: null,
    clues: {
      'p1-photograph': ['Photograph', 'The photo shows three candles, two of them lit. An hourglass has run out. A book lies closed. A key rests to the left of a cup.']
    },
    props: {
      'p1-candles': ['Candles', 'Three candles. Two are burning and one is cold.'],
      'p1-hourglass': ['Hourglass', 'All of the sand lies in the lower bulb.'],
      'p1-book': ['Book', 'A closed book with a plain cover.'],
      'p1-cup-key': ['Cup and key', 'A key rests to the right of a cup.']
    },
    input: () => ({ type: 'choice', options: options('Candles', 'Hourglass', 'Book', 'Key') }),
    check: (answer) => answer === 'key',
    wrong: 'That matches the photograph. Compare every detail again.',
    hints: [
      'Do not trust your first glance. Examine the photograph, then the table.',
      'Compare how many, what state, and where each thing is.',
      'Nothing is missing and nothing is new. Think about left and right.'
    ],
    success: 'The key had crossed to the other side of the cup. Something here moves when you are not looking.'
  },
  {
    id: 'puzzle-02',
    roomId: 'room1',
    category: 'Logical deduction',
    title: 'The Three Keepers',
    description: 'Three statues guard three coffers. Only one coffer holds the seal.',
    objective: 'Decide whose coffer holds the seal.',
    requires: 'puzzle-01',
    clues: {
      'p2-plaque': ['Plaque', 'Exactly one keeper speaks the truth.'],
      'p2-owl': ['Owl', 'The Owl says: "The seal is in my coffer."'],
      'p2-stag': ['Stag', 'The Stag says: "The seal is not in my coffer."'],
      'p2-raven': ['Raven', 'The Raven says: "The seal is not in the Owl\'s coffer."']
    },
    input: () => ({ type: 'choice', options: options('Owl', 'Stag', 'Raven') }),
    check: (answer) => answer === 'stag',
    wrong: 'If the seal were there, the number of true statements would not be one.',
    hints: [
      'Read all three statues and the plaque before judging any of them.',
      'Pick a coffer, pretend the seal is inside, and count the true statements.',
      'Test all three coffers. Only one test leaves exactly one statement true.'
    ],
    success: 'The coffer opens. The only honest keeper was not the one holding the seal.'
  },
  {
    id: 'puzzle-03',
    roomId: 'room1',
    category: 'Pattern recognition',
    title: 'The Ninth Tile',
    description: 'A wall of carved tiles has one empty space.',
    objective: 'Choose the tile that completes the wall.',
    requires: 'puzzle-02',
    clues: {
      'p3-mural': ['Tile wall', 'Top row: circle with 1 line, triangle with 2, square with 3. Middle row: triangle with 3, square with 1, circle with 2. Bottom row: square with 2, circle with 3, empty.'],
      'p3-inscription': ['Inscription', 'No row and no column ever repeats itself.']
    },
    props: {},
    input: () => ({
      type: 'choice',
      options: options('Circle, 1 line', 'Triangle, 1 line', 'Square, 1 line',
        'Circle, 2 lines', 'Triangle, 2 lines', 'Triangle, 3 lines')
    }),
    check: (answer) => answer === 'triangle-1-line',
    wrong: 'That tile would repeat something in its row or column.',
    hints: [
      'Each tile carries two separate pieces of information.',
      'Follow the shapes across each row. Then ignore shapes and follow the lines.',
      'The bottom row lacks one shape and one line count. Put them together.'
    ],
    success: 'The tile locks into place. A passage into the next room grinds open.'
  },
  {
    id: 'puzzle-04',
    roomId: 'room2',
    category: 'Lateral thinking',
    title: 'The Rightful Visitor',
    description: 'The portraits watch a door that has no lock.',
    objective: 'Show the door the person who is allowed to open it.',
    requires: 'puzzle-03',
    clues: {
      'p4-plaque': ['Brass plaque', '"Only the one who is solving me may pass. Present that person. Not every frame holds a painting."']
    },
    props: {
      'p4-portrait-scholar': ['Scholar portrait', 'A scholar, painted long ago. The door does not respond.'],
      'p4-portrait-warden': ['Warden portrait', 'A stern warden. The door does not respond.'],
      'p4-covered-frame': ['Covered frame', 'A frame hidden under heavy cloth.']
    },
    initialState: { uncovered: false },
    input: () => ({ type: 'none' }),
    act(objectId, state) {
      if (objectId !== 'p4-covered-frame') return null;
      if (!state.uncovered) {
        state.uncovered = true;
        return { message: 'The cloth slips away. Behind it is a mirror.' };
      }
      return { message: 'You meet your own eyes.', solved: true };
    },
    hints: [
      'Who is actually reading the plaque?',
      'No painted stranger is solving this. Look for a frame that is different.',
      'Uncover the hidden frame, then ask yourself what a mirror presents.'
    ],
    success: 'The door recognises the solver: you. It swings inward.'
  },
  {
    id: 'puzzle-05',
    roomId: 'room2',
    category: 'Perspective',
    title: 'Three Honest Shadows',
    description: 'One hidden solid casts three different silhouettes.',
    objective: 'Identify the single solid that produces all three views.',
    requires: 'puzzle-04',
    clues: {
      'p5-plaque': ['Plaque', '"Three witnesses describe one object. Each tells the truth, none tells all."'],
      'p5-mark-above': ['View from above', 'Seen from above, the solid is a perfect circle.'],
      'p5-mark-front': ['View from the front', 'Seen from the front, the solid is a square.'],
      'p5-mark-side': ['View from the side', 'Seen from the side, the solid is a triangle.']
    },
    props: {},
    input: () => ({
      type: 'choice',
      options: options('Cylinder', 'Cone', 'Square pyramid', 'Cylinder cut to a wedge')
    }),
    check: (answer) => answer === 'cylinder-cut-to-a-wedge',
    wrong: 'That solid contradicts at least one of the three witnesses.',
    hints: [
      'Stand on every floor mark before you decide.',
      'Test each candidate against all three views, not only one.',
      'Start with something round that looks square, then imagine slicing two sides to a ridge.'
    ],
    success: 'A round peg with a sharpened top: circle, square and triangle in one.'
  },
  {
    id: 'puzzle-06',
    roomId: 'room2',
    category: 'Sequence',
    title: 'The Torn Almanac',
    description: 'Four levers wait. Three scraps of an almanac describe their order.',
    objective: 'Pull all four levers in the correct order.',
    requires: 'puzzle-05',
    clues: {
      'p6-note-a': ['First scrap', '"Fire comes after all the others."'],
      'p6-note-b': ['Second scrap', '"Rain follows the Seed immediately."'],
      'p6-note-c': ['Third scrap', '"The Tree never begins."']
    },
    props: {
      'p6-lever-seed': ['Seed lever', 'A lever marked with a seed.'],
      'p6-lever-rain': ['Rain lever', 'A lever marked with falling rain.'],
      'p6-lever-tree': ['Tree lever', 'A lever marked with a tree.'],
      'p6-lever-fire': ['Fire lever', 'A lever marked with a flame.']
    },
    initialState: { pressed: [] },
    input: () => ({ type: 'none' }),
    act(objectId, state) {
      if (!objectId.startsWith('p6-lever-')) return null;
      const name = objectId.replace('p6-lever-', '');

      if (name !== GROWTH_ORDER[state.pressed.length]) {
        state.pressed = [];
        return { message: 'A heavy clunk. Every lever springs back up.' };
      }

      state.pressed.push(name);
      const solved = state.pressed.length === GROWTH_ORDER.length;
      return { message: `The lever holds. ${state.pressed.length} of 4.`, solved };
    },
    hints: [
      'The scraps only make sense when read together.',
      'Place Fire first in your reasoning, then keep Seed and Rain side by side.',
      'With Fire last, the Seed and Rain pair has two possible places. The Tree rule removes one.'
    ],
    success: 'Gears turn in the order of a life: the almanac is whole again.'
  },
  {
    id: 'puzzle-07',
    roomId: 'room2',
    category: 'Symbol relationships',
    title: 'The Weight of Signs',
    description: 'Scales compare suns, moons and stars. One pan is still empty.',
    objective: 'Choose what will balance the third scale.',
    requires: 'puzzle-06',
    clues: {
      'p7-scale-one': ['First scale', 'One Sun balances two Moons.'],
      'p7-scale-two': ['Second scale', 'One Moon balances three Stars.'],
      'p7-scale-three': ['Third scale', 'One Sun and one Star sit opposite an empty pan.']
    },
    props: {},
    input: () => ({
      type: 'choice',
      options: options('Three Moons', 'Two Moons and one Star', 'One Moon and three Stars', 'Eight Stars')
    }),
    check: (answer) => answer === 'two-moons-and-one-star',
    wrong: 'The scale tips. Those weights are not equal.',
    hints: [
      'The first two scales are a dictionary for the third.',
      'Express every sign using the lightest one.',
      'Work out how many Stars equal one Sun, add the extra Star, and compare each choice.'
    ],
    success: 'The pans settle level. The way to the last room opens.'
  },
  {
    id: 'puzzle-08',
    roomId: 'room3',
    category: 'Hidden interaction',
    title: 'The Unwritten Page',
    description: 'The archivist left a note, a desk and a page with nothing on it.',
    objective: 'Find a way to read the blank page.',
    requires: 'puzzle-07',
    clues: {
      'p8-note': ['Archivist\'s note', '"Move what I moved every day. Reach where my knees hid. Then read what I never seemed to write."'],
      'p8-chair': ['Chair', 'Curved scratches show this chair was pulled out again and again.']
    },
    props: {
      'p8-desk': ['Desk', 'A writing desk with a deep shadow beneath it.'],
      'p8-latch': ['Latch', 'A small latch, hidden under the desk.'],
      'p8-drawer': ['Drawer', 'The drawer has no handle and will not move.'],
      'p8-blank-page': ['Blank page', 'The paper looks empty, but its surface is faintly uneven.']
    },
    initialState: { chairMoved: false, drawerOpen: false, lensTaken: false },
    input: () => ({ type: 'none' }),
    act(objectId, state) {
      if (objectId === 'p8-chair' && !state.chairMoved) {
        state.chairMoved = true;
        return { message: 'You pull the chair out. Something glints under the desk.' };
      }
      if (objectId === 'p8-latch') {
        if (!state.chairMoved) return { message: 'The chair is in the way.' };
        if (state.drawerOpen) return { message: 'The latch is already released.' };
        state.drawerOpen = true;
        return { message: 'The latch clicks. A drawer slides open.' };
      }
      if (objectId === 'p8-drawer' && state.drawerOpen) {
        if (state.lensTaken) return { message: 'The drawer is empty.' };
        state.lensTaken = true;
        return { message: 'You take a reading lens from the drawer.' };
      }
      if (objectId === 'p8-blank-page' && state.lensTaken) {
        return { message: 'Through the lens, pressed lines appear.', solved: true };
      }
      return null;
    },
    hints: [
      'Some things here do more than describe themselves. Try handling them.',
      'The note and the scratches point to the same piece of furniture.',
      'Make room, look beneath the desk, and take whatever opens up to the page.'
    ],
    success: 'The lens reveals: "In the next hall, believe the opposite."'
  },
  {
    id: 'puzzle-09',
    roomId: 'room3',
    category: 'Rule reversal',
    title: 'The Opposite Orders',
    description: 'Four levers, one seal and a set of instructions that cannot be taken at their word.',
    objective: 'Obey the true meaning of the orders.',
    requires: 'puzzle-08',
    clues: {
      'p9-plaque': ['Plaque', '"Every order here means its opposite, warnings included. Raise the Sun. Lower the Star. Leave the Moon alone. Move the Eye. Then, whatever you do, leave the seal."']
    },
    props: {
      'p9-lever-sun': ['Sun lever', 'A lever marked with a sun.'],
      'p9-lever-star': ['Star lever', 'A lever marked with a star.'],
      'p9-lever-moon': ['Moon lever', 'A lever marked with a moon.'],
      'p9-lever-eye': ['Eye lever', 'A lever marked with an eye.'],
      'p9-seal': ['Seal', 'A seal carved with the words DO NOT PRESS.']
    },
    initialState: { levers: { ...LEVER_START } },
    input: () => ({ type: 'none' }),
    act(objectId, state) {
      if (objectId.startsWith('p9-lever-')) {
        const name = objectId.replace('p9-lever-', '');
        state.levers[name] = !state.levers[name];
        return { message: `The ${name} lever is now ${state.levers[name] ? 'raised' : 'lowered'}.` };
      }
      if (objectId === 'p9-seal') {
        const correct = Object.keys(LEVER_GOAL).every((key) => state.levers[key] === LEVER_GOAL[key]);
        if (correct) return { message: 'The seal sinks without resistance.', solved: true };
        state.levers = { ...LEVER_START };
        return { message: 'The seal rejects you. The levers return to where they began.' };
      }
      return null;
    },
    hints: [
      'The blank page already told you how to read this room.',
      'Turn each order around before touching anything. Note where every lever starts.',
      '"Leave it alone" and "move it" swap meanings. The warning about the seal swaps too.'
    ],
    success: 'By disobeying every word, you obeyed the room.'
  },
  {
    id: 'puzzle-10',
    roomId: 'room3',
    category: 'Final deduction',
    title: 'The Archive of You',
    description: 'The vault has two locks. Both are built from what you have already learned.',
    objective: 'Choose four remembered things in order, then name what they spell.',
    requires: 'puzzle-09',
    clues: {
      'p10-riddle': ['Standing stone', 'I. Who held the seal while denying it. II. What you were told to move and left in peace. III. What read the words that seemed unwritten. IV. What came last to the grown tree. "Then take the first of each."'],
      'p10-ledger': ['Ledger', 'Recorded rooms: the photograph and table; three keepers; the tile wall; the mirror; three shadows; the almanac; the scales; the hidden drawer; the opposite orders.']
    },
    props: {
      'p10-vault': ['Vault door', 'Two locks: one of pictures, one of letters.']
    },
    initialState: { stage: 0 },
    input: (state) => (state.stage === 0
      ? {
        type: 'sequence',
        length: 4,
        options: options('Key', 'Stag', 'Raven', 'Triangle', 'Mirror', 'Wedge',
          'Fire', 'Rain', 'Sun', 'Lens', 'Eye', 'Owl')
      }
      : { type: 'text', placeholder: 'What was locked away?', maxLength: 20 }),
    check(answer, state) {
      if (state.stage === 0) {
        if (!sameList(answer, ['stag', 'eye', 'lens', 'fire'])) return false;
        state.stage = 1;
        return { solved: false, message: 'The first lock opens. Now take the first of each.' };
      }
      return ['self', 'myself', 'yourself'].includes(normalizeText(answer));
    },
    wrong: 'The lock holds. Check each line against what really happened.',
    hints: [
      'You have met every answer before. The ledger reminds you where.',
      'Match the four lines to the keepers, the orders, the hidden page and the almanac.',
      'Select the four things in numbered order, then read only their first letters.'
    ],
    success: 'The vault opens onto a single mirror. The mind you were unlocking was your own.'
  }
];

const BY_ID = new Map(PUZZLES.map((puzzle) => [puzzle.id, puzzle]));
const BY_OBJECT = new Map();

for (const puzzle of PUZZLES) {
  puzzle.objectIds = Object.keys({ ...puzzle.clues, ...puzzle.props });
  for (const objectId of puzzle.objectIds) BY_OBJECT.set(objectId, puzzle);
}

/* ---------- Puzzle manager ---------- */

/**
 * @param {object} [callbacks]
 * @param {Function} [callbacks.onPuzzleUpdate]   (puzzleState)
 * @param {Function} [callbacks.onPuzzleComplete] ({puzzleId, title, message, chapterComplete})
 * @param {Function} [callbacks.onRoomUnlock]     (roomInfo)
 * @param {Function} [callbacks.onChapterComplete](progress)
 * @param {Function} [callbacks.onNotification]   ({type: 'info'|'success'|'error', message})
 * @param {Function} [callbacks.onProgressChange] (progress)
 */
export function createPuzzleManager(callbacks = {}) {
  let progress = loadProgress();
  let warnedAboutSaving = false;

  /** A failing UI callback must not break puzzle progress. */
  function emit(name, payload) {
    if (typeof callbacks[name] !== 'function') return;
    try {
      callbacks[name](payload);
    } catch (error) {
      console.error(`MINDLOCK: ${name} callback failed.`, error);
    }
  }

  const notify = (message, type = 'info') => emit('onNotification', { type, message });
  const isDone = (id) => progress.completedPuzzles.includes(id);
  const isOpen = (puzzle) => progress.unlockedRooms.includes(puzzle.roomId)
    && (!puzzle.requires || isDone(puzzle.requires));

  /** First unsolved puzzle in the current room, or null if the room is done. */
  const activePuzzle = () => PUZZLES.find(
    (puzzle) => puzzle.roomId === progress.currentRoom && !isDone(puzzle.id)
  ) || null;

  /** Reads saved state, ignoring values of the wrong shape. */
  function readState(puzzle) {
    const saved = progress.puzzleStates[puzzle.id] || {};
    const state = copy(puzzle.initialState || {});
    state.clues = Array.isArray(saved.clues)
      ? saved.clues.filter((id) => Object.hasOwn(puzzle.clues, id))
      : [];

    for (const [key, initial] of Object.entries(puzzle.initialState || {})) {
      const value = saved[key];
      if (Array.isArray(initial)) {
        if (Array.isArray(value) && value.every((item, i) => item === GROWTH_ORDER[i])) {
          state[key] = [...value];
        }
      } else if (initial && typeof initial === 'object') {
        for (const name of Object.keys(initial)) {
          if (typeof value?.[name] === 'boolean') state[key][name] = value[name];
        }
      } else if (typeof value === typeof initial) {
        state[key] = value;
      }
    }

    return state;
  }

  function commit() {
    const saved = saveProgress(progress);
    progress = loadProgress();
    if (!saved && !warnedAboutSaving) {
      warnedAboutSaving = true;
      notify('Progress could not be saved. It will last only until you close this page.', 'error');
    }
    emit('onProgressChange', copy(progress));
  }

  function storeState(puzzle, state) {
    progress.puzzleStates[puzzle.id] = state;
    commit();
  }

  function getRoomInfo(roomId = progress.currentRoom) {
    if (!Object.hasOwn(ROOMS, roomId)) return null;
    const list = PUZZLES.filter((puzzle) => puzzle.roomId === roomId);
    return {
      ...ROOMS[roomId],
      chapter: 'The Mind Archive',
      unlocked: progress.unlockedRooms.includes(roomId),
      solved: list.filter((puzzle) => isDone(puzzle.id)).length,
      total: list.length
    };
  }

  function getCurrentPuzzle() {
    const puzzle = activePuzzle();
    if (!puzzle) return null;
    const { id, roomId, title, category, description, objective, requires, objectIds } = puzzle;
    return {
      id, roomId, title, category, description, objective, requires,
      number: PUZZLES.indexOf(puzzle) + 1,
      objectIds: [...objectIds]
    };
  }

  function getPuzzleState() {
    const puzzle = activePuzzle();
    const base = {
      room: getRoomInfo(),
      puzzle: getCurrentPuzzle(),
      solvedCount: progress.completedPuzzles.length,
      totalCount: PUZZLES.length,
      chapterComplete: progress.completedPuzzles.length === PUZZLES.length
    };

    if (!puzzle) {
      return { ...base, stage: 0, clues: [], hints: [], hintLevel: 0, input: { type: 'none' } };
    }

    const state = readState(puzzle);
    const hintLevel = progress.hintsUsed[puzzle.id] || 0;
    return {
      ...base,
      stage: state.stage || 0,
      clues: state.clues.map((id) => ({ id, label: puzzle.clues[id][0], text: puzzle.clues[id][1] })),
      hints: puzzle.hints.slice(0, hintLevel),
      hintLevel,
      input: puzzle.input(state)
    };
  }

  /** Everything scene.js needs to draw saved object positions. */
  function getSceneState() {
    const puzzles = {};
    for (const puzzle of PUZZLES) {
      const { clues, ...flags } = readState(puzzle);
      puzzles[puzzle.id] = { ...flags, solved: isDone(puzzle.id) };
    }
    return {
      currentRoom: progress.currentRoom,
      unlockedRooms: [...progress.unlockedRooms],
      puzzles
    };
  }

  /** Short name for the interaction prompt. */
  function getObjectLabel(objectId) {
    const puzzle = BY_OBJECT.get(objectId);
    return puzzle ? (puzzle.clues[objectId] || puzzle.props[objectId])[0] : '';
  }

  function completePuzzle(puzzleId) {
    const puzzle = BY_ID.get(puzzleId);
    if (!puzzle || isDone(puzzleId) || !isOpen(puzzle)) return false;

    const roomsBefore = progress.unlockedRooms.length;
    progress.completedPuzzles.push(puzzleId);
    commit();

    const chapterComplete = progress.completedPuzzles.length === PUZZLES.length;
    notify(puzzle.success, 'success');
    emit('onPuzzleComplete', {
      puzzleId, title: puzzle.title, message: puzzle.success, chapterComplete
    });

    for (const roomId of progress.unlockedRooms.slice(roomsBefore)) {
      notify(`${ROOMS[roomId].name} is now open.`, 'success');
      emit('onRoomUnlock', getRoomInfo(roomId));
    }

    if (chapterComplete) emit('onChapterComplete', copy(progress));
    emit('onPuzzleUpdate', getPuzzleState());
    return true;
  }

  function interact(objectId) {
    const puzzle = BY_OBJECT.get(objectId);
    if (!puzzle || puzzle.roomId !== progress.currentRoom) {
      return { handled: false, objectId, title: '', message: 'Nothing happens.', solved: false, changed: false };
    }

    const [label, text] = puzzle.clues[objectId] || puzzle.props[objectId];
    const result = { handled: true, objectId, title: label, message: text, solved: false, changed: false };

    if (isDone(puzzle.id)) return result;

    if (!isOpen(puzzle)) {
      result.message = 'Its purpose is not clear yet. Something else needs solving first.';
      return result;
    }

    const state = readState(puzzle);
    const action = puzzle.act ? puzzle.act(objectId, state) : null;

    if (action) {
      result.message = action.message;
      result.solved = Boolean(action.solved);
      result.changed = true;
    }

    if (Object.hasOwn(puzzle.clues, objectId) && !state.clues.includes(objectId)) {
      state.clues.push(objectId);
      result.changed = true;
    }

    if (result.changed) storeState(puzzle, state);

    if (result.solved) completePuzzle(puzzle.id);
    else if (result.changed) emit('onPuzzleUpdate', getPuzzleState());

    return result;
  }

  function submitAnswer(answer) {
    const puzzle = activePuzzle();
    if (!puzzle || !puzzle.check || !isOpen(puzzle)) {
      return { accepted: false, correct: false, solved: false, message: 'There is nothing to answer here.' };
    }

    const empty = Array.isArray(answer) ? answer.length === 0 : !String(answer ?? '').trim();
    if (empty) {
      return { accepted: false, correct: false, solved: false, message: 'Choose or enter an answer first.' };
    }

    const state = readState(puzzle);
    const outcome = puzzle.check(answer, state);

    if (!outcome) {
      return { accepted: true, correct: false, solved: false, message: puzzle.wrong };
    }

    const solved = outcome === true || outcome.solved;
    const message = outcome === true ? puzzle.success : outcome.message;
    storeState(puzzle, state);

    if (solved) {
      completePuzzle(puzzle.id);
    } else {
      notify(message, 'success');
      emit('onPuzzleUpdate', getPuzzleState());
    }

    return { accepted: true, correct: true, solved, message };
  }

  function requestHint() {
    const puzzle = activePuzzle();
    if (!puzzle) {
      return { puzzleId: null, level: 0, text: 'There is no puzzle left in this room.', hints: [], exhausted: true };
    }

    const previous = progress.hintsUsed[puzzle.id] || 0;
    const level = Math.min(previous + 1, puzzle.hints.length);

    if (level !== previous) {
      progress.hintsUsed[puzzle.id] = level;
      commit();
      emit('onPuzzleUpdate', getPuzzleState());
    }

    return {
      puzzleId: puzzle.id,
      level,
      text: puzzle.hints[level - 1],
      hints: puzzle.hints.slice(0, level),
      exhausted: level === puzzle.hints.length
    };
  }

  function loadRoom(roomId) {
    if (!progress.unlockedRooms.includes(roomId)) {
      notify('That room is still locked.', 'error');
      return false;
    }
    if (progress.currentRoom !== roomId) {
      progress.currentRoom = roomId;
      commit();
    }
    emit('onPuzzleUpdate', getPuzzleState());
    return true;
  }

  /** Adds active play time. Call every few seconds at most, not every frame. */
  function addPlayTime(seconds) {
    const whole = Math.floor(seconds);
    if (!Number.isFinite(whole) || whole <= 0) return;
    progress.playTimeSeconds += whole;
    commit();
  }

  /** Erases all progress. ui.js must confirm with the player first. */
  function reset() {
    const outcome = resetProgress();
    progress = outcome.progress;
    warnedAboutSaving = false;
    if (!outcome.success) notify('The saved game could not be erased on this device.', 'error');
    emit('onProgressChange', copy(progress));
    emit('onPuzzleUpdate', getPuzzleState());
    return outcome.success;
  }

  return {
    getCurrentPuzzle,
    getPuzzleState,
    getSceneState,
    getRoomInfo,
    getObjectLabel,
    interact,
    submitAnswer,
    requestHint,
    completePuzzle,
    loadRoom,
    addPlayTime,
    getProgress: () => copy(progress),
    reset
  };
}
