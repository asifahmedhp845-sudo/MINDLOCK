/**
 * MINDLOCK-V1 : js/ui.js
 * Menus, HUD, panels and ALL player input (keyboard, mouse, touch, joystick).
 * scene.js must not add its own input listeners. No Three.js here.
 *
 * CALLBACKS passed to createUI(options); main.js connects them.
 *   onNewGame()            start a game (ui.js then shows the game screen)
 *   onContinue()           resume the saved game (same)
 *   onRestart()            start again after onReset() (same)
 *   onReset()              erase the save (already confirmed by the player)
 *   onPause(), onResume()
 *   onMainMenu()           the player left the game screen
 *   onEnterRoom(roomId)    move to an unlocked room
 *   onInteract({source, x, y})   x, y are client pixels for a tap, else null
 *   onHintRequest()        return puzzleManager.requestHint()
 *   onAnswerSubmit(answer) return puzzleManager.submitAnswer(answer)
 *   onSettingsChange({sensitivity, invertLook, shadows, particles})
 *   onMove({x, y})         x: right, y: forward, vector length 0 to 1
 *   onLook({dx, dy})       pixel deltas, sensitivity and inversion applied.
 *                          Positive dx turns right, positive dy looks down.
 *
 * Returning false from onNewGame, onContinue or onRestart keeps the current
 * screen. Call getSettings() once at startup to apply saved settings.
 */

const SETTINGS_KEY = 'mindlock_settings_v1';
const DEFAULT_SETTINGS = Object.freeze({
  sensitivity: 1, invertLook: false, shadows: true, particles: true
});
const TAP_MAX_DISTANCE = 10;
const TAP_MAX_TIME = 400;
const JOYSTICK_RADIUS = 40;
const MAX_NOTIFICATIONS = 3;
const MOVE_KEYS = Object.freeze({
  KeyW: [0, 1], ArrowUp: [0, 1],
  KeyS: [0, -1], ArrowDown: [0, -1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0],
  KeyD: [1, 0], ArrowRight: [1, 0]
});

export function createUI(options = {}) {
  const controller = new AbortController();
  const { signal } = controller;
  const timers = new Set();

  const byId = (id) => {
    const node = document.getElementById(id);
    if (!node) console.error(`MINDLOCK ui: missing element #${id}`);
    return node;
  };

  const dom = Object.fromEntries(Object.entries({
    loading: 'loading-screen', loadingBar: 'loading-progress', loadingStatus: 'loading-status',
    menu: 'main-menu', newGame: 'new-game-button', continueGame: 'continue-button',
    settingsButton: 'settings-button', creditsButton: 'credits-button', saveSummary: 'save-summary',
    game: 'game-screen', container: 'game-container',
    roomName: 'room-name', chapterName: 'chapter-name', roomNumber: 'room-number',
    puzzleCount: 'puzzle-progress', chapterBar: 'chapter-progress', objectiveText: 'objective-text',
    puzzleToggle: 'puzzle-toggle-button', hintToggle: 'hint-toggle-button', pauseButton: 'pause-button',
    crosshair: 'crosshair', prompt: 'interaction-prompt', promptText: 'interaction-text',
    lockButton: 'pointer-lock-button',
    puzzlePanel: 'puzzle-panel', puzzleTitle: 'puzzle-title', puzzleCategory: 'puzzle-category',
    puzzleClose: 'puzzle-close-button', puzzleObjective: 'puzzle-objective',
    puzzleDescription: 'puzzle-description', clues: 'puzzle-clues', controls: 'puzzle-controls',
    feedback: 'puzzle-feedback', puzzleReset: 'puzzle-reset-button', puzzleSubmit: 'puzzle-submit-button',
    hintPanel: 'hint-panel', hintName: 'hint-puzzle-name', hintClose: 'hint-close-button',
    revealHint: 'reveal-hint-button',
    mobile: 'mobile-controls', joyZone: 'joystick-zone', joyBase: 'joystick-base',
    joyKnob: 'joystick-knob', mobileInteract: 'mobile-interact-button',
    pause: 'pause-menu', resume: 'resume-button', pauseSettings: 'pause-settings-button',
    restart: 'restart-button', mainMenu: 'main-menu-button',
    settings: 'settings-modal', sensitivity: 'sensitivity-slider', sensitivityValue: 'sensitivity-value',
    invert: 'invert-look-toggle', shadows: 'shadows-toggle', particles: 'particles-toggle',
    settingsClose: 'settings-close-button',
    credits: 'credits-modal', creditsClose: 'credits-close-button',
    confirm: 'restart-modal', confirmTitle: 'restart-title', confirmText: 'restart-description',
    confirmCancel: 'restart-cancel-button', confirmOk: 'restart-confirm-button',
    victory: 'victory-screen', victoryPuzzles: 'victory-puzzles', victoryHints: 'victory-hints',
    victoryTime: 'victory-time', victoryMenu: 'victory-menu-button', victoryRestart: 'victory-restart-button',
    notifications: 'notification-container', error: 'error-container',
    errorMessage: 'error-message', errorDismiss: 'error-dismiss-button'
  }).map(([key, id]) => [key, byId(id)]));

  const hintStages = [1, 2, 3].map((n) => ({
    box: byId(`hint-stage-${n}`),
    text: byId(`hint-text-${n}`)
  }));

  let screen = 'loading';
  let progress = null;
  let state = null;
  let inputKey = '';
  let selection = [];
  let confirmPurpose = 'restart';
  let settings = loadSettings();
  const modalStack = [];

  /* ---------- Utilities ---------- */

  function emit(name, payload) {
    if (typeof options[name] !== 'function') return undefined;
    try {
      return options[name](payload);
    } catch (error) {
      console.error(`MINDLOCK ui: ${name} failed.`, error);
      showError('That action failed. Reload the page if it keeps happening.');
      return false;
    }
  }

  function on(target, type, handler, extra = {}) {
    target?.addEventListener(type, handler, { ...extra, signal });
  }

  function setText(node, text) {
    if (node && node.textContent !== String(text)) node.textContent = text;
  }

  function setHidden(node, hidden) {
    if (node) node.hidden = hidden;
  }

  function createElement(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function later(callback, delay) {
    const id = window.setTimeout(() => {
      timers.delete(id);
      callback();
    }, delay);
    timers.add(id);
  }

  /* ---------- Settings ---------- */

  function sanitizeSettings(data) {
    const sensitivity = Number(data?.sensitivity);
    const flag = (key) => (typeof data?.[key] === 'boolean' ? data[key] : DEFAULT_SETTINGS[key]);
    return {
      sensitivity: Number.isFinite(sensitivity)
        ? Math.min(2, Math.max(0.2, sensitivity))
        : DEFAULT_SETTINGS.sensitivity,
      invertLook: flag('invertLook'),
      shadows: flag('shadows'),
      particles: flag('particles')
    };
  }

  function loadSettings() {
    try {
      return sanitizeSettings(JSON.parse(window.localStorage.getItem(SETTINGS_KEY)));
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }

  function renderSettings() {
    if (dom.sensitivity) dom.sensitivity.value = String(settings.sensitivity);
    if (dom.invert) dom.invert.checked = settings.invertLook;
    if (dom.shadows) dom.shadows.checked = settings.shadows;
    if (dom.particles) dom.particles.checked = settings.particles;
    setText(dom.sensitivityValue, settings.sensitivity.toFixed(1));
  }

  function changeSettings() {
    settings = sanitizeSettings({
      sensitivity: dom.sensitivity?.value,
      invertLook: dom.invert?.checked,
      shadows: dom.shadows?.checked,
      particles: dom.particles?.checked
    });
    setText(dom.sensitivityValue, settings.sensitivity.toFixed(1));
    try {
      window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      console.warn('MINDLOCK ui: settings could not be saved.');
    }
    emit('onSettingsChange', { ...settings });
  }

  /* ---------- Movement, camera and pointer lock ---------- */

  const coarsePointer = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const pressedKeys = new Set();
  let stick = { x: 0, y: 0, id: null };
  let drag = null;
  let lastMove = '0,0';

  const isPlaying = () => screen === 'game' && modalStack.length === 0;
  const isLocked = () => Boolean(dom.container) && document.pointerLockElement === dom.container;
  const canLock = () => !coarsePointer && Boolean(dom.container?.requestPointerLock);

  function emitMove() {
    let x = stick.x;
    let y = stick.y;
    for (const code of pressedKeys) {
      x += MOVE_KEYS[code][0];
      y += MOVE_KEYS[code][1];
    }
    const length = Math.hypot(x, y);
    if (length > 1) {
      x /= length;
      y /= length;
    }
    const key = `${x.toFixed(3)},${y.toFixed(3)}`;
    if (key !== lastMove) {
      lastMove = key;
      emit('onMove', { x, y });
    }
  }

  function look(dx, dy) {
    if (!isPlaying() || (!dx && !dy)) return;
    const scale = settings.sensitivity;
    emit('onLook', { dx: dx * scale, dy: dy * scale * (settings.invertLook ? -1 : 1) });
  }

  function interact(source, x = null, y = null) {
    if (isPlaying()) emit('onInteract', { source, x, y });
  }

  function resetStick() {
    stick = { x: 0, y: 0, id: null };
    if (dom.joyKnob) dom.joyKnob.style.transform = '';
    dom.joyBase?.classList.remove('is-active');
  }

  function resetInput() {
    pressedKeys.clear();
    drag = null;
    resetStick();
    emitMove();
  }

  function updateLockButton() {
    const panelOpen = !dom.puzzlePanel?.hidden || !dom.hintPanel?.hidden;
    setHidden(dom.lockButton, !(isPlaying() && canLock() && !isLocked() && !panelOpen));
  }

  function requestLock() {
    if (!isPlaying() || !canLock() || isLocked()) return;
    try {
      // Some browsers return a promise that rejects; drag-to-look still works.
      dom.container.requestPointerLock()?.catch?.(() => {});
    } catch (error) {
      console.warn('MINDLOCK ui: pointer lock is unavailable.', error);
    }
  }

  function releaseLock() {
    if (isLocked()) document.exitPointerLock();
  }

  /* ---------- Modals and panels ---------- */

  function openModal(modal) {
    if (!modal || modalStack.some((entry) => entry.modal === modal)) return;
    resetInput();
    releaseLock();
    modalStack.push({ modal, returnFocus: document.activeElement });
    modal.hidden = false;
    modal.querySelector('button, input')?.focus();
    updateLockButton();
  }

  function closeModal(modal) {
    const index = modalStack.findIndex((entry) => entry.modal === modal);
    if (index === -1) return;
    const [{ returnFocus }] = modalStack.splice(index, 1);
    modal.hidden = true;
    returnFocus?.focus?.({ preventScroll: true });
    updateLockButton();
  }

  function closeAllModals() {
    while (modalStack.length) closeModal(modalStack[modalStack.length - 1].modal);
  }

  function setPanel(panel, open) {
    if (!panel) return;
    if (open) {
      const other = panel === dom.puzzlePanel ? dom.hintPanel : dom.puzzlePanel;
      setHidden(other, true);
      releaseLock();
    } else if (panel.contains(document.activeElement)) {
      dom.container?.focus({ preventScroll: true });
    }
    panel.hidden = !open;
    dom.puzzleToggle?.setAttribute('aria-expanded', String(!dom.puzzlePanel?.hidden));
    dom.hintToggle?.setAttribute('aria-expanded', String(!dom.hintPanel?.hidden));
    updateLockButton();
  }

  const togglePanel = (panel) => setPanel(panel, Boolean(panel?.hidden));

  function closePanels() {
    setPanel(dom.puzzlePanel, false);
    setPanel(dom.hintPanel, false);
  }

  /* ---------- Screens ---------- */

  function setScreen(name) {
    resetInput();
    releaseLock();
    closeAllModals();
    screen = name;
    setHidden(dom.loading, name !== 'loading');
    setHidden(dom.menu, name !== 'menu');
    setHidden(dom.game, name !== 'game' && name !== 'victory');
    setHidden(dom.victory, name !== 'victory');
    updateLockButton();
  }

  function showLoading(status = 'Opening the archive…', percent = null) {
    if (screen !== 'loading') setScreen('loading');
    setText(dom.loadingStatus, status);
    if (dom.loadingBar) {
      if (Number.isFinite(percent)) dom.loadingBar.value = percent;
      else dom.loadingBar.removeAttribute('value');
    }
  }

  function showMainMenu() {
    closePanels();
    setScreen('menu');
    renderSaveSummary();
    dom.newGame?.focus({ preventScroll: true });
  }

  function showGame() {
    setScreen('game');
    dom.container?.focus({ preventScroll: true });
    if (isRoomFinished(state)) setPanel(dom.puzzlePanel, true);
  }

  function showPauseMenu() {
    openModal(dom.pause);
  }

  function hidePauseMenu() {
    closeModal(dom.pause);
  }

  function pause() {
    if (!isPlaying()) return;
    showPauseMenu();
    emit('onPause');
  }

  function resume() {
    hidePauseMenu();
    emit('onResume');
    dom.container?.focus({ preventScroll: true });
  }

  function leaveToMenu() {
    emit('onMainMenu');
    showMainMenu();
  }

  function start(callbackName) {
    closeAllModals();
    closePanels();
    if (emit(callbackName) !== false) showGame();
  }

  function askConfirmation(purpose) {
    confirmPurpose = purpose;
    const isNew = purpose === 'new';
    setText(dom.confirmTitle, isNew ? 'Start a new game?' : 'Restart the chapter?');
    setText(dom.confirmText, "This erases your saved puzzle progress. You can't undo it.");
    openModal(dom.confirm);
    dom.confirmCancel?.focus();
  }

  function confirmReset() {
    closeAllModals();
    closePanels();
    inputKey = '';
    selection = [];
    dom.notifications?.replaceChildren();
    if (emit('onReset') === false) return;
    start(confirmPurpose === 'new' ? 'onNewGame' : 'onRestart');
  }

  /* ---------- Progress and room information ---------- */

  const hasSave = () => Boolean(progress?.updatedAt);

  function renderSaveSummary() {
    if (dom.continueGame) dom.continueGame.disabled = !hasSave();
    setText(dom.saveSummary, hasSave()
      ? `Saved progress: ${progress.completedPuzzles.length} of 10 puzzles solved.`
      : 'No saved progress yet.');
  }

  function renderCount(solved, total = 10) {
    setText(dom.puzzleCount, `${solved} of ${total} puzzles solved`);
    if (dom.chapterBar) {
      dom.chapterBar.max = total;
      dom.chapterBar.value = solved;
    }
  }

  function updateProgress(next) {
    if (!next || !Array.isArray(next.completedPuzzles)) return;
    progress = next;
    renderCount(next.completedPuzzles.length);
    renderSaveSummary();
  }

  function showRoomInfo(room) {
    if (!room) return;
    setText(dom.chapterName, room.chapter || 'The Mind Archive');
    setText(dom.roomName, room.name);
    setText(dom.roomNumber, `Room ${room.number} of 3`);
  }

  /* ---------- Puzzle panel ---------- */

  function isRoomFinished(value) {
    return Boolean(value && !value.puzzle && !value.chapterComplete
      && value.room?.solved === value.room?.total);
  }

  function showFeedback(message, type = '') {
    if (!dom.feedback) return;
    dom.feedback.classList.remove('is-success', 'is-error');
    // Forces a reflow so the shake animation can replay.
    void dom.feedback.offsetWidth;
    if (type) dom.feedback.classList.add(`is-${type}`);
    dom.feedback.textContent = message;
  }

  function renderPuzzleText(puzzle) {
    setText(dom.puzzleTitle, puzzle.title);
    setText(dom.puzzleCategory, puzzle.category);
    setText(dom.puzzleObjective, puzzle.objective);
    setText(dom.puzzleDescription, puzzle.description);
    setText(dom.hintName, puzzle.title);
    setText(dom.objectiveText, puzzle.objective);
  }

  function renderClues(clues = []) {
    if (!dom.clues) return;
    dom.clues.replaceChildren(...clues.map((clue) => {
      const item = createElement('li');
      item.append(createElement('strong', '', `${clue.label}: `), clue.text);
      return item;
    }));
  }

  function optionButton(option) {
    const button = createElement('button', 'choice-button', option.label);
    button.type = 'button';
    button.dataset.option = option.id;
    button.setAttribute('aria-pressed', 'false');
    return button;
  }

  function renderSelection() {
    const input = state?.input;
    if (!input || !dom.controls) return;

    for (const button of dom.controls.querySelectorAll('[data-option]')) {
      const selected = selection.includes(button.dataset.option);
      button.classList.toggle('is-selected', selected);
      button.setAttribute('aria-pressed', String(selected));
    }

    if (input.type !== 'sequence') return;
    const labels = selection.map((id) => input.options.find((option) => option.id === id)?.label);
    while (labels.length < input.length) labels.push('___');
    setText(dom.controls.querySelector('.sequence-display'), labels.join(', '));
  }

  function renderControls(input) {
    if (!dom.controls) return;
    dom.controls.replaceChildren();
    selection = [];

    if (input.type === 'text') {
      const field = createElement('input', 'puzzle-input');
      field.type = 'text';
      field.placeholder = input.placeholder || '';
      field.maxLength = input.maxLength || 40;
      field.autocomplete = 'off';
      field.spellcheck = false;
      field.setAttribute('aria-label', 'Your answer');
      dom.controls.append(field);
    } else if (input.type === 'choice' || input.type === 'sequence') {
      if (input.type === 'sequence') {
        const display = createElement('p', 'sequence-display');
        display.setAttribute('aria-live', 'polite');
        dom.controls.append(display);
      }
      const grid = createElement('div', 'choice-grid');
      grid.append(...input.options.map(optionButton));
      dom.controls.append(grid);
    } else if (state?.puzzle) {
      dom.controls.append(createElement('p', '', 'Solve this one by interacting with the room.'));
    }

    const answerable = input.type !== 'none';
    setHidden(dom.puzzleSubmit, !answerable);
    setHidden(dom.puzzleReset, !answerable);
    renderSelection();
  }

  function renderNoPuzzle(next) {
    const complete = next.chapterComplete;
    const title = complete ? 'Chapter solved' : 'Room solved';
    const objective = complete
      ? 'Every lock in the Mind Archive is open.'
      : 'The way forward is open.';

    setText(dom.puzzleTitle, title);
    setText(dom.puzzleCategory, next.room?.name || '');
    setText(dom.puzzleObjective, objective);
    setText(dom.puzzleDescription, '');
    setText(dom.hintName, title);
    setText(dom.objectiveText, objective);
    setHidden(dom.puzzleSubmit, true);
    setHidden(dom.puzzleReset, true);

    const nextNumber = (next.room?.number || 0) + 1;
    if (!dom.controls || (!complete && nextNumber > 3)) return;

    const button = createElement('button', 'button button-primary',
      complete ? 'View results' : 'Enter the next room');
    button.type = 'button';
    button.dataset.action = complete ? 'show-victory' : 'enter-room';
    button.dataset.room = `room${nextNumber}`;
    dom.controls.replaceChildren(button);
  }

  function renderHints(hints = []) {
    hintStages.forEach(({ box, text }, index) => {
      const revealed = index < hints.length;
      box?.classList.toggle('is-revealed', revealed);
      setText(text, revealed ? hints[index] : 'Not revealed yet.');
    });

    const done = hints.length >= hintStages.length;
    if (dom.revealHint) {
      dom.revealHint.disabled = done || !state?.puzzle;
      setText(dom.revealHint, done ? 'All hints revealed' : 'Reveal next hint');
    }
  }

  function updatePuzzleState(next) {
    if (!next) return;
    const wasFinished = isRoomFinished(state);
    const previousId = state?.puzzle?.id;
    state = next;

    showRoomInfo(next.room);
    renderCount(next.solvedCount, next.totalCount);
    if (next.puzzle?.id !== previousId) showFeedback('');

    // Rebuild answer controls only when they change, to keep typed input.
    const key = `${next.puzzle?.id}:${next.stage}:${next.input?.type}:${next.room?.id}`;
    if (next.puzzle) {
      renderPuzzleText(next.puzzle);
      renderClues(next.clues);
      if (key !== inputKey) renderControls(next.input);
    } else {
      renderClues([]);
      renderNoPuzzle(next);
    }
    inputKey = next.puzzle ? key : '';
    renderHints(next.hints);

    if (screen === 'game' && !wasFinished && isRoomFinished(next)) {
      setPanel(dom.puzzlePanel, true);
    }
  }

  function showPuzzle(puzzle) {
    if (puzzle) {
      // State from updatePuzzleState() supplies clues and answer controls.
      renderPuzzleText(puzzle);
    }
    setPanel(dom.puzzlePanel, true);
  }

  function submitAnswer() {
    const input = state?.input;
    if (!input || input.type === 'none' || !isPlaying()) return;

    let answer;
    if (input.type === 'text') {
      answer = dom.controls?.querySelector('input')?.value.trim() || '';
    } else if (input.type === 'choice') {
      answer = selection[0] || '';
    } else {
      if (selection.length < input.length) {
        showFeedback(`Choose ${input.length} items first.`, 'error');
        return;
      }
      answer = [...selection];
    }

    const puzzleId = state.puzzle?.id;
    const result = emit('onAnswerSubmit', answer);
    // If the puzzle was solved, the panel already shows the next one.
    if (result && state.puzzle?.id === puzzleId) {
      showFeedback(result.message, result.correct ? 'success' : 'error');
    }
  }

  function clearAnswer() {
    selection = [];
    const field = dom.controls?.querySelector('input');
    if (field) field.value = '';
    showFeedback('');
    renderSelection();
  }

  function chooseOption(id) {
    const input = state?.input;
    if (input?.type === 'choice') {
      selection = [id];
    } else if (input?.type === 'sequence') {
      if (selection.includes(id)) selection = selection.filter((item) => item !== id);
      else if (selection.length < input.length) selection.push(id);
    }
    showFeedback('');
    renderSelection();
  }

  /* ---------- Hints, notifications, errors ---------- */

  function showHint(hint) {
    if (!hint) return;
    setPanel(dom.hintPanel, true);
    renderHints(hint.hints || []);
  }

  /** Accepts a string or {type: 'info'|'success'|'error', message}. */
  function showNotification(message) {
    const data = typeof message === 'string' ? { message } : message;
    if (!data?.message || !dom.notifications) return;

    const items = [...dom.notifications.children];
    if (items.some((item) => item.textContent === data.message)) return;
    while (dom.notifications.children.length >= MAX_NOTIFICATIONS) {
      dom.notifications.firstElementChild.remove();
    }

    const type = data.type === 'success' || data.type === 'error' ? ` is-${data.type}` : '';
    const note = createElement('div', `notification${type}`, data.message);
    dom.notifications.append(note);

    const duration = Math.min(10000, 2800 + data.message.length * 50);
    later(() => {
      note.classList.add('is-leaving');
      later(() => note.remove(), 320);
    }, duration);
  }

  function showError(message) {
    setText(dom.errorMessage, message);
    setHidden(dom.error, false);
  }

  /* ---------- Interaction prompt and victory ---------- */

  function setInteractionVisible(visible) {
    const show = Boolean(visible);
    if (dom.prompt && dom.prompt.hidden === show) dom.prompt.hidden = !show;
    dom.crosshair?.classList.toggle('is-active', show);
    if (dom.mobileInteract) dom.mobileInteract.disabled = !show;
  }

  function updateInteractionPrompt(text) {
    if (text) setText(dom.promptText, text);
    else setInteractionVisible(false);
  }

  function setMobileControlsVisible(visible) {
    if (!visible) {
      resetStick();
      emitMove();
    }
    setHidden(dom.mobile, !visible);
  }

  function showVictory(finalProgress) {
    updateProgress(finalProgress);
    closePanels();
    setScreen('victory');
    const hints = Object.values(progress?.hintsUsed || {}).reduce((sum, n) => sum + n, 0);
    const seconds = progress?.playTimeSeconds || 0;
    setText(dom.victoryPuzzles, `${progress?.completedPuzzles.length ?? 10} of 10`);
    setText(dom.victoryHints, hints);
    setText(dom.victoryTime, `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`);
    dom.victoryMenu?.focus({ preventScroll: true });
  }

  /* ---------- Event wiring ---------- */

  on(dom.newGame, 'click', () => (hasSave() ? askConfirmation('new') : start('onNewGame')));
  on(dom.continueGame, 'click', () => start('onContinue'));
  on(dom.settingsButton, 'click', () => openModal(dom.settings));
  on(dom.pauseSettings, 'click', () => openModal(dom.settings));
  on(dom.settingsClose, 'click', () => closeModal(dom.settings));
  on(dom.creditsButton, 'click', () => openModal(dom.credits));
  on(dom.creditsClose, 'click', () => closeModal(dom.credits));

  on(dom.pauseButton, 'click', pause);
  on(dom.resume, 'click', resume);
  on(dom.restart, 'click', () => askConfirmation('restart'));
  on(dom.victoryRestart, 'click', () => askConfirmation('restart'));
  on(dom.confirmCancel, 'click', () => closeModal(dom.confirm));
  on(dom.confirmOk, 'click', confirmReset);
  on(dom.mainMenu, 'click', leaveToMenu);
  on(dom.victoryMenu, 'click', leaveToMenu);

  on(dom.puzzleToggle, 'click', () => togglePanel(dom.puzzlePanel));
  on(dom.hintToggle, 'click', () => togglePanel(dom.hintPanel));
  on(dom.puzzleClose, 'click', () => setPanel(dom.puzzlePanel, false));
  on(dom.hintClose, 'click', () => setPanel(dom.hintPanel, false));
  on(dom.puzzleSubmit, 'click', submitAnswer);
  on(dom.puzzleReset, 'click', clearAnswer);
  on(dom.revealHint, 'click', () => showHint(emit('onHintRequest')));
  on(dom.errorDismiss, 'click', () => setHidden(dom.error, true));

  on(dom.controls, 'click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.option) {
      chooseOption(button.dataset.option);
    } else if (button.dataset.action === 'enter-room') {
      setPanel(dom.puzzlePanel, false);
      emit('onEnterRoom', button.dataset.room);
    } else if (button.dataset.action === 'show-victory') {
      showVictory();
    }
  });

  on(dom.controls, 'keydown', (event) => {
    if (event.key === 'Enter' && event.target.matches('input')) {
      event.preventDefault();
      submitAnswer();
    }
  });

  on(dom.sensitivity, 'input', changeSettings);
  for (const toggle of [dom.invert, dom.shadows, dom.particles]) on(toggle, 'change', changeSettings);

  on(document, 'keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const top = modalStack[modalStack.length - 1]?.modal;

    if (top && event.key === 'Tab') {
      // Keep keyboard focus inside the open dialog.
      const items = [...top.querySelectorAll('button:not(:disabled), input')];
      if (!items.length) return;
      const step = event.shiftKey ? -1 : 1;
      const index = items.indexOf(document.activeElement);
      event.preventDefault();
      items[(index + step + items.length) % items.length].focus();
      return;
    }

    if (event.code === 'Escape') {
      if (event.repeat || isLocked()) return;
      if (top === dom.pause) resume();
      else if (top) closeModal(top);
      else if (!dom.puzzlePanel?.hidden || !dom.hintPanel?.hidden) closePanels();
      else pause();
      return;
    }

    if (event.target.matches?.('input, textarea')) return;
    if (event.code === 'KeyP' && !event.repeat && top === dom.pause) {
      resume();
      return;
    }
    if (!isPlaying()) return;

    if (MOVE_KEYS[event.code]) {
      event.preventDefault();
      pressedKeys.add(event.code);
      emitMove();
    } else if (!event.repeat) {
      if (event.code === 'KeyE') interact('key');
      else if (event.code === 'KeyQ') togglePanel(dom.puzzlePanel);
      else if (event.code === 'KeyH') togglePanel(dom.hintPanel);
      else if (event.code === 'KeyP') pause();
    }
  });

  on(document, 'keyup', (event) => {
    if (pressedKeys.delete(event.code)) emitMove();
  });

  on(dom.lockButton, 'click', requestLock);
  on(document, 'pointerlockchange', updateLockButton);
  on(document, 'mousemove', (event) => {
    if (isLocked()) look(event.movementX, event.movementY);
  });

  on(dom.container, 'pointerdown', (event) => {
    if (!isPlaying() || event.button !== 0) return;
    if (isLocked()) {
      interact('mouse');
      return;
    }
    if (drag) return;
    drag = {
      id: event.pointerId, x: event.clientX, y: event.clientY,
      distance: 0, time: performance.now()
    };
    dom.container.setPointerCapture?.(event.pointerId);
  });

  on(dom.container, 'pointermove', (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    drag.x = event.clientX;
    drag.y = event.clientY;
    drag.distance += Math.hypot(dx, dy);
    look(dx, dy);
  });

  on(dom.container, 'pointerup', (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    const isTap = drag.distance < TAP_MAX_DISTANCE && performance.now() - drag.time < TAP_MAX_TIME;
    drag = null;
    if (!isTap) return;
    if (event.pointerType === 'mouse' && canLock()) requestLock();
    else interact('tap', event.clientX, event.clientY);
  });

  on(dom.container, 'pointercancel', () => { drag = null; });
  on(dom.container, 'contextmenu', (event) => event.preventDefault());

  function moveStick(event) {
    if (!dom.joyBase) return;
    const rect = dom.joyBase.getBoundingClientRect();
    let dx = event.clientX - (rect.left + rect.width / 2);
    let dy = event.clientY - (rect.top + rect.height / 2);
    const length = Math.hypot(dx, dy);
    if (length > JOYSTICK_RADIUS) {
      dx *= JOYSTICK_RADIUS / length;
      dy *= JOYSTICK_RADIUS / length;
    }
    if (dom.joyKnob) dom.joyKnob.style.transform = `translate(${dx}px, ${dy}px)`;
    stick.x = dx / JOYSTICK_RADIUS;
    stick.y = -dy / JOYSTICK_RADIUS;
    emitMove();
  }

  function endStick(event) {
    if (event.pointerId !== stick.id) return;
    resetStick();
    emitMove();
  }

  on(dom.joyZone, 'pointerdown', (event) => {
    if (!isPlaying() || stick.id !== null) return;
    event.preventDefault();
    stick.id = event.pointerId;
    dom.joyZone.setPointerCapture?.(event.pointerId);
    dom.joyBase?.classList.add('is-active');
    moveStick(event);
  });
  on(dom.joyZone, 'pointermove', (event) => {
    if (event.pointerId === stick.id) moveStick(event);
  });
  on(dom.joyZone, 'pointerup', endStick);
  on(dom.joyZone, 'pointercancel', endStick);
  on(dom.joyZone, 'lostpointercapture', endStick);

  on(dom.mobileInteract, 'click', () => interact('button'));

  // Hybrid devices reveal the touch controls on their first touch.
  on(window, 'pointerdown', (event) => {
    if (event.pointerType === 'touch' && dom.mobile?.hidden) setMobileControlsVisible(true);
  }, { capture: true });

  on(window, 'blur', resetInput);
  on(document, 'visibilitychange', () => {
    if (document.hidden) pause();
  });

  renderSettings();
  setMobileControlsVisible(coarsePointer);
  setInteractionVisible(false);

  /* ---------- Public API ---------- */

  function destroy() {
    resetInput();
    releaseLock();
    closeAllModals();
    controller.abort();
    timers.forEach((id) => window.clearTimeout(id));
    timers.clear();
    dom.notifications?.replaceChildren();
    dom.controls?.replaceChildren();
  }

  return {
    showMainMenu,
    showGame,
    showLoading,
    showPuzzle,
    updatePuzzleState,
    showHint,
    showNotification,
    showRoomInfo,
    showVictory,
    showPauseMenu,
    hidePauseMenu,
    updateProgress,
    updateInteractionPrompt,
    setInteractionVisible,
    setMobileControlsVisible,
    showError,
    getSettings: () => ({ ...settings }),
    destroy
  };
}
