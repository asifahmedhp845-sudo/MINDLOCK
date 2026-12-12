/**
 * MINDLOCK-V1 : js/scene.js
 * Three.js world: rooms, player movement, collision and raycasting.
 * Input listeners live in ui.js. main.js forwards input to this controller.
 *
 * createGameScene({
 *   container,                        element that receives the canvas
 *   onObjectInteract(objectId),
 *   onRoomChange(roomId),
 *   onNotification({type, message}),
 *   onFocusChange(objectId, title)    optional. objectId is null when nothing
 *                                     is targeted. title is set for landmarks
 *                                     and "" for puzzle objects.
 * })
 *
 * Beyond the basic controller: move({x, y}), look({dx, dy}),
 * interact({x, y}), syncState(puzzleManager.getSceneState()),
 * applySettings(settings) and describe(objectId) for landmark text.
 */

import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js';

const HALF = 7;                 // rooms are 14 x 14 units
const HEIGHT = 4.6;
const EYE = 1.65;
const RADIUS = 0.35;
const SPEED = 2.8;
const REACH = 3.6;
const LOOK_SPEED = 0.0024;
const PI = Math.PI;
const GOLD = 0xc2a66b;
const BLUE = 0x5aa9ff;

/** Examinable scenery and doors. Puzzle objects use p1- to p10- IDs. */
const LANDMARKS = Object.freeze({
  clock: ['Antique clock', 'The pendulum keeps a patient rhythm. The hands have not moved.'],
  painting_1: ['Painting of a tower', 'A tower with no door.'],
  painting_2: ['Painting of the sea', 'A horizon that sits slightly askew.'],
  painting_3: ['Painting of a corridor', 'A corridor that seems to lead back to this room.'],
  door_1: ['Stone door', 'It opens when every lock in this room is solved.'],
  table: ['Side table', 'Old wood, arranged with care.'],
  hidden_clue_1: ['Brass token', 'Stamped on it: "Compare before you believe."'],
  mirror: ['Clouded mirror', 'The glass is too clouded to show anyone.'],
  symbol_wall: ['Symbol wall', 'Signs of growth, weather and sky, carved side by side.'],
  chair: ['Impossible chair', 'Nobody could sit in it. It was never meant for sitting.'],
  shadow_object: ['Veiled solid', 'Its shape is hidden. Its shadows are not.'],
  door_2: ['Mirrored door', 'It opens when this room has nothing left to hide.'],
  central_machine: ['Archive engine', 'Rings turn around a core, remembering.'],
  symbol_alpha: ['Alpha pillar', 'The first of things.'],
  symbol_beta: ['Beta pillar', 'What follows the first.'],
  symbol_gamma: ['Gamma pillar', 'What follows what follows.'],
  final_door: ['Vault arch', 'The arch bears one word: REMEMBER.']
});

/* ---------- Canvas drawing ---------- */

function polygon(ctx, cx, cy, radius, sides, inner = radius, start = -PI / 2) {
  const count = inner === radius ? sides : sides * 2;
  ctx.beginPath();
  for (let i = 0; i < count; i += 1) {
    const r = i % 2 && inner !== radius ? inner : radius;
    const a = start + (i * PI * 2) / count;
    ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
  ctx.closePath();
}

function line(ctx, ...points) {
  ctx.beginPath();
  for (let i = 0; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
  ctx.stroke();
}

function circle(ctx, x, y, r, fill = false) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, PI * 2);
  if (fill) ctx.fill();
  else ctx.stroke();
}

/** Symbols differ by shape, never by colour alone. */
function drawSymbol(ctx, name, x, y, r) {
  ctx.lineWidth = Math.max(3, r * 0.12);
  ctx.strokeStyle = ctx.fillStyle = '#e3cc97';
  ctx.lineCap = ctx.lineJoin = 'round';

  if (name === 'circle') circle(ctx, x, y, r);
  if (name === 'square') ctx.strokeRect(x - r * 0.85, y - r * 0.85, r * 1.7, r * 1.7);
  if (name === 'triangle') { polygon(ctx, x, y, r, 3); ctx.stroke(); }
  if (name === 'star') { polygon(ctx, x, y, r, 5, r * 0.45); ctx.fill(); }
  if (name === 'sun') {
    circle(ctx, x, y, r * 0.45, true);
    for (let i = 0; i < 8; i += 1) {
      const a = (i * PI) / 4;
      line(ctx, x + Math.cos(a) * r * 0.65, y + Math.sin(a) * r * 0.65,
        x + Math.cos(a) * r, y + Math.sin(a) * r);
    }
  }
  if (name === 'moon') {
    ctx.beginPath();
    ctx.arc(x, y, r, PI * 0.35, PI * 1.65);
    ctx.quadraticCurveTo(x - r * 0.25, y, x + Math.cos(PI * 0.35) * r, y + Math.sin(PI * 0.35) * r);
    ctx.fill();
  }
  if (name === 'eye') {
    ctx.beginPath();
    ctx.moveTo(x - r, y);
    ctx.quadraticCurveTo(x, y - r, x + r, y);
    ctx.quadraticCurveTo(x, y + r, x - r, y);
    ctx.stroke();
    circle(ctx, x, y, r * 0.25, true);
  }
  if (name === 'seed') {
    ctx.beginPath();
    ctx.ellipse(x, y, r * 0.45, r * 0.75, 0.5, 0, PI * 2);
    ctx.stroke();
    line(ctx, x - r * 0.2, y + r * 0.35, x + r * 0.2, y - r * 0.35);
  }
  if (name === 'rain') {
    for (const dx of [-0.6, 0, 0.6]) {
      line(ctx, x + dx * r + r * 0.15, y - r * 0.6, x + dx * r - r * 0.15, y);
      line(ctx, x + dx * r, y + r * 0.3, x + dx * r - r * 0.15, y + r * 0.7);
    }
  }
  if (name === 'tree') {
    polygon(ctx, x, y - r * 0.2, r * 0.8, 3);
    ctx.stroke();
    line(ctx, x, y + r * 0.2, x, y + r);
  }
  if (name === 'fire') {
    ctx.beginPath();
    ctx.moveTo(x, y - r);
    ctx.bezierCurveTo(x + r * 1.1, y, x + r * 0.7, y + r, x, y + r);
    ctx.bezierCurveTo(x - r * 0.9, y + r, x - r * 0.8, y + r * 0.1, x - r * 0.35, y - r * 0.25);
    ctx.quadraticCurveTo(x, y, x, y - r);
    ctx.stroke();
  }
}

function drawText(ctx, lines, w, h) {
  const step = h / (lines.length + 1);
  ctx.fillStyle = '#eee9de';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  lines.forEach((text, i) => {
    let size = Math.min(step * 0.75, h * 0.3);
    ctx.font = `${size}px Georgia, serif`;
    const width = ctx.measureText(text).width;
    if (width > w * 0.86) size *= (w * 0.86) / width;
    ctx.font = `${size}px Georgia, serif`;
    ctx.fillText(text, w / 2, step * (i + 1));
  });
}

/* ---------- Factory ---------- */

export function createGameScene(options = {}) {
  const { container, onObjectInteract, onRoomChange, onNotification, onFocusChange } = options;
  if (!(container instanceof HTMLElement)) {
    throw new Error('createGameScene needs a container element.');
  }

  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const renderer = new THREE.WebGLRenderer({ antialias: !coarse, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, coarse ? 1.5 : 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x08090b);
  scene.fog = new THREE.Fog(0x08090b, 9, 24);
  const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 40);
  camera.rotation.order = 'YXZ';

  const listeners = new AbortController();
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();

  let room = null;
  let roomId = null;
  let sceneState = { puzzles: {}, unlockedRooms: ['room1'] };
  let settings = { shadows: true, particles: true };
  let running = false;
  let paused = false;
  let movementEnabled = true;
  let cameraEnabled = true;
  let destroyed = false;
  let lastTime = null;
  let focusTimer = 0;
  let focused = null;

  const input = { x: 0, y: 0 };
  const velocity = { x: 0, z: 0 };
  const view = { yaw: 0, pitch: 0, targetYaw: 0, targetPitch: 0 };

  function report(name, ...args) {
    const callback = { onObjectInteract, onRoomChange, onNotification, onFocusChange }[name];
    try {
      callback?.(...args);
    } catch (error) {
      console.error(`MINDLOCK scene: ${name} failed.`, error);
    }
  }

  /* ---------- Room construction kit ---------- */

  function createKit() {
    const root = new THREE.Group();
    const cache = new Map();
    const owned = new Set();
    const colliders = [];
    const animators = [];
    const lights = [];

    const track = (resource) => { owned.add(resource); return resource; };

    function cached(key, make) {
      if (!cache.has(key)) cache.set(key, track(make()));
      return cache.get(key);
    }

    const mat = (color, extra = {}) => cached(`m${color}${JSON.stringify(extra)}`,
      () => new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0.1, ...extra }));
    const brass = () => mat(GOLD, { metalness: 0.75, roughness: 0.35 });
    const wood = () => mat(0x3a281c, { roughness: 0.65 });
    const stone = () => mat(0x34363d, { roughness: 0.95 });
    const dark = () => mat(0x111216);
    const glow = (color) => mat(color, { emissive: color, emissiveIntensity: 1.4 });
    const hidden = () => cached('hit', () => new THREE.MeshBasicMaterial({ visible: false }));

    function add(parent, geometry, material, x = 0, y = 0, z = 0) {
      const object = new THREE.Mesh(geometry, material);
      object.position.set(x, y, z);
      object.castShadow = object.receiveShadow = true;
      parent.add(object);
      return object;
    }

    const box = (p, w, h, d, m, x, y, z) => add(p,
      cached(`b${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d)), m, x, y, z);
    const cyl = (p, top, bottom, h, m, x, y, z, sides = 20) => add(p,
      cached(`c${top},${bottom},${h},${sides}`, () => new THREE.CylinderGeometry(top, bottom, h, sides)),
      m, x, y, z);
    const ball = (p, r, m, x, y, z) => add(p,
      cached(`s${r}`, () => new THREE.SphereGeometry(r, 20, 14)), m, x, y, z);
    const torus = (p, r, tube, m, x, y, z) => add(p,
      cached(`t${r},${tube}`, () => new THREE.TorusGeometry(r, tube, 10, 48)), m, x, y, z);

    /** A positioned group. Giving it an id makes everything inside clickable. */
    function group(parent, x, y, z, rotation = 0, id = null) {
      const g = new THREE.Group();
      g.position.set(x, y, z);
      g.rotation.y = rotation;
      if (id) g.userData.objectId = id;
      parent.add(g);
      return g;
    }

    /** A flat surface painted with a 2D canvas. */
    function panel(parent, w, h, x, y, z, draw, background = '#17181d') {
      const canvas = document.createElement('canvas');
      const scale = Math.min(256, 1024 / Math.max(w, h));
      canvas.width = Math.round(w * scale);
      canvas.height = Math.round(h * scale);
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = background;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      draw(ctx, canvas.width, canvas.height);
      const map = track(new THREE.CanvasTexture(canvas));
      map.colorSpace = THREE.SRGBColorSpace;
      map.anisotropy = 4;
      const material = track(new THREE.MeshStandardMaterial({
        map, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.45, roughness: 0.9
      }));
      const geometry = cached(`p${w},${h}`, () => new THREE.PlaneGeometry(w, h));
      return add(parent, geometry, material, x, y, z);
    }

    const sign = (parent, lines, w, h, x, y, z) => panel(parent, w, h, x, y, z,
      (ctx, cw, ch) => drawText(ctx, lines, cw, ch));

    function framed(parent, w, h, x, y, z, draw, background) {
      box(parent, w + 0.14, h + 0.14, 0.06, brass(), x, y, z);
      return panel(parent, w, h, x, y, z + 0.035, draw, background);
    }

    const block = (x, z, w, d) => colliders.push([x - w / 2, x + w / 2, z - d / 2, z + d / 2]);

    function pedestal(x, z, height = 0.95, rotation = 0, id = null) {
      const g = group(root, x, 0, z, rotation, id);
      box(g, 0.8, 0.1, 0.8, stone(), 0, 0.05, 0);
      box(g, 0.55, height - 0.2, 0.55, stone(), 0, height / 2, 0);
      box(g, 0.75, 0.1, 0.75, brass(), 0, height - 0.05, 0);
      block(x, z, 0.8, 0.8);
      return g;
    }

    function pointLight(color, intensity, x, y, z) {
      const light = new THREE.PointLight(color, intensity, 14, 1.8);
      light.position.set(x, y, z);
      root.add(light);
      lights.push(light);
      return light;
    }

    return {
      root, owned, colliders, animators, lights, track, cached, mat, brass, wood, stone,
      dark, glow, hidden, add, box, cyl, ball, torus, group, panel, sign, framed,
      block, pedestal, pointLight
    };
  }

  function buildShell(k, { floor, wall, accent }) {
    const { root } = k;

    const floorCanvas = document.createElement('canvas');
    floorCanvas.width = floorCanvas.height = 256;
    const ctx = floorCanvas.getContext('2d');
    ctx.fillStyle = floor;
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 900; i += 1) {
      ctx.fillStyle = `rgba(255,255,255,${Math.random() * 0.05})`;
      ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
    }
    ctx.strokeStyle = '#08090b';
    ctx.lineWidth = 5;
    ctx.strokeRect(0, 0, 256, 256);
    ctx.strokeStyle = 'rgba(194,166,107,0.28)';
    ctx.lineWidth = 2;
    ctx.strokeRect(14, 14, 228, 228);
    const map = k.track(new THREE.CanvasTexture(floorCanvas));
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(7, 7);

    const ground = k.add(root,
      k.track(new THREE.PlaneGeometry(14, 14)),
      k.track(new THREE.MeshStandardMaterial({ map, roughness: 0.55, metalness: 0.2 })));
    ground.rotation.x = -PI / 2;
    ground.castShadow = false;

    k.box(root, 14.4, 0.2, 14.4, k.dark(), 0, HEIGHT + 0.1, 0).castShadow = false;

    for (const [x, z, rotation] of [[0, -HALF, 0], [-HALF, 0, PI / 2], [HALF, 0, -PI / 2], [0, HALF, PI]]) {
      const side = k.group(root, x, 0, z, rotation);
      k.box(side, 14.4, HEIGHT, 0.2, k.mat(wall), 0, HEIGHT / 2, -0.1);
      k.box(side, 14, 0.28, 0.08, k.wood(), 0, 0.14, 0.04);
      k.box(side, 14, 0.06, 0.05, k.brass(), 0, 1.05, 0.025);
      k.box(side, 14, 0.12, 0.12, k.wood(), 0, HEIGHT - 0.3, 0.06);
      for (const px of [-5.8, 5.8]) k.box(side, 0.35, HEIGHT, 0.14, k.stone(), px, HEIGHT / 2, 0.07);
    }

    for (const z of [-3.5, 0, 3.5]) k.box(root, 14, 0.18, 0.3, k.wood(), 0, HEIGHT - 0.09, z);

    root.add(new THREE.HemisphereLight(0xbfc8dd, 0x3a2f22, 1.25));

    const key = new THREE.SpotLight(0xffe2b0, 90, 20, 1.25, 0.7, 1.6);
    key.position.set(1.5, HEIGHT - 0.25, 2);
    key.target.position.set(0, 0, -1);
    key.shadow.mapSize.set(coarse ? 512 : 1024, coarse ? 512 : 1024);
    key.shadow.bias = -0.0015;
    key.castShadow = settings.shadows;
    root.add(key, key.target);
    k.lights.push(key);

    k.pointLight(0xffc77a, 16, -4.5, 3.4, -4);
    k.pointLight(accent, 14, 4.5, 3.4, -4);
    k.pointLight(0xffd9a0, 12, 0, 3.6, 4.5);

    for (const x of [-4.5, 4.5]) {
      k.cyl(root, 0.015, 0.015, 0.8, k.brass(), x, HEIGHT - 0.4, -4, 6);
      k.ball(root, 0.14, k.glow(0xffc77a), x, HEIGHT - 0.85, -4).castShadow = false;
    }
  }

  function buildDoor(k, id, x, z, rotation) {
    const g = k.group(k.root, x, 0, z, rotation, id);
    k.box(g, 2.3, 3.3, 0.1, k.glow(0x1c4a78), 0, 1.65, 0.05);
    const leaf = k.group(g, 0, 0, 0.16);
    k.box(leaf, 2, 3, 0.14, k.wood(), 0, 1.5, 0);
    for (const y of [0.55, 1.5, 2.45]) k.box(leaf, 2.05, 0.1, 0.18, k.brass(), 0, y, 0);
    k.ball(leaf, 0.09, k.brass(), 0.7, 1.3, 0.14);
    for (const px of [-1.25, 1.25]) k.box(g, 0.28, 3.45, 0.4, k.stone(), px, 1.72, 0.2);
    k.box(g, 2.8, 0.3, 0.45, k.stone(), 0, 3.5, 0.22);
    return (open) => { leaf.position.y = open ? 2.55 : 0; };
  }

  function buildLever(k, id, symbol, x, z, rotation) {
    const g = k.group(k.root, x, 0, z, rotation, id);
    k.box(g, 0.6, 1, 0.12, k.stone(), 0, 1.35, 0.06);
    k.panel(g, 0.42, 0.42, 0, 2.12, 0.08, (ctx, w, h) => drawSymbol(ctx, symbol, w / 2, h / 2, w * 0.36));
    const pivot = k.group(g, 0, 1.35, 0.14);
    k.box(pivot, 0.08, 0.08, 0.45, k.brass(), 0, 0, 0.2);
    k.ball(pivot, 0.1, k.brass(), 0, 0, 0.44);
    pivot.rotation.x = -0.6;
    return (raised) => { pivot.rotation.x = raised ? -0.6 : 0.6; };
  }

  function buildNote(k, id, x, z, rotation) {
    const g = k.pedestal(x, z, 0.95, rotation, id);
    const paper = k.panel(g, 0.45, 0.55, 0, 0.965, 0, (ctx, w, h) => {
      ctx.fillStyle = '#3b3326';
      for (let y = h * 0.2; y < h * 0.85; y += h * 0.09) {
        ctx.fillRect(w * 0.14, y, w * (0.5 + Math.random() * 0.22), 3);
      }
    }, '#cdbf9e');
    paper.rotation.x = -PI / 2;
  }

  /* ---------- Room 1: The First Room ---------- */

  function buildRoom1(k) {
    const { root } = k;
    buildShell(k, { floor: '#1c1a18', wall: 0x24242a, accent: BLUE });
    const openDoor = buildDoor(k, 'door_1', 0, -HALF, 0);

    // Side table against the west wall. Local +x is the viewer's right.
    const table = k.group(root, -6.4, 0, 0, PI / 2, 'table');
    k.box(table, 2.4, 0.1, 0.8, k.wood(), 0, 0.85, 0);
    for (const x of [-1.1, 1.1]) {
      for (const z of [-0.32, 0.32]) k.box(table, 0.09, 0.8, 0.09, k.wood(), x, 0.4, z);
    }
    k.block(-6.45, 0, 1, 2.6);

    const candles = k.group(table, -0.88, 0.9, 0, 0, 'p1-candles');
    [-0.16, 0, 0.16].forEach((x, i) => {
      k.cyl(candles, 0.045, 0.045, 0.28, k.mat(0xded3b8), x, 0.14, 0);
      if (i < 2) k.ball(candles, 0.035, k.glow(0xffa64d), x, 0.32, 0).scale.y = 1.7;
    });
    k.box(candles, 0.5, 0.45, 0.2, k.hidden(), 0, 0.22, 0);

    const glass = k.group(table, -0.28, 0.9, 0, 0, 'p1-hourglass');
    const clear = k.mat(0x9fc4de, { transparent: true, opacity: 0.3 });
    k.cyl(glass, 0.03, 0.12, 0.18, clear, 0, 0.11, 0);
    k.cyl(glass, 0.12, 0.03, 0.18, clear, 0, 0.29, 0);
    k.cyl(glass, 0.04, 0.1, 0.09, k.mat(0xc9a35c), 0, 0.07, 0);
    for (const y of [0.01, 0.39]) k.cyl(glass, 0.14, 0.14, 0.03, k.brass(), 0, y, 0);

    const book = k.group(table, 0.24, 0.9, 0, 0, 'p1-book');
    k.box(book, 0.36, 0.09, 0.46, k.mat(0x4b2630), 0, 0.05, 0);
    k.box(book, 0.33, 0.06, 0.02, k.mat(0xd8ccb0), 0.01, 0.05, 0.23);

    const cup = k.group(table, 0.82, 0.9, 0, 0, 'p1-cup-key');
    k.cyl(cup, 0.1, 0.075, 0.2, k.mat(0xb9bcc4, { metalness: 0.6 }), -0.07, 0.1, 0);
    k.torus(cup, 0.055, 0.015, k.brass(), -0.18, 0.11, 0);
    const key = k.group(cup, 0.2, 0.02, 0.05);
    k.torus(key, 0.05, 0.016, k.brass(), 0, 0, -0.08).rotation.x = PI / 2;
    k.box(key, 0.025, 0.02, 0.18, k.brass(), 0, 0, 0.05);
    k.box(key, 0.06, 0.02, 0.025, k.brass(), 0.03, 0, 0.11);
    k.box(cup, 0.6, 0.3, 0.4, k.hidden(), 0.03, 0.14, 0);

    const photo = k.group(root, -6.93, 2.15, 0, PI / 2, 'p1-photograph');
    k.framed(photo, 1.6, 0.8, 0, 0, 0, (ctx, w, h) => {
      const base = h * 0.78;
      ctx.fillStyle = '#6d5a3c';
      ctx.fillRect(w * 0.04, base, w * 0.92, h * 0.07);
      ctx.fillStyle = '#e8dcc0';
      [0.09, 0.15, 0.21].forEach((x, i) => {
        ctx.fillStyle = '#e8dcc0';
        ctx.fillRect(w * x, base - h * 0.3, w * 0.025, h * 0.3);
        if (i < 2) {
          ctx.fillStyle = '#ffae57';
          circle(ctx, w * (x + 0.012), base - h * 0.37, h * 0.04, true);
        }
      });
      ctx.strokeStyle = '#e8dcc0';
      ctx.lineWidth = 4;
      line(ctx, w * 0.32, base - h * 0.4, w * 0.44, base - h * 0.4, w * 0.32, base,
        w * 0.44, base, w * 0.32, base - h * 0.4);
      ctx.fillStyle = '#c9a35c';
      polygon(ctx, w * 0.38, base - h * 0.08, h * 0.08, 3);
      ctx.fill();
      ctx.fillStyle = '#8c4a58';
      ctx.fillRect(w * 0.5, base - h * 0.1, w * 0.13, h * 0.1);
      // Key on the LEFT of the cup.
      ctx.strokeStyle = '#e3cc97';
      circle(ctx, w * 0.71, base - h * 0.04, h * 0.035);
      line(ctx, w * 0.73, base - h * 0.04, w * 0.78, base - h * 0.04, w * 0.78, base);
      ctx.fillStyle = '#c4c7cf';
      ctx.fillRect(w * 0.83, base - h * 0.22, w * 0.08, h * 0.22);
      circle(ctx, w * 0.92, base - h * 0.12, h * 0.05);
    }, '#2b2418');

    // Three keepers on the east side.
    const keepers = [['p2-owl', 'OWL', -3], ['p2-stag', 'STAG', -1], ['p2-raven', 'RAVEN', 1]];
    for (const [id, name, z] of keepers) {
      const g = k.pedestal(5.4, z, 0.95, -PI / 2, id);
      k.sign(g, [name], 0.45, 0.2, 0, 0.6, 0.285);
      k.box(g, 0.5, 0.24, 0.38, k.wood(), 0, 1.07, 0);
      k.box(g, 0.08, 0.1, 0.03, k.brass(), 0, 1.09, 0.2);
      const figure = k.group(g, 0, 1.19, 0);
      if (name === 'OWL') {
        k.ball(figure, 0.17, k.stone(), 0, 0.18, 0).scale.y = 1.25;
        k.ball(figure, 0.13, k.stone(), 0, 0.48, 0);
        for (const x of [-0.07, 0.07]) {
          k.cyl(figure, 0, 0.04, 0.11, k.stone(), x, 0.62, 0, 6);
          k.ball(figure, 0.03, k.brass(), x, 0.5, 0.12);
        }
      } else if (name === 'STAG') {
        k.box(figure, 0.18, 0.22, 0.4, k.brass(), 0, 0.28, -0.05);
        for (const x of [-0.06, 0.06]) {
          k.box(figure, 0.04, 0.2, 0.04, k.brass(), x, 0.1, 0.09);
          k.box(figure, 0.04, 0.2, 0.04, k.brass(), x, 0.1, -0.19);
          const antler = k.cyl(figure, 0.012, 0.018, 0.28, k.brass(), x * 2, 0.72, 0.14, 6);
          antler.rotation.z = -x * 9;
        }
        k.box(figure, 0.09, 0.26, 0.09, k.brass(), 0, 0.45, 0.13);
        k.box(figure, 0.12, 0.11, 0.2, k.brass(), 0, 0.58, 0.19);
      } else {
        k.ball(figure, 0.15, k.dark(), 0, 0.2, 0).scale.z = 1.4;
        k.ball(figure, 0.1, k.dark(), 0, 0.37, 0.14);
        k.cyl(figure, 0, 0.04, 0.14, k.brass(), 0, 0.36, 0.28, 8).rotation.x = PI / 2;
        k.box(figure, 0.12, 0.03, 0.25, k.dark(), 0, 0.17, -0.27).rotation.x = -0.35;
      }
    }
    const keeperPlaque = k.pedestal(3.9, 2.8, 1.2, -PI / 2, 'p2-plaque');
    k.sign(keeperPlaque, ['THE THREE', 'KEEPERS'], 0.65, 0.4, 0, 1.45, 0);

    const mural = k.group(root, -4, 2.1, -6.92, 0, 'p3-mural');
    const tiles = [['circle', 1], ['triangle', 2], ['square', 3], ['triangle', 3],
      ['square', 1], ['circle', 2], ['square', 2], ['circle', 3], null];
    k.framed(mural, 2.1, 2.1, 0, 0, 0, (ctx, w) => {
      const cell = w / 3;
      tiles.forEach((tile, i) => {
        const x = (i % 3) * cell;
        const y = Math.floor(i / 3) * cell;
        ctx.fillStyle = tile ? '#24262e' : '#050507';
        ctx.fillRect(x + 6, y + 6, cell - 12, cell - 12);
        if (!tile) return;
        drawSymbol(ctx, tile[0], x + cell / 2, y + cell * 0.4, cell * 0.22);
        for (let n = 0; n < tile[1]; n += 1) {
          ctx.fillRect(x + cell * 0.3, y + cell * (0.68 + n * 0.08), cell * 0.4, cell * 0.035);
        }
      });
    });
    const inscription = k.group(root, -2.1, 1.6, -6.9, 0, 'p3-inscription');
    k.framed(inscription, 0.9, 0.5, 0, 0, 0,
      (ctx, w, h) => drawText(ctx, ['No row and no', 'column repeats.'], w, h));

    // Antique clock with a swinging pendulum.
    const clock = k.group(root, 5.7, 0, -5.7, -PI / 4, 'clock');
    k.box(clock, 0.8, 2.3, 0.45, k.wood(), 0, 1.15, 0);
    k.box(clock, 0.95, 0.55, 0.55, k.wood(), 0, 2.55, 0);
    k.panel(clock, 0.45, 0.45, 0, 2.55, 0.285, (ctx, w) => {
      ctx.strokeStyle = '#221a10';
      ctx.lineWidth = 6;
      circle(ctx, w / 2, w / 2, w * 0.42);
      line(ctx, w / 2, w * 0.2, w / 2, w / 2, w * 0.72, w * 0.62);
    }, '#d8ccb0');
    k.box(clock, 0.5, 1.2, 0.02, k.dark(), 0, 1.2, 0.23);
    const pendulum = k.group(clock, 0, 1.75, 0.27);
    k.box(pendulum, 0.03, 0.85, 0.02, k.brass(), 0, -0.42, 0);
    k.ball(pendulum, 0.12, k.brass(), 0, -0.9, 0).scale.z = 0.3;
    k.animators.push((t) => { pendulum.rotation.z = Math.sin(t * 2) * 0.14; });
    k.block(5.7, -5.7, 1.1, 1.1);

    const scenes = [
      (ctx, w, h) => { ctx.fillStyle = '#8b8f9c'; ctx.fillRect(w * 0.38, h * 0.2, w * 0.24, h * 0.7); },
      (ctx, w, h) => { ctx.fillStyle = '#31546e'; ctx.fillRect(0, h * 0.55, w, h * 0.45); },
      (ctx, w, h) => {
        ctx.strokeStyle = '#c2a66b';
        for (let i = 1; i < 5; i += 1) ctx.strokeRect(i * w * 0.09, i * h * 0.09, w * (1 - i * 0.18), h * (1 - i * 0.18));
      }
    ];
    scenes.forEach((draw, i) => {
      const g = k.group(root, 3 - i * 3, 2.4, 6.92, PI, `painting_${i + 1}`);
      k.framed(g, 1.2, 1.5, 0, 0, 0, draw, '#232833');
    });

    const token = k.group(root, -5.8, 0, 5.8, 0, 'hidden_clue_1');
    k.cyl(token, 0.16, 0.16, 0.04, k.brass(), 0, 0.02, 0);
    k.box(token, 0.5, 0.3, 0.5, k.hidden(), 0, 0.15, 0);

    return (states, unlocked) => openDoor(unlocked.includes('room2'));
  }

  /* ---------- Room 2: False Reality ---------- */

  function buildRoom2(k) {
    const { root } = k;
    buildShell(k, { floor: '#161a22', wall: 0x1f242f, accent: 0x7fbcff });
    const openDoor = buildDoor(k, 'door_2', 0, -HALF, 0);

    const big = k.group(root, -6.92, 2, -3.3, PI / 2, 'mirror');
    k.box(big, 2, 3, 0.08, k.brass(), 0, 0, 0);
    k.box(big, 1.8, 2.8, 0.04, k.mat(0x56616f, { metalness: 0.9, roughness: 0.3 }), 0, 0, 0.05);

    const portrait = (id, z, book) => {
      const g = k.group(root, -6.92, 2, z, PI / 2, id);
      k.framed(g, 0.95, 1.35, 0, 0, 0, (ctx, w, h) => {
        ctx.fillStyle = '#a89a80';
        circle(ctx, w / 2, h * 0.32, w * 0.17, true);
        polygon(ctx, w / 2, h * 0.82, w * 0.4, 3);
        ctx.fill();
        ctx.fillStyle = '#3b2d22';
        if (book) ctx.fillRect(w * 0.32, h * 0.68, w * 0.36, h * 0.12);
        else ctx.fillRect(w * 0.3, h * 0.17, w * 0.4, h * 0.09);
      }, '#2a2420');
    };
    portrait('p4-portrait-scholar', -1.2, true);
    portrait('p4-portrait-warden', 0.4, false);

    const covered = k.group(root, -6.92, 2, 2, PI / 2, 'p4-covered-frame');
    k.framed(covered, 0.95, 1.35, 0, 0, 0, (ctx, w, h) => {
      const shine = ctx.createLinearGradient(0, 0, w, h);
      shine.addColorStop(0, '#9db4c8');
      shine.addColorStop(1, '#3a4656');
      ctx.fillStyle = shine;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = 'rgba(12,14,18,0.6)';
      circle(ctx, w / 2, h * 0.36, w * 0.18, true);
      ctx.fillRect(w * 0.24, h * 0.56, w * 0.52, h * 0.44);
      ctx.fillStyle = '#ffffff';
      for (const x of [0.43, 0.57]) circle(ctx, w * x, h * 0.34, w * 0.022, true);
    });
    const cloth = k.group(covered, 0, 0, 0.1);
    for (let i = -3; i <= 3; i += 1) {
      k.box(cloth, 0.17, 1.55, i % 2 ? 0.05 : 0.09, k.mat(0x4a2f3a, { roughness: 1 }), i * 0.165, -0.03, 0);
    }

    const visitor = k.group(root, -6.92, 1.7, 4.4, PI / 2, 'p4-plaque');
    k.framed(visitor, 1, 0.55, 0, 0, 0,
      (ctx, w, h) => drawText(ctx, ['THE RIGHTFUL', 'VISITOR'], w, h));

    // Perspective: a veiled solid and three viewpoints.
    const veil = k.pedestal(0, -1.2, 0.9, 0, 'shadow_object');
    k.cyl(veil, 0.18, 0.46, 0.85, k.mat(0x2b2233, { roughness: 1 }), 0, 1.32, 0, 9);

    const marks = [
      ['p5-mark-above', 'circle', 'ABOVE', -2.4, -1.2, -PI / 2],
      ['p5-mark-front', 'square', 'FRONT', 0, 1.2, 0],
      ['p5-mark-side', 'triangle', 'SIDE', 2.4, -1.2, PI / 2]
    ];
    for (const [id, shape, label, x, z, rotation] of marks) {
      const g = k.group(root, x, 0, z, rotation, id);
      k.cyl(g, 0.5, 0.5, 0.02, k.brass(), 0, 0.01, 0, 32);
      k.box(g, 0.05, 1.1, 0.05, k.brass(), 0, 0.55, 0);
      k.panel(g, 0.6, 0.7, 0, 1.4, 0.04, (ctx, w, h) => {
        drawSymbol(ctx, shape, w / 2, h * 0.42, w * 0.3);
        ctx.fillStyle = '#eee9de';
        ctx.textAlign = 'center';
        ctx.font = `${h * 0.12}px Georgia, serif`;
        ctx.fillText(label, w / 2, h * 0.9);
      });
      k.block(x, z, 0.5, 0.5);
    }
    const viewPlaque = k.pedestal(2.4, 1.6, 1.05, 0, 'p5-plaque');
    k.sign(viewPlaque, ['THREE HONEST', 'SHADOWS'], 0.7, 0.4, 0, 1.28, 0);

    // Almanac scraps and levers.
    buildNote(k, 'p6-note-a', -4.6, 3.8, 0.6);
    buildNote(k, 'p6-note-b', 4.6, 4, -0.6);
    buildNote(k, 'p6-note-c', -3.2, -4.6, 0.2);
    const names = ['seed', 'rain', 'tree', 'fire'];
    const levers = names.map((name, i) => buildLever(k, `p6-lever-${name}`, name, 2.7 - i * 1.8, HALF, PI));

    // Three balance scales on the east side.
    const scale = (id, z, left, right, tilt) => {
      const g = k.pedestal(5.3, z, 0.85, -PI / 2, id);
      k.cyl(g, 0.03, 0.05, 0.75, k.brass(), 0, 1.2, 0);
      k.box(g, 1.3, 0.04, 0.04, k.brass(), 0, 1.57, 0).rotation.z = tilt;
      [[-0.6, left], [0.6, right]].forEach(([x, items]) => {
        const y = 1.57 + Math.sin(tilt) * x;
        k.box(g, 0.012, 0.36, 0.012, k.brass(), x, y - 0.18, 0);
        k.cyl(g, 0.27, 0.2, 0.04, k.brass(), x, y - 0.36, 0);
        items.forEach((symbol, i) => {
          const size = items.length > 2 ? 0.16 : 0.22;
          k.panel(g, size, size, x + (i - (items.length - 1) / 2) * size * 1.05, y - 0.34 + size / 2, 0.02,
            (ctx, w, h) => drawSymbol(ctx, symbol, w / 2, h / 2, w * 0.4));
        });
      });
      k.box(g, 1.7, 0.8, 0.3, k.hidden(), 0, 1.3, 0);
    };
    scale('p7-scale-one', -3.4, ['sun'], ['moon', 'moon'], 0);
    scale('p7-scale-two', -1.2, ['moon'], ['star', 'star', 'star'], 0);
    scale('p7-scale-three', 1, ['sun', 'star'], [], 0.24);

    const symbols = k.group(root, -4, 2.2, -6.92, 0, 'symbol_wall');
    k.framed(symbols, 2.6, 1.3, 0, 0, 0, (ctx, w, h) => {
      ['seed', 'rain', 'tree', 'fire', 'sun', 'moon', 'star', 'eye'].forEach((name, i) => {
        drawSymbol(ctx, name, w * (0.14 + (i % 4) * 0.24), h * (i < 4 ? 0.28 : 0.72), h * 0.16);
      });
    });

    const chair = k.group(root, 5, 0, -5, -PI / 4, 'chair');
    const tilted = k.group(chair, 0, 0.25, 0);
    tilted.rotation.z = 0.28;
    k.box(tilted, 0.9, 0.12, 0.9, k.wood(), 0, 1.1, 0);
    k.box(tilted, 0.9, 2.2, 0.12, k.wood(), 0, 2.2, -0.4);
    for (const x of [-0.38, 0.38]) {
      k.box(tilted, 0.1, 1.2, 0.1, k.wood(), x, 0.5, 0.38);
      k.box(tilted, 0.1, 0.9, 0.1, k.wood(), x, 0.65, -0.38);
    }
    k.block(5, -5, 1.6, 1.6);

    return (states, unlocked) => {
      const uncovered = Boolean(states['puzzle-04']?.uncovered || states['puzzle-04']?.solved);
      cloth.visible = !uncovered;
      const lever = states['puzzle-06'] || {};
      levers.forEach((set, i) => set(!(lever.solved || lever.pressed?.includes(names[i]))));
      openDoor(unlocked.includes('room3'));
    };
  }

  /* ---------- Room 3: The Contradiction ---------- */

  function buildRoom3(k) {
    const { root } = k;
    buildShell(k, { floor: '#1a1519', wall: 0x282129, accent: BLUE });

    // Vault inside an arch.
    const arch = k.group(root, 0, 0, -HALF, 0, 'final_door');
    k.torus(arch, 1.7, 0.2, k.stone(), 0, 1.8, 0.15);
    k.box(arch, 3.9, 0.25, 0.7, k.stone(), 0, 0.12, 0.35);
    k.sign(arch, ['REMEMBER'], 1.6, 0.35, 0, 3.95, 0.3);
    const behind = k.group(arch, 0, 1.8, 0.03);
    k.cyl(behind, 1.5, 1.5, 0.04, k.mat(0x8fa6bb, { metalness: 0.9, roughness: 0.2 }), 0, 0, 0, 40).rotation.x = PI / 2;
    const vault = k.group(arch, 0, 1.8, 0.22, 0, 'p10-vault');
    k.cyl(vault, 1.5, 1.5, 0.2, k.mat(0x3d3f47, { metalness: 0.7, roughness: 0.4 }), 0, 0, 0, 40).rotation.x = PI / 2;
    k.torus(vault, 0.55, 0.05, k.brass(), 0, 0, 0.14);
    for (const a of [0, PI / 3, -PI / 3]) k.box(vault, 1.1, 0.07, 0.07, k.brass(), 0, 0, 0.14).rotation.z = a;
    const bolts = [0.95, -0.95].map((y) => k.box(vault, 0.8, 0.14, 0.1, k.brass(), 0, y, 0.14));

    const riddle = k.group(root, -3.2, 0, -5.9, 0.25, 'p10-riddle');
    k.box(riddle, 1.1, 2.3, 0.35, k.stone(), 0, 1.15, 0);
    k.sign(riddle, ['I.', 'II.', 'III.', 'IV.'], 0.8, 1.4, 0, 1.45, 0.18);
    k.block(-3.2, -5.9, 1.3, 0.7);

    const ledger = k.pedestal(3.2, -5.4, 1, -0.3, 'p10-ledger');
    for (const x of [-0.19, 0.19]) {
      const page = k.box(ledger, 0.37, 0.05, 0.5, k.mat(0xcdbf9e), x, 1.04, 0);
      page.rotation.z = x * 0.7;
    }

    // Writing desk against the west wall.
    const desk = k.group(root, -6.4, 0, -1.5, PI / 2);
    const top = k.group(desk, 0, 0, 0, 0, 'p8-desk');
    k.box(top, 1.8, 0.08, 0.9, k.wood(), 0, 0.9, 0);
    for (const x of [-0.84, 0.84]) k.box(top, 0.1, 0.86, 0.85, k.wood(), x, 0.43, 0);
    k.box(top, 1.6, 0.8, 0.05, k.wood(), 0, 0.45, -0.4);

    const paper = (id, x, draw, color) => {
      const g = k.group(desk, x, 0.945, 0.05, 0, id);
      const sheet = k.panel(g, 0.42, 0.52, 0, 0, 0, draw, color);
      sheet.rotation.x = -PI / 2;
      return g;
    };
    const writing = (ctx, w, h) => {
      ctx.fillStyle = '#3b3326';
      for (let y = h * 0.18; y < h * 0.85; y += h * 0.1) ctx.fillRect(w * 0.15, y, w * 0.68, 3);
    };
    paper('p8-note', -0.45, writing, '#cdbf9e');
    const blank = paper('p8-blank-page', 0.35, () => {}, '#d9d1bd');
    const faint = k.panel(blank, 0.36, 0.44, 0, 0.004, 0, (ctx, w, h) => {
      ctx.fillStyle = '#4a4234';
      drawText(ctx, ['believe', 'the', 'opposite'], w, h);
      ctx.globalCompositeOperation = 'source-in';
      ctx.fillStyle = '#4a4234';
      ctx.fillRect(0, 0, w, h);
    }, 'rgba(0,0,0,0)');
    faint.rotation.x = -PI / 2;
    faint.material.transparent = true;
    faint.material.emissiveIntensity = 0;

    const drawer = k.group(desk, -0.45, 0.74, 0.1, 0, 'p8-drawer');
    k.box(drawer, 0.62, 0.16, 0.68, k.mat(0x4a3322), 0, 0, 0);
    k.box(drawer, 0.2, 0.03, 0.03, k.brass(), 0, 0, 0.355);
    const lens = k.group(drawer, 0, 0.11, 0.24);
    k.torus(lens, 0.08, 0.016, k.brass(), 0, 0, 0).rotation.x = PI / 2;
    k.box(lens, 0.14, 0.025, 0.03, k.brass(), 0.15, 0, 0);

    const latch = k.group(desk, 0.45, 0.66, 0.1, 0, 'p8-latch');
    k.box(latch, 0.2, 0.12, 0.08, k.brass(), 0, 0, 0);
    k.box(latch, 0.04, 0.2, 0.04, k.brass(), 0, 0.12, -0.02);

    const chair = k.group(desk, 0.45, 0, 0.72, 0, 'p8-chair');
    k.box(chair, 0.6, 0.08, 0.55, k.wood(), 0, 0.52, 0);
    k.box(chair, 0.6, 0.7, 0.07, k.wood(), 0, 0.9, 0.25);
    for (const x of [-0.25, 0.25]) {
      for (const z of [-0.22, 0.22]) k.box(chair, 0.06, 0.5, 0.06, k.wood(), x, 0.25, z);
    }
    for (const x of [0.2, 0.7]) {
      const scratch = k.torus(desk, 0.55, 0.008, k.mat(0x8c8476), x, 0.01, 0.7);
      scratch.rotation.x = -PI / 2;
      scratch.scale.set(1, 0.7, 1);
    }
    k.block(-6.45, -1.5, 1.1, 2);

    // Reversal levers and seal on the east wall.
    const names = ['sun', 'star', 'moon', 'eye'];
    const levers = names.map((name, i) => buildLever(k, `p9-lever-${name}`, name, HALF, -2.4 + i * 1.5, -PI / 2));
    const orders = k.group(root, 6.92, 2, -4.4, -PI / 2, 'p9-plaque');
    k.framed(orders, 1.3, 0.8, 0, 0, 0,
      (ctx, w, h) => drawText(ctx, ['THE OPPOSITE', 'ORDERS'], w, h));
    const seal = k.group(root, 6.92, 1.5, 4, -PI / 2, 'p9-seal');
    k.cyl(seal, 0.45, 0.45, 0.12, k.mat(0x6b2b2b), 0, 0, 0.06, 32).rotation.x = PI / 2;
    k.torus(seal, 0.45, 0.04, k.brass(), 0, 0, 0.12);
    k.sign(seal, ['DO NOT', 'PRESS'], 0.55, 0.4, 0, 0, 0.13);

    // Archive engine.
    const machine = k.group(root, 0, 0, -1, 0, 'central_machine');
    k.cyl(machine, 0.9, 1.1, 0.35, k.stone(), 0, 0.17, 0, 8);
    k.cyl(machine, 0.12, 0.2, 1.1, k.brass(), 0, 0.9, 0);
    const rings = [0.95, 0.72, 0.5].map((r) => k.torus(machine, r, 0.035, k.brass(), 0, 2, 0));
    const core = k.ball(machine, 0.2, k.glow(BLUE), 0, 2, 0);
    k.pointLight(BLUE, 7, 0, 2, -1);
    k.animators.push((t) => {
      rings[0].rotation.set(t * 0.3, t * 0.2, 0);
      rings[1].rotation.set(0, t * 0.45, t * 0.3);
      rings[2].rotation.set(t * 0.6, 0, t * 0.4);
      core.scale.setScalar(1 + Math.sin(t * 2) * 0.08);
    });
    k.block(0, -1, 2.1, 2.1);

    for (const [id, letter, x, z] of [['symbol_alpha', 'α', -3, -3], ['symbol_beta', 'β', 3, -3], ['symbol_gamma', 'γ', -3, 2]]) {
      const g = k.pedestal(x, z, 1.1, 0, id);
      k.sign(g, [letter], 0.45, 0.5, 0, 1.36, 0);
    }

    // Memories of earlier rooms.
    ['THE FIRST ROOM', 'FALSE REALITY'].forEach((text, i) => {
      const g = k.group(root, i ? -2.5 : 2.5, 2.2, 6.92, PI);
      k.framed(g, 1.8, 1, 0, 0, 0, (ctx, w, h) => {
        drawSymbol(ctx, i ? 'moon' : 'sun', w / 2, h * 0.38, h * 0.22);
        ctx.fillStyle = '#a3a099';
        ctx.textAlign = 'center';
        ctx.font = `${h * 0.13}px Georgia, serif`;
        ctx.fillText(text, w / 2, h * 0.86);
      });
    });

    return (states) => {
      const desk8 = states['puzzle-08'] || {};
      const done8 = Boolean(desk8.solved);
      const moved = Boolean(desk8.chairMoved || done8);
      chair.position.set(moved ? 1.25 : 0.45, 0, moved ? 1 : 0.72);
      latch.visible = moved;
      drawer.position.z = desk8.drawerOpen || done8 ? 0.55 : 0.1;
      lens.visible = !(desk8.lensTaken || done8);
      faint.visible = done8;

      const orders9 = states['puzzle-09'] || {};
      const goal = { sun: false, star: true, moon: true, eye: true };
      const start = { sun: true, star: false, moon: false, eye: true };
      const values = orders9.solved ? goal : { ...start, ...orders9.levers };
      levers.forEach((set, i) => set(values[names[i]]));

      const final = states['puzzle-10'] || {};
      bolts[0].position.x = final.stage || final.solved ? 0.55 : 0;
      bolts[1].position.x = final.solved ? -0.55 : 0;
      vault.position.x = final.solved ? 2.9 : 0;
    };
  }

  const BUILDERS = { room1: buildRoom1, room2: buildRoom2, room3: buildRoom3 };

  /* ---------- Dust particles ---------- */

  const particleCount = coarse ? 90 : 220;
  const positions = new Float32Array(particleCount * 3);
  for (let i = 0; i < particleCount; i += 1) {
    positions.set([(Math.random() - 0.5) * 13, Math.random() * HEIGHT, (Math.random() - 0.5) * 13], i * 3);
  }
  const dustGeometry = new THREE.BufferGeometry();
  dustGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const dustMaterial = new THREE.PointsMaterial({
    color: 0xd9c9a0, size: 0.018, transparent: true, opacity: 0.5, depthWrite: false
  });
  const dust = new THREE.Points(dustGeometry, dustMaterial);
  scene.add(dust);

  function updateDust(dt) {
    if (!dust.visible) return;
    for (let i = 1; i < positions.length; i += 3) {
      positions[i] -= dt * 0.05;
      if (positions[i] < 0) positions[i] = HEIGHT;
    }
    dustGeometry.attributes.position.needsUpdate = true;
  }

  /* ---------- Raycasting ---------- */

  function isShown(object) {
    for (let node = object; node; node = node.parent) if (!node.visible) return false;
    return true;
  }

  /** The nearest visible surface decides, so walls and furniture block the view. */
  function pick(ndcX = 0, ndcY = 0) {
    if (!room) return null;
    camera.updateMatrixWorld();
    raycaster.setFromCamera(pointer.set(ndcX, ndcY), camera);
    const hits = raycaster.intersectObject(room.kit.root, true).filter((hit) => isShown(hit.object));
    if (!hits.length) return null;
    for (let node = hits[0].object; node; node = node.parent) {
      if (node.userData.objectId) return { id: node.userData.objectId, distance: hits[0].distance };
    }
    return null;
  }

  function setFocus(id) {
    if (id === focused) return;
    focused = id;
    report('onFocusChange', id, id ? LANDMARKS[id]?.[0] || '' : '');
  }

  function updateFocus() {
    const hit = pick();
    setFocus(hit && hit.distance <= REACH ? hit.id : null);
  }

  /* ---------- Movement ---------- */

  function isFree(x, z) {
    const limit = HALF - 0.45;
    if (Math.abs(x) > limit || Math.abs(z) > limit) return false;
    return !room.kit.colliders.some(([minX, maxX, minZ, maxZ]) =>
      x > minX - RADIUS && x < maxX + RADIUS && z > minZ - RADIUS && z < maxZ + RADIUS);
  }

  function updatePlayer(dt) {
    const turn = 1 - Math.exp(-25 * dt);
    view.yaw += (view.targetYaw - view.yaw) * turn;
    view.pitch += (view.targetPitch - view.pitch) * turn;
    camera.rotation.set(view.pitch, view.yaw, 0);

    const moveX = movementEnabled ? input.x : 0;
    const moveY = movementEnabled ? input.y : 0;
    const sin = Math.sin(view.yaw);
    const cos = Math.cos(view.yaw);
    const blend = 1 - Math.exp(-12 * dt);
    velocity.x += ((moveX * cos - moveY * sin) * SPEED - velocity.x) * blend;
    velocity.z += ((-moveX * sin - moveY * cos) * SPEED - velocity.z) * blend;

    // Each axis is tested separately so the player slides along obstacles.
    const nextX = camera.position.x + velocity.x * dt;
    if (isFree(nextX, camera.position.z)) camera.position.x = nextX;
    const nextZ = camera.position.z + velocity.z * dt;
    if (isFree(camera.position.x, nextZ)) camera.position.z = nextZ;
  }

  /* ---------- Loop and sizing ---------- */

  function render() {
    if (!destroyed && room) renderer.render(scene, camera);
  }

  function frame(time) {
    const dt = lastTime === null ? 0 : Math.min((time - lastTime) / 1000, 0.05);
    lastTime = time;
    if (!room) return;
    updatePlayer(dt);
    updateDust(dt);
    for (const animate of room.kit.animators) animate(time / 1000);
    focusTimer += dt;
    if (focusTimer > 0.1) {
      focusTimer = 0;
      updateFocus();
    }
    render();
  }

  function updateLoop() {
    lastTime = null;
    renderer.setAnimationLoop(running && !paused && !destroyed ? frame : null);
  }

  function resize() {
    const width = container.clientWidth;
    const height = container.clientHeight;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    // Widen the vertical view on portrait screens.
    camera.fov = camera.aspect < 1 ? 82 : 68;
    camera.updateProjectionMatrix();
    render();
  }

  const observer = new ResizeObserver(resize);
  observer.observe(container);

  renderer.domElement.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    report('onNotification', { type: 'error', message: 'The 3D view was interrupted. Reload if it does not return.' });
  }, { signal: listeners.signal });
  renderer.domElement.addEventListener('webglcontextrestored', render, { signal: listeners.signal });

  /* ---------- Controller ---------- */

  function disposeRoom() {
    if (!room) return;
    scene.remove(room.kit.root);
    room.kit.lights.forEach((light) => light.dispose());
    room.kit.owned.forEach((resource) => resource.dispose());
    room = null;
  }

  function applyState() {
    room?.apply(sceneState.puzzles || {}, sceneState.unlockedRooms || ['room1']);
  }

  function setRoom(nextRoomId) {
    if (destroyed || !Object.hasOwn(BUILDERS, nextRoomId)) {
      console.error(`MINDLOCK scene: cannot load room "${nextRoomId}".`);
      return false;
    }
    setFocus(null);
    disposeRoom();
    const kit = createKit();
    const apply = BUILDERS[nextRoomId](kit);
    room = { kit, apply };
    roomId = nextRoomId;
    scene.add(kit.root);
    applyState();

    camera.position.set(0, EYE, 5);
    view.yaw = view.targetYaw = 0;
    view.pitch = view.targetPitch = -0.08;
    camera.rotation.set(view.pitch, 0, 0);
    velocity.x = velocity.z = 0;
    resize();
    render();
    report('onRoomChange', roomId);
    return true;
  }

  return {
    start() {
      if (destroyed) return;
      if (!room) setRoom('room1');
      running = true;
      paused = false;
      resize();
      updateLoop();
    },
    stop() {
      running = false;
      input.x = input.y = 0;
      setFocus(null);
      updateLoop();
    },
    setRoom,
    getCurrentRoom: () => roomId,
    setPaused(value) {
      paused = Boolean(value);
      if (paused) input.x = input.y = velocity.x = velocity.z = 0;
      updateLoop();
    },
    setMovementEnabled(enabled) {
      movementEnabled = Boolean(enabled);
      if (!movementEnabled) velocity.x = velocity.z = 0;
    },
    setCameraEnabled(enabled) { cameraEnabled = Boolean(enabled); },
    move({ x = 0, y = 0 } = {}) {
      input.x = Number.isFinite(x) ? x : 0;
      input.y = Number.isFinite(y) ? y : 0;
    },
    look({ dx = 0, dy = 0 } = {}) {
      if (!cameraEnabled || paused || !Number.isFinite(dx + dy)) return;
      view.targetYaw -= dx * LOOK_SPEED;
      view.targetPitch = Math.max(-1.35, Math.min(1.35, view.targetPitch - dy * LOOK_SPEED));
    },
    /** Targets the crosshair, or a tapped point given in client pixels. */
    interact({ x = null, y = null } = {}) {
      if (paused || !room) return null;
      let ndcX = 0;
      let ndcY = 0;
      if (Number.isFinite(x) && Number.isFinite(y)) {
        const rect = renderer.domElement.getBoundingClientRect();
        ndcX = ((x - rect.left) / rect.width) * 2 - 1;
        ndcY = -((y - rect.top) / rect.height) * 2 + 1;
      }
      const hit = pick(ndcX, ndcY);
      if (!hit) return null;
      if (hit.distance > REACH) {
        report('onNotification', { type: 'info', message: 'Move closer.' });
        return null;
      }
      report('onObjectInteract', hit.id);
      return hit.id;
    },
    syncState(state) {
      if (!state) return;
      sceneState = state;
      applyState();
      render();
    },
    applySettings(next = {}) {
      settings = {
        shadows: next.shadows ?? settings.shadows,
        particles: next.particles ?? settings.particles
      };
      dust.visible = settings.particles;
      room?.kit.lights.forEach((light) => {
        if (light.isSpotLight) light.castShadow = settings.shadows;
      });
      render();
    },
    describe(objectId) {
      const entry = LANDMARKS[objectId];
      return entry ? { title: entry[0], message: entry[1] } : null;
    },
    destroy() {
      if (destroyed) return;
      running = false;
      updateLoop();
      destroyed = true;
      observer.disconnect();
      listeners.abort();
      disposeRoom();
      dustGeometry.dispose();
      dustMaterial.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    }
  };
}
