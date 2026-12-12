# MINDLOCK

**Nothing is what it seems.**

MINDLOCK is a single-player, first-person 3D puzzle adventure that runs in a web browser. You explore the Mind Archive, a set of three connected rooms, and solve ten handcrafted puzzles to unlock it.

**Project ID:** `MINDLOCK-V1`

## Game concept

The answer isn't always where you expect it to be.

Each puzzle asks you to question an assumption: compare what you see with what you remember, read instructions more carefully than usual, or try handling an object instead of only looking at it. The clues are in the game, and no puzzle depends on sound or on telling colours apart.

## Features

- One chapter, **The Mind Archive**, with three rooms and ten puzzles
- Observation, deduction, pattern, lateral thinking, perspective, sequence, symbol, hidden interaction, rule reversal and multi-stage puzzles
- Three hints for each puzzle: a gentle nudge, a direction, then a strong clue
- Procedurally built 3D rooms with dynamic lighting, shadows and dust particles
- Desktop and touch controls
- Automatic saving in the browser
- Settings for camera sensitivity, inverted vertical look, shadows and particles
- A completion screen showing puzzles solved, hints used and time played

## Technology

- HTML5 and CSS3
- Vanilla JavaScript with ES modules
- [Three.js](https://threejs.org/) 0.170.0, imported from the jsDelivr CDN
- Browser LocalStorage
- Google Fonts (Marcellus and Jost)

There is no backend, package installation or build step.

## Project structure

```text
MINDLOCK/
├── index.html        Layout, screens and script entry
├── style.css         Visual styling and responsive layouts
├── js/
│   ├── main.js       Initialization and coordination
│   ├── scene.js      3D world, movement, collision and raycasting
│   ├── puzzles.js    Puzzle definitions, validation, progression and hints
│   ├── ui.js         Menus, HUD, panels and player input
│   └── storage.js    Saving, loading, resetting and validation
└── README.md         This file
```

## How to play

### Online

Open the game's GitHub Pages address in a browser. Nothing needs to be installed. An internet connection is required to load the game and its libraries.

### On your own computer

Opening `index.html` by double-clicking it will not work, because browsers block ES modules loaded from local files. Serve the folder with any static web server. If Python is installed, run this inside the `MINDLOCK` folder:

```bash
python -m http.server 8000
```

Then visit `http://localhost:8000`. On some systems the command is `python3`.

## Deploying to GitHub Pages

1. Create a repository on GitHub, for example `mindlock`. On a free account, the repository must be public to use GitHub Pages.
2. Upload the **contents** of the `MINDLOCK` folder to the root of the repository, so that `index.html` is at the top level and the `js` folder keeps its name.
3. In the repository, open **Settings**, then **Pages**.
4. Under **Build and deployment**, set **Source** to **Deploy from a branch**.
5. Choose the `main` branch and the `/ (root)` folder, then select **Save**.
6. Wait for the deployment to finish. This can take several minutes. The Pages settings screen then shows the address, usually `https://YOUR-USERNAME.github.io/mindlock/`.

To upload with Git instead of the website, run these commands inside the `MINDLOCK` folder, replacing `YOUR-USERNAME`:

```bash
git init
git add .
git commit -m "Add MINDLOCK"
git branch -M main
git remote add origin https://github.com/YOUR-USERNAME/mindlock.git
git push -u origin main
```

If the page loads but the game does not start:

- Check file names and capitalisation. GitHub Pages is case-sensitive, so `Main.js` and `main.js` are different files.
- Check that all five JavaScript files are inside `js/`.
- Open the browser's developer console and look for failed requests.
- Reload without the cache after publishing an update.

## Desktop controls

| Action | Control |
| --- | --- |
| Move | `W` `A` `S` `D` or arrow keys |
| Capture the mouse | Click the game view |
| Look around | Move the captured mouse, or drag |
| Examine or use an object | `E`, or click while the mouse is captured |
| Puzzle panel | `Q` or the **Puzzle** button |
| Hint panel | `H` or the **Hints** button |
| Pause or resume | `P` or the **Pause** button |
| Release the mouse | `Esc` |
| Close a panel or dialog, or pause | `Esc` when the mouse is free |
| Submit a typed answer | `Enter` |

## Mobile controls

| Action | Control |
| --- | --- |
| Move | Joystick at the lower left |
| Look around | Drag on the game view |
| Examine or use an object | Tap it, or aim the crosshair and press **Interact** |
| Puzzle, hints and pause | Buttons in the on-screen display |

On phones in portrait orientation, the puzzle and hint panels open from the bottom of the screen. Landscape gives a wider view of the rooms.

## Puzzle progression

| Room | Puzzle | Title | Type |
| --- | --- | --- | --- |
| The First Room | 1 | The Faithful Photograph | Observation |
| The First Room | 2 | The Three Keepers | Logical deduction |
| The First Room | 3 | The Ninth Tile | Pattern recognition |
| False Reality | 4 | The Rightful Visitor | Lateral thinking |
| False Reality | 5 | Three Honest Shadows | Perspective |
| False Reality | 6 | The Torn Almanac | Sequence |
| False Reality | 7 | The Weight of Signs | Symbol relationships |
| The Contradiction | 8 | The Unwritten Page | Hidden interaction |
| The Contradiction | 9 | The Opposite Orders | Rule reversal |
| The Contradiction | 10 | The Archive of You | Final deduction |

- Puzzles are solved in order. Each one unlocks the next.
- Some are answered in the puzzle panel. Others are solved by handling objects in the room.
- Solving every puzzle in a room opens the way forward. Examine the door, or use **Enter the next room** in the puzzle panel.
- The final puzzle draws on what you learned in earlier rooms.
- Solving all ten completes the chapter.

## Saving

Progress is saved automatically in your browser's LocalStorage. It includes solved puzzles, unlocked rooms, your current room, partial puzzle progress, hints revealed and time played. **Continue** restores it.

| LocalStorage key | Contents |
| --- | --- |
| `mindlock_save_v1` | Game progress |
| `mindlock_save_v1_backup` | Copy of a damaged save, made before it is replaced |
| `mindlock_settings_v1` | Camera and graphics settings |

- **New Game** and **Restart chapter** ask for confirmation before erasing progress. Settings are kept.
- A save made by a newer version of the game is not overwritten during play.
- If the browser cannot write to storage, the game warns you and keeps progress only until the page is closed.
- Saves belong to one browser on one device. They do not sync.
- Clearing site data erases progress. Private browsing modes may discard it when closed.

## Performance

The game limits pixel density, reduces particle and shadow detail on touch devices, reuses geometry and materials, and stops rendering while paused or in the main menu.

If movement is not smooth:

1. Turn off **Shadows** in Settings.
2. Turn off **Atmospheric particles**.
3. Close other tabs and apps that use graphics.
4. Check that hardware acceleration is enabled in your browser.
5. Turn off battery saver mode if your device allows it.

## Browser compatibility

MINDLOCK needs WebGL 2 and modern JavaScript and CSS support. Based on the features it uses, aim for these versions or newer:

- Chrome or Edge 105
- Firefox 121
- Safari 15.4, including Safari on iOS

These are feature-based minimums, not the results of device testing.

- Touch devices do not capture the mouse. They use the joystick and drag controls.
- Content blockers or restricted networks may block jsDelivr, which stops the game from starting.
- If Google Fonts is blocked, fallback fonts are used.
- In-app browsers inside social or messaging apps may behave differently. Open the game in your main browser.

## Roadmap

These are ideas for future versions and are **not** part of the current game:

- Sound effects and ambient audio with volume controls
- Additional chapters and puzzles
- Returning to previously solved rooms
- Remappable keys and adjustable text size
- Exporting and importing save data
- Offline play with a locally hosted copy of Three.js

## Credits and project information

- **Project:** MINDLOCK, `MINDLOCK-V1`
- **Chapter:** The Mind Archive
- **3D library:** [Three.js](https://threejs.org/), MIT License
- **Fonts:** Marcellus and Jost, SIL Open Font License, served by Google Fonts
- **CDN:** [jsDelivr](https://www.jsdelivr.com/)

The rooms and objects are generated in code. The game uses no downloaded 3D models or image assets.

No license has been chosen for MINDLOCK's own code. Add a `LICENSE` file to state how others may use it.
