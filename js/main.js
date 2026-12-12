/**
 * MINDLOCK-V1 : js/main.js
 * Application controller. Connects ui.js, puzzles.js, scene.js and storage.js.
 * It owns no input handling and no render loop.
 */

import { createUI } from './ui.js';
import { createPuzzleManager } from './puzzles.js';
import { loadProgress, saveProgress } from './storage.js';

const PLAY_TIME_SAVE_INTERVAL = 15;   // seconds
const VICTORY_DELAY = 4500;           // lets the player watch the vault open
const DOORS = Object.freeze({ door_1: 'room2', door_2: 'room3' });

async function startApplication() {
  const listeners = new AbortController();
  const { signal } = listeners;
  const touch = window.matchMedia?.('(pointer: coarse)').matches ?? false;

  let ui = null;
  let puzzles = null;
  let scene = null;
  let playing = false;
  let destroyed = false;
  let unsavedSeconds = 0;
  let victoryTimer = null;
  let clockTimer = null;

  /* ---------- Errors ---------- */

  function handleError(error, message) {
    console.error('MINDLOCK:', error);
    ui?.showError(message);
  }

  const unexpected = 'Something went wrong. Reload the page if the game stops responding.';
  window.addEventListener('error', (event) => handleError(event.error || event.message, unexpected), { signal });
  window.addEventListener('unhandledrejection', (event) => handleError(event.reason, unexpected), { signal });

  /* ---------- Helpers ---------- */

  function flushPlayTime() {
    if (!puzzles || unsavedSeconds <= 0) return;
    const seconds = unsavedSeconds;
    unsavedSeconds = 0;
    puzzles.addPlayTime(seconds);
  }

  function cancelVictory() {
    window.clearTimeout(victoryTimer);
    victoryTimer = null;
  }

  const syncScene = () => scene?.syncState(puzzles.getSceneState());

  /** Draws the manager's current room, including saved object positions. */
  function loadCurrentRoom() {
    const { currentRoom } = puzzles.getProgress();
    if (!puzzles.loadRoom(currentRoom)) return false;
    syncScene();
    return scene.setRoom(currentRoom);
  }

  function enterRoom(roomId) {
    if (!puzzles.loadRoom(roomId)) return;
    syncScene();
    scene.setRoom(roomId);
  }

  /**
   * Shared by New Game, Continue and Restart. ui.js shows the game screen
   * unless this returns false.
   */
  function startGame() {
    cancelVictory();
    try {
      if (!loadCurrentRoom()) throw new Error('The saved room could not be loaded.');

      // Makes "Continue" available as soon as a game has started.
      saveProgress(puzzles.getProgress());
      ui.updateProgress(loadProgress());

      if (puzzles.getPuzzleState().chapterComplete) {
        playing = false;
        scene.stop();
        ui.showVictory(puzzles.getProgress());
        return false;
      }

      scene.setMovementEnabled(true);
      scene.setCameraEnabled(true);
      scene.start();
      playing = true;

      if (puzzles.getProgress().completedPuzzles.length === 0) {
        ui.showNotification(touch
          ? 'Tap objects to examine them. Use Puzzle to answer and Hints if you are stuck.'
          : 'Press E to examine, Q for the puzzle and H for hints.');
      }
      return true;
    } catch (error) {
      playing = false;
      handleError(error, 'The game could not be started. Reload the page and try again.');
      return false;
    }
  }

  /* ---------- World interaction ---------- */

  function handleObject(objectId) {
    const destination = DOORS[objectId];
    if (destination && puzzles.getProgress().unlockedRooms.includes(destination)) {
      enterRoom(destination);
      return;
    }

    // Puzzle objects have a label in puzzles.js. Everything else is scenery.
    if (!puzzles.getObjectLabel(objectId)) {
      const landmark = scene.describe(objectId);
      if (landmark) ui.showNotification(`${landmark.title}: ${landmark.message}`);
      return;
    }

    const result = puzzles.interact(objectId);
    // A solved puzzle already announces its own success message.
    if (!result.solved) {
      ui.showNotification(result.title ? `${result.title}: ${result.message}` : result.message);
    }

    const current = puzzles.getCurrentPuzzle();
    if (objectId === 'p10-vault' && current?.id === 'puzzle-10') ui.showPuzzle(current);
  }

  function handleFocus(objectId, landmarkTitle) {
    if (!objectId) {
      ui.setInteractionVisible(false);
      return;
    }
    const destination = DOORS[objectId];
    const open = destination && puzzles.getProgress().unlockedRooms.includes(destination);
    ui.updateInteractionPrompt(open
      ? 'Go through the door'
      : `Examine: ${landmarkTitle || puzzles.getObjectLabel(objectId) || 'object'}`);
    ui.setInteractionVisible(true);
  }

  /* ---------- Cleanup ---------- */

  function destroy() {
    if (destroyed) return;
    flushPlayTime();
    destroyed = true;
    playing = false;
    cancelVictory();
    window.clearInterval(clockTimer);
    ui?.destroy();
    scene?.destroy();
    listeners.abort();
  }

  window.addEventListener('pagehide', (event) => {
    // A page kept in the back/forward cache may return, so keep it alive.
    if (event.persisted) flushPlayTime();
    else destroy();
  }, { signal });

  /* ---------- Initialization ---------- */

  try {
    ui = createUI({
      onNewGame: startGame,
      onContinue: startGame,
      onRestart: startGame,

      onReset() {
        cancelVictory();
        playing = false;
        unsavedSeconds = 0;
        puzzles.reset();
      },

      onPause() {
        playing = false;
        flushPlayTime();
        scene?.setPaused(true);
      },

      onResume() {
        playing = true;
        scene?.setPaused(false);
      },

      onMainMenu() {
        playing = false;
        cancelVictory();
        flushPlayTime();
        scene?.stop();
        ui.setInteractionVisible(false);
      },

      onEnterRoom: enterRoom,
      onInteract: ({ x, y }) => scene?.interact({ x, y }),
      onHintRequest: () => puzzles.requestHint(),
      onAnswerSubmit: (answer) => puzzles.submitAnswer(answer),
      onSettingsChange: (settings) => scene?.applySettings(settings),
      onMove: (vector) => scene?.move(vector),
      onLook: (delta) => scene?.look(delta)
    });

    ui.showLoading('Reading your archive…', 30);

    puzzles = createPuzzleManager({
      onPuzzleUpdate(state) {
        ui.updatePuzzleState(state);
        syncScene();
      },
      onPuzzleComplete() {
        flushPlayTime();
      },
      onRoomUnlock() {
        ui.showNotification('Walk to the door and examine it to continue.');
      },
      onChapterComplete() {
        flushPlayTime();
        cancelVictory();
        victoryTimer = window.setTimeout(() => {
          playing = false;
          scene?.stop();
          ui.showVictory(puzzles.getProgress());
        }, VICTORY_DELAY);
      },
      onNotification: (note) => ui.showNotification(note),
      onProgressChange: (progress) => ui.updateProgress(progress)
    });

    ui.showLoading('Building the rooms…', 65);

    // Loaded here so that a CDN failure can be reported to the player.
    const { createGameScene } = await import('./scene.js');
    if (destroyed) return;

    scene = createGameScene({
      container: document.getElementById('game-container'),
      onObjectInteract: handleObject,
      onRoomChange: (roomId) => ui.showRoomInfo(puzzles.getRoomInfo(roomId)),
      onNotification: (note) => ui.showNotification(note),
      onFocusChange: handleFocus
    });
    scene.applySettings(ui.getSettings());

    ui.updateProgress(loadProgress());
    ui.updatePuzzleState(puzzles.getPuzzleState());

    clockTimer = window.setInterval(() => {
      if (!playing || document.hidden || puzzles.getPuzzleState().chapterComplete) return;
      unsavedSeconds += 1;
      if (unsavedSeconds >= PLAY_TIME_SAVE_INTERVAL) flushPlayTime();
    }, 1000);

    ui.showLoading('Ready', 100);
    ui.showMainMenu();
  } catch (error) {
    ui?.showLoading('The archive could not be opened.', 0);
    handleError(error, 'MINDLOCK could not start. Check your connection, use a browser with WebGL, then reload.');
  }
}

startApplication();
