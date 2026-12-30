// Vraie 500e en 3D (three.js). Modèle « fiat 500 e » de CB1IFA, licence CC BY 4.0 :
// https://sketchfab.com/3d-models/fiat-500-e-a826111a55bf4fce8f70e53cf4600ad1
// Peinture, roues, feux et animations sont ajoutés ici. Construction : voir web/README.md.
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

const PAINT = 0x033430; // Fiat « Ocean Green » (code 5CE), relevé sur mon-code-peinture.com
const W = 390, H = 340;
const PORT = new THREE.Vector3(-1.14, 0.42, 0.8); // trappe de recharge, arrière droit
const still = matchMedia("(prefers-reduced-motion: reduce)");

let renderer, scene, camera, car, parts, svg, state, yaw = 145, frame = 0, popped = 0, last = 0, alertUntil = 0, wasLocked;

const std = (color, extra) => new THREE.MeshStandardMaterial({ color, side: THREE.DoubleSide, ...extra });
const mesh = (geometry, material, x = 0, y = 0, z = 0) => {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  return m;
};

function radial(inner) {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d"), grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, inner);
  grad.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

function flat(w, h, texture, y, extra) {
  const m = mesh(new THREE.PlaneGeometry(w, h),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, ...extra }), 0, y, 0);
  m.rotation.x = -Math.PI / 2;
  return m;
}

// Le fichier regroupe vitres, phares et feux dans un même maillage : on les sépare par position.
function split(geometry) {
  const g = geometry.toNonIndexed(), p = g.attributes.position, n = g.attributes.normal;
  const out = { glass: [[], []], head: [[], []], tail: [[], []] };
  for (let i = 0; i < p.count; i += 3) {
    const x = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3;
    const y = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3;
    const z = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3;
    const kind = z < -1.25 && y < 0.65 ? "head" : z > 1.2 && y < 0.75 && Math.abs(x) > 0.45 ? "tail" : "glass";
    for (let k = i; k < i + 3; k++) {
      out[kind][0].push(p.getX(k), p.getY(k), p.getZ(k));
      out[kind][1].push(n.getX(k), n.getY(k), n.getZ(k));
    }
  }
  return Object.fromEntries(Object.entries(out).map(([kind, [pos, nor]]) => {
    const b = new THREE.BufferGeometry();
    b.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    b.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    return [kind, b];
  }));
}

// Détails peints d'après des photos de la version La Prima, en unités du modèle.
const Y0 = -0.25, Y1 = 1.15, S = 512;

function canvas(u0, u1, paint) {
  const c = document.createElement("canvas");
  c.width = (u1 - u0) * S;
  c.height = (Y1 - Y0) * S;
  const g = c.getContext("2d");
  g.setTransform(S, 0, 0, -S, -u0 * S, Y1 * S); // on dessine en unités, y vers le haut
  g.lineCap = g.lineJoin = "round";
  paint(g);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

const line = (g, color, width, points) => {
  g.strokeStyle = color;
  g.lineWidth = width;
  g.beginPath();
  points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.stroke();
};
const area = (g, color, points) => {
  g.fillStyle = color;
  g.beginPath();
  points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.fill();
};
const oval = (g, x, y, rx, ry, color, width, a0 = 0, a1 = Math.PI * 2) => {
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, a0, a1);
  if (width) { g.strokeStyle = color; g.lineWidth = width; g.stroke(); } else { g.fillStyle = color; g.fill(); }
};

// Feux de jour : arc supérieur des phares et anneaux ovales.
function drl(g, color) {
  for (const s of [-1, 1]) {
    oval(g, s * 0.54, 0.355, 0.09, 0.085, color, 0.022, Math.PI * 0.12, Math.PI * 0.88);
    oval(g, s * 0.625, 0.205, 0.056, 0.064, color, 0.022);
  }
}

function front(g) {
  for (const s of [-1, 1]) {
    oval(g, s * 0.54, 0.355, 0.108, 0.1, "#0d1216");
    oval(g, s * 0.54, 0.345, 0.075, 0.062, "#8d9ea9", 0, Math.PI, Math.PI * 2); // reflet bas du projecteur
    line(g, "#c9d5dd", 0.012, [[s * 0.49, 0.345], [s * 0.59, 0.345]]);
    oval(g, s * 0.625, 0.205, 0.08, 0.088, "#0d1216");
    line(g, "#c9d1d8", 0.014, [[s * 0.14, 0.31], [s * 0.33, 0.31]]);
    line(g, "#c9d1d8", 0.01, [[s * 0.14, 0.287], [s * 0.3, 0.287]]);
    line(g, "#0b0d10", 0.018, [[s * 0.57, 0.07], [s * 0.63, -0.01]]);
  }
  drl(g, "#eef4f8");
  g.save();
  g.translate(0, 0.3);
  g.scale(-1 / S, -1 / S); // texte vu de face
  g.font = `900 ${0.105 * S}px system-ui, sans-serif`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.lineWidth = 6;
  g.strokeStyle = "#c9d1d8";
  g.strokeText("500", 0, 0);
  g.fillStyle = "#080a0c";
  g.fillText("500", 0, 0);
  g.restore();
  area(g, "#07090b", [[-0.5, 0.085], [0.5, 0.085], [0.4, -0.02], [0.22, -0.06], [-0.22, -0.06], [-0.4, -0.02]]);
  for (let y = -0.035; y < 0.08; y += 0.028)
    for (let x = -0.4; x <= 0.4; x += 0.035) oval(g, x, y, 0.006, 0.006, "#2b3137");
}

function rear(g) {
  for (const s of [-1, 1]) {
    g.fillStyle = "#c41f1a";
    g.beginPath();
    g.roundRect(s * 0.575 - 0.088, 0.36, 0.176, 0.235, 0.07);
    g.fill();
    g.fillStyle = "#1a0b0b";
    g.beginPath();
    g.roundRect(s * 0.575 - 0.046, 0.402, 0.092, 0.15, 0.04);
    g.fill();
    line(g, "#ff6a5e", 0.012, [[s * 0.575 - 0.02, 0.475], [s * 0.575 + 0.02, 0.475]]);
  }
  for (const [text, x, y, size] of [["F I A T", 0, 0.66, 0.065], ["500", 0.33, 0.425, 0.055]]) {
    g.save();
    g.translate(x, y);
    g.scale(1 / S, -1 / S);
    g.font = `700 ${size * S}px system-ui, sans-serif`;
    g.textAlign = "center";
    g.fillStyle = "#d5dce2";
    g.fillText(text, 0, 0);
    g.restore();
  }
  area(g, "#0a0c0e", [[-0.62, -0.2], [-0.52, 0.03], [0.52, 0.03], [0.62, -0.2]]);
  line(g, "#b81d18", 0.022, [[-0.08, -0.015], [0.08, -0.015]]);
}

// Lunette arrière : trapèze presque aussi large que le hayon, surmonté du becquet noir.
function rearWindow(g) {
  area(g, "#05080b", [[-0.52, 0.73], [0.52, 0.73], [0.45, 1.04], [-0.45, 1.04]]);
  area(g, "#13202b", [[-0.49, 0.75], [0.49, 0.75], [0.43, 1.01], [-0.43, 1.01]]);
  line(g, "#05080b", 0.014, [[-0.02, 0.77], [-0.3, 0.8]]); // essuie-glace
}

// Immatriculation et version (« 3+1 ») : lues dans local/perso.js, absentes du dépôt.
const perso = window.PERSO || {};

function plate() {
  const c = document.createElement("canvas");
  c.width = 520;
  c.height = 110;
  const g = c.getContext("2d");
  g.fillStyle = "#f7f8f8";
  g.fillRect(0, 0, 520, 110);
  g.fillStyle = "#153a9c";
  g.fillRect(0, 0, 50, 110);
  g.fillRect(470, 0, 50, 110);
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillStyle = "#fff";
  g.font = "700 34px system-ui, sans-serif";
  g.fillText("F", 25, 78);
  g.fillStyle = "#101214";
  g.font = "800 72px system-ui, sans-serif";
  g.fillText(perso.plate, 260, 58, 400);
  g.lineWidth = 5;
  g.strokeRect(2, 2, 516, 106);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// Pose une plaque contre la carrosserie (dir : -1 à l'avant, +1 à l'arrière), inclinée comme elle.
function placePlate(body, y, dir, material) {
  const ray = new THREE.Raycaster(), width = 0.46, height = 0.098;
  const depth = (x, h) => {
    ray.set(new THREE.Vector3(x, h, dir * 4), new THREE.Vector3(0, 0, -dir));
    const hit = ray.intersectObjects(body.children, false)[0];
    return hit ? Math.abs(hit.point.z) : 0;
  };
  const xs = [-width / 2, -width / 4, 0, width / 4, width / 2];
  const low = Math.max(...xs.map((x) => depth(x, y - height / 2)));
  const high = Math.max(...xs.map((x) => depth(x, y + height / 2)));
  if (!low || !high) return;
  const m = mesh(new THREE.PlaneGeometry(width, height), material, 0, y, dir * ((low + high) / 2 + 0.016));
  m.rotation.order = "YXZ";
  m.rotation.y = dir < 0 ? Math.PI : 0;
  m.rotation.x = Math.atan2(high - low, height);
  body.children.push(m);
}

// Profil : l'abscisse est la profondeur z du modèle (avant négatif).
function side(g, right) {
  area(g, "#07090b", [[0.41, 1.02], [0.3, 1.02], [0.28, 0.63], [0.44, 0.64]]); // montant central
  line(g, "#cdd5dc", 0.016, [[1.13, 0.565], [0.45, 0.56], [-0.2, 0.535], [-0.75, 0.5], [-1.15, 0.47]]); // liseré chromé
  line(g, "#0b1512", 0.009, [[0.45, 0.62], [0.47, 0.4], [0.44, 0.15], [0.36, -0.03], [-0.6, -0.05], [-0.68, 0.1], [-0.72, 0.62]]);
  line(g, "#cdd5dc", 0.026, [[0.23, 0.49], [0.38, 0.493]]); // poignée
  area(g, "#0a0c0e", [[0.72, -0.03], [-0.78, -0.045], [-0.76, -0.2], [0.7, -0.2]]); // bas de caisse
  if (right) {
    if (perso.trim === "3+1") line(g, "#0b1512", 0.009, [[0.47, 0.62], [0.82, 0.63], [0.87, 0.4], [0.82, 0.25], [0.68, 0.05], [0.42, -0.02]]); // petite porte arrière
    oval(g, 1.12, 0.45, 0.1, 0.075, "#0b1512", 0.009); // trappe de recharge
  }
}

// Ne garde que les triangles tournés vers la projection, avec les coordonnées de texture.
function project(geometry, keep, u, u0, u1) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  const p = g.attributes.position, n = g.attributes.normal, pos = [], nor = [], uv = [];
  for (let i = 0; i < p.count; i += 3) {
    if (!keep(p, n, i)) continue;
    for (let k = i; k < i + 3; k++) {
      pos.push(p.getX(k), p.getY(k), p.getZ(k));
      nor.push(n.getX(k), n.getY(k), n.getZ(k));
      uv.push((u(p, k) - u0) / (u1 - u0), (p.getY(k) - Y0) / (Y1 - Y0));
    }
  }
  const b = new THREE.BufferGeometry();
  b.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  b.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  b.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  return b;
}

function decorate(geometries) {
  const mean = (a, i, c) => (a[c](i) + a[c](i + 1) + a[c](i + 2)) / 3;
  const x = (p, k) => p.getX(k), z = (p, k) => p.getZ(k);
  const material = (map, Type = THREE.MeshStandardMaterial) => new Type({ map, transparent: true, depthWrite: false,
    side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    ...(Type === THREE.MeshStandardMaterial ? { metalness: 0.35, roughness: 0.35 } : {}) });
  const isFront = (p, n, i) => mean(p, i, "getZ") < -1.2 && mean(n, i, "getZ") < -0.3;
  const glow = material(canvas(-1, 1, (g) => drl(g, "#fffbe0")), THREE.MeshBasicMaterial);
  const views = [
    [material(canvas(-1, 1, front)), isFront, x, -1, 1],
    [glow, isFront, x, -1, 1],
    [material(canvas(-1, 1, rear)), (p, n, i) => mean(p, i, "getZ") > 1.15 && mean(n, i, "getZ") > 0.3, x, -1, 1],
    [new THREE.MeshStandardMaterial({ map: canvas(-1, 1, rearWindow), transparent: true, depthWrite: false, side: THREE.DoubleSide,
      metalness: 0.1, roughness: 0.45, envMapIntensity: 0.4, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }),
      (p, n, i) => mean(p, i, "getZ") > 0.6 && mean(p, i, "getY") > 0.68 && mean(n, i, "getZ") > 0.12, x, -1, 1],
    [material(canvas(-2, 2, (g) => side(g, true))), (p, n, i) => mean(p, i, "getX") > 0.5 && mean(n, i, "getX") > 0.45, z, -2, 2],
    [material(canvas(-2, 2, (g) => side(g, false))), (p, n, i) => mean(p, i, "getX") < -0.5 && mean(n, i, "getX") < -0.45, z, -2, 2],
  ];
  const group = new THREE.Group(), glows = [];
  for (const geometry of geometries) {
    for (const [mat, keep, u, u0, u1] of views) {
      const m = mesh(project(geometry, keep, u, u0, u1), mat);
      group.add(m);
      if (mat === glow) glows.push(m);
    }
  }
  return { group, glows };
}

// Jante noire à rayons fins, extrémités polies (La Prima).
function wheel(x, side) {
  const g = new THREE.Group();
  const disc = (r, width, material, z) => {
    const m = mesh(new THREE.CylinderGeometry(r, r, width, 40), material, 0, 0, z);
    m.rotation.x = Math.PI / 2;
    g.add(m);
  };
  const black = std(0x15181c, { metalness: 0.7, roughness: 0.35 });
  const alloy = std(0xdfe5ea, { metalness: 0.9, roughness: 0.25 });
  disc(0.315, 0.22, std(0x0c0d0f, { roughness: 0.95 }), 0);
  disc(0.245, 0.02, std(0x07080a, { roughness: 0.6 }), side * 0.112);
  for (let i = 0; i < 24; i++) {
    const a = (i * Math.PI * 2) / 24;
    for (const [len, at, material] of [[0.15, 0.125, black], [0.045, 0.213, alloy]]) {
      const spoke = mesh(new THREE.BoxGeometry(0.016, len, 0.014), material, -Math.sin(a) * at, Math.cos(a) * at, side * 0.126);
      spoke.rotation.z = a;
      g.add(spoke);
    }
  }
  disc(0.06, 0.03, black, side * 0.13);
  disc(0.02, 0.035, alloy, side * 0.132);
  g.add(mesh(new THREE.TorusGeometry(0.243, 0.01, 8, 48), alloy, 0, 0, side * 0.125));
  g.position.set(x, -0.03, side * 0.7);
  return g;
}

function build(gltf) {
  const paint = new THREE.MeshPhysicalMaterial({ color: PAINT, metalness: 0.45, roughness: 0.38,
    clearcoat: 1, clearcoatRoughness: 0.15, side: THREE.DoubleSide });
  const glass = std(0x16242f, { metalness: 0.7, roughness: 0.08, emissive: 0x000000 });
  const head = std(0xdfe8ef, { metalness: 0.4, roughness: 0.15, emissive: 0x000000 });
  const tail = std(0xa8251f, { roughness: 0.25, emissive: 0x300000 });
  const meshes = [];
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((o) => { if (o.isMesh) meshes.push(o); });

  const body = new THREE.Group(), geometries = [];
  for (const o of meshes) {
    const geometry = o.geometry.clone().applyMatrix4(o.matrixWorld);
    geometries.push(geometry);
    if (o.material.name === meshes[0].material.name) body.add(mesh(geometry, paint));
    else {
      const s = split(geometry);
      body.add(mesh(s.glass, glass), mesh(s.head, head), mesh(s.tail, tail));
    }
  }
  body.updateMatrixWorld(true);
  const plates = new THREE.MeshStandardMaterial({ map: plate(), roughness: 0.5, side: THREE.DoubleSide });
  const shell = new THREE.Group();
  shell.children = [...body.children]; // carrosserie seule, pour poser les plaques
  let front = null, back = null;
  if (perso.plate) {
    placePlate(shell, 0.075, -1, plates);
    front = shell.children.length > body.children.length ? shell.children.pop() : null;
    placePlate(shell, 0.48, 1, plates);
    back = shell.children.length > body.children.length ? shell.children.pop() : null;
  }
  const decor = decorate(geometries);
  body.add(decor.group);
  for (const m of [front, back]) if (m) body.add(m);
  body.rotation.y = -Math.PI / 2; // avant de la voiture vers +x
  car.add(body);

  car.add(mesh(new THREE.BoxGeometry(2.9, 0.42, 0.9), std(0x0b0e11, { roughness: 1 }), 0, 0.12, 0));
  for (const x of [-1.06, 1.155]) for (const side of [-1, 1]) car.add(wheel(x, side));

  const beam = new THREE.MeshBasicMaterial({ color: 0xfff1a0, transparent: true, opacity: 0.22,
    depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
  const beams = new THREE.Group();
  for (const side of [-0.55, 0.55]) {
    const cone = mesh(new THREE.ConeGeometry(0.42, 1.9, 24, 1, true), beam, 2.6, 0.22, side);
    cone.rotation.z = Math.PI / 2 - 0.08;
    beams.add(cone);
  }

  const foot = new THREE.Vector3(-2.1, -0.32, 1.7);
  const curve = new THREE.CatmullRomCurve3([PORT, new THREE.Vector3(-1.3, 0.1, 1.15),
    new THREE.Vector3(-1.5, -0.3, 1.25), foot]);
  const cable = new THREE.Group();
  const dot = mesh(new THREE.SphereGeometry(0.055, 16, 12), new THREE.MeshBasicMaterial({ color: 0x8fe0b0 }));
  cable.add(mesh(new THREE.TubeGeometry(curve, 48, 0.028, 10), std(0x2f6b50)),
    mesh(new THREE.SphereGeometry(0.075, 16, 12), std(0x8fe0b0, { emissive: 0x2f7a55 }), PORT.x, PORT.y, PORT.z), dot);
  car.add(beams, cable);

  parts = { glass, head, beams, cable, dot, curve, glows: decor.glows };
}

function draw(time) {
  frame = 0;
  if (!parts || !state) return;
  // Animation limitée à environ 25 images par seconde pour ménager la batterie.
  if (moving() && time - last < 40) { frame = requestAnimationFrame(draw); return; }
  last = time;
  const t = still.matches ? 0 : time / 1000;
  const pulse = 0.5 + 0.5 * Math.sin(t * 4);
  car.rotation.y = -THREE.MathUtils.degToRad(yaw);

  parts.head.emissive.set(state.lights ? 0xfff2a8 : 0x000000);
  parts.beams.visible = !!state.lights;
  for (const m of parts.glows) m.visible = !!state.lights;
  parts.cable.visible = !!state.plugged;
  parts.dot.visible = !!state.charging;
  if (state.charging) parts.curve.getPointAt(1 - ((t * 0.6) % 1), parts.dot.position);

  const unlocked = state.locked === false;
  parts.glass.emissive.set(unlocked ? 0xff9a3c : state.heating ? state.air : 0x000000);
  parts.glass.emissiveIntensity = unlocked ? 0.15 + 0.45 * pulse : 0.2 + 0.3 * pulse;
  parts.halo.visible = !!state.heating;
  if (state.heating) {
    parts.halo.material.color.set(state.air);
    parts.halo.material.opacity = 0.45 + 0.45 * pulse;
  }
  renderer.render(scene, camera);
  if (moving()) frame = requestAnimationFrame(draw);
}

const moving = () => !still.matches && (state.heating || state.charging || Date.now() < alertUntil);
const redraw = () => { last = 0; if (!frame) frame = requestAnimationFrame(draw); };

function init(overlay) {
  svg = overlay;
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 3));
  renderer.toneMapping = THREE.NeutralToneMapping;
  const canvas = renderer.domElement;
  canvas.id = "carcanvas";
  svg.before(canvas);

  scene = new THREE.Scene();
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  const sun = new THREE.DirectionalLight(0xffffff, 1.4);
  sun.position.set(2, 4, 3);
  scene.add(sun);
  camera = new THREE.PerspectiveCamera(24, W / H, 0.1, 60);
  camera.position.set(0, 3.4, 10);
  camera.lookAt(0, 0.35, 0);
  camera.setViewOffset(W, H, 0, -55, W, H); // la voiture reste sous le bandeau d'informations

  car = new THREE.Group();
  car.add(flat(4.6, 2.6, radial("rgba(0,0,0,.6)"), -0.335));
  scene.add(car);

  const resize = () => {
    const { clientWidth: w, clientHeight: h } = svg.parentElement;
    if (!w) return;
    renderer.setSize(w, h, false);
    camera.aspect = W / H;
    // Même cadrage que le calque SVG (preserveAspectRatio « meet »).
    const k = Math.min(w / W, h / H), fw = w / k, fh = h / k;
    camera.setViewOffset(W, H, (W - fw) / 2, (H - fh) / 2 - 55, fw, fh);
    redraw();
  };
  new ResizeObserver(resize).observe(svg.parentElement);

  new GLTFLoader().load("models/fiat500e.glb", (gltf) => {
    build(gltf);
    const halo = flat(4.4, 2.7, radial("rgba(255,255,255,1)"), -0.34, { blending: THREE.NormalBlending });
    parts.halo = halo;
    car.add(halo);
    snapshot();
    canvas.dataset.ready = "1";
    resize();
  });
}

// Photo de la voiture personnalisée, gardée sur le téléphone pour l'écran de connexion.
function snapshot() {
  const ratio = renderer.getPixelRatio();
  for (const m of [parts.halo, parts.beams, parts.cable, ...parts.glows]) m.visible = false;
  car.rotation.y = -THREE.MathUtils.degToRad(125);
  renderer.setPixelRatio(1);
  renderer.setSize(1280, 880, false);
  camera.setViewOffset(W, H, 40, 95, 320, 220);
  renderer.render(scene, camera);
  try { localStorage.setItem("hero", renderer.domElement.toDataURL("image/png")); } catch { /* place insuffisante */ }
  renderer.setPixelRatio(ratio);
}

// Calque SVG : souffle d'air et cadenas.
function overlay() {
  const nodes = [];
  if (state.heating) [-35, 0, 35].forEach((dx, i) => nodes.push(
    `<path d="M${195 + dx} 150 q-9 -10 0 -20 q9 -10 0 -20" fill="none" stroke="${state.air}" stroke-width="4" stroke-linecap="round" class="wave w${i}"/>`));
  if (state.locked != null) {
    const color = state.locked ? "#8fe0b0" : "#ffb866";
    nodes.push(`<g class="${Date.now() - popped < 500 ? "pop" : ""}">
      <circle cx="348" cy="120" r="24" fill="${state.locked ? "#153a2a" : "#3a2715"}"/>
      <rect x="338" y="118" width="20" height="15" rx="3" fill="${color}"/>
      <path d="${state.locked ? "M341 118 v-5 a7 7 0 0 1 14 0 v5" : "M341 118 v-8 a7 7 0 0 1 14 0 v2"}" fill="none" stroke="${color}" stroke-width="3"/></g>`);
  }
  const html = nodes.join("");
  if (svg.dataset.html !== html) svg.innerHTML = svg.dataset.html = html;
}

window.drawCar = (target, newYaw, newState) => {
  if (!renderer) {
    try { init(target); } catch { renderer = null; return; } // pas de WebGL : la carte reste affichée
  }
  yaw = newYaw;
  state = newState;
  if (state.popLock) popped = Date.now();
  // Les vitres clignotent quelques secondes quand les portes apparaissent déverrouillées.
  if (state.locked === false && wasLocked !== false) alertUntil = Date.now() + 5000;
  wasLocked = state.locked;
  overlay();
  redraw();
};
