// Synapse view: a few neurons, slowed down about a thousand times, to show how signals cross
// synapses and how enough input adds up to an action potential. Educational, not to scale.
import * as THREE from 'three';
import { OrbitControls } from './vendor/OrbitControls.js';
import { PR, membrane, setPulses, taperTube, withAlong, branch, seeded, glowTexture, bloomComposer } from './syn_common.js';
import { Closeup } from './syn_closeup.js';

const $ = id => document.getElementById(id);
const V = (x, y, z = 0) => new THREE.Vector3(x, y, z);
const V_REST = -70, V_TH = -55, V_PEAK = 40, V_AHP = -80;
const params = new URLSearchParams(location.search);
const HOSTED = params.has('host');
if (HOSTED) $('ctl').style.display = 'none'; else document.body.classList.add('standalone');

// ------------------------------------------------------------------ main scene
const stage = $('stage');
let renderer;
try { renderer = new THREE.WebGLRenderer({ antialias: true }); }
catch (e) { $('cap').innerHTML = '<span>WebGL is not available on this machine.</span>'; throw e; }
renderer.setClearColor(0x050403);
stage.prepend(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 400);
camera.position.set(4, 1.5, 34);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, -0.5, 0); controls.enableDamping = true; controls.minDistance = 6; controls.maxDistance = 70;
let userHold = 0; controls.addEventListener('start', () => { userHold = 8; });
let fx = null; bloomComposer(renderer, scene, camera, 0.5, 0.4, 0.55).then(c => { fx = c; resize(); });

const rnd = seeded(21);
const GOLD = { base: 0x5e4718, rim: 0xC9A04A, glow: 0xFFD98A, texture: 3.2 };
const NEIGH = { base: 0x452c15, rim: 0xB0743F, glow: 0xFFC27A, texture: 3.2 };
const INH = { base: 0x26334f, rim: 0x7F98C8, glow: 0xC8D8FF, texture: 3.2 };
const MYELIN = { base: 0x6a6150, rim: 0xBDB196, glow: 0xFFF6E0, texture: 5 };
const add = o => (scene.add(o), o);

// cell body: a smooth pyramid-shaped body
const somaGeo = new THREE.IcosahedronGeometry(1.15, 6);
{ const p = somaGeo.attributes.position, v = V(0, 0);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const up = Math.max(v.y, 0) / 1.15;
    v.y *= v.y > 0 ? 1.45 : 0.85; v.x *= 1 - 0.42 * up * up; v.z *= 1 - 0.42 * up * up;
    v.multiplyScalar(1 + 0.03 * Math.sin(v.x * 7) * Math.sin(v.z * 6 + v.y * 4));
    p.setXYZ(i, v.x, v.y, v.z);
  }
  somaGeo.computeVertexNormals(); withAlong(somaGeo, 0); }
const somaMat = membrane(GOLD);
const soma = add(new THREE.Mesh(somaGeo, somaMat));
// nucleus hint, seen through the membrane rim
add(new THREE.Mesh(new THREE.SphereGeometry(0.45, 24, 16), new THREE.MeshBasicMaterial({ color: 0x2a1d08 }))).position.set(0, 0.05, 0);

// dendrites
const dendrites = [];
function dendrite(curve, r0, r1, look = GOLD) { const g = taperTube(curve, r0, r1, membrane(look)); add(g); dendrites.push(g); return g; }
const apical = dendrite(new THREE.CatmullRomCurve3([V(0, 1.3), V(0.15, 3.6, 0.1), V(0.35, 6.6, -0.1), V(0.3, 9.6, 0.1), V(0.2, 12.2)]), 0.42, 0.12);
const obl = [[0.28, V(-1, 0.55, 0.2), 4.6], [0.48, V(1, 0.6, -0.25), 4.4], [0.7, V(-1, 0.75, -0.2), 3.4]]
  .map(([u, d, L]) => dendrite(branch(apical.userData.curve.getPointAt(u), d, L, rnd, { n: 6, wiggle: 0.22 }), 0.17, 0.05));
const tuft = [V(-1, 0.6, 0.3), V(1, 0.55, -0.2), V(-0.4, 1, -0.5), V(0.6, 1, 0.5)]
  .map((d, i) => dendrite(branch(apical.userData.curve.getPointAt(1), d, 2.6 + i * 0.3, rnd, { n: 5, wiggle: 0.3 }), 0.12, 0.04));
const basalDirs = [V(-1, -0.25, 0.15), V(1, -0.3, -0.15), V(-0.55, -0.95, 0.4), V(0.6, -0.85, -0.4), V(0.1, -0.45, 1)];
const basal = basalDirs.map((d, i) => dendrite(branch(d.clone().normalize().multiplyScalar(0.85), d, 5.2 + (i % 2) * 1.2, rnd, { n: 7, wiggle: 0.22 }), 0.25, 0.06));
basal.forEach(b => dendrite(branch(b.userData.curve.getPointAt(0.55), b.userData.curve.getTangentAt(0.55).add(V(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5)), 2.4, rnd, { n: 5 }), 0.12, 0.04));

// dendritic spines: thousands of tiny knobs where most synapses sit
const spineMat = membrane({ ...GOLD, texture: 8 });
const spineSpots = [];
for (const [di, d] of dendrites.entries()) {
  const c = d.userData.curve, L = c.getLength();
  for (let s = 0.12; s < 0.97; s += 0.3 / L + 0.015) {
    const p = c.getPointAt(s), t = c.getTangentAt(s);
    const n = V(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).cross(t).normalize();
    spineSpots.push({ p, n, len: 0.2 + rnd() * 0.18, r: 0.07 + rnd() * 0.05, base: 0.16 * (1 - s * 0.6), di, u: s, rank: rnd(),
      clump: 0.5 + 0.5 * Math.sin(s * 9 + di * 2.3) * Math.sin(s * 4.1 + di) });
  }
}
const heads = new THREE.InstancedMesh(withAlong(new THREE.SphereGeometry(1, 10, 8)), spineMat, spineSpots.length);
const necks = new THREE.InstancedMesh(withAlong(new THREE.CylinderGeometry(0.025, 0.035, 1, 6)), spineMat, spineSpots.length);
{ const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = V(0, 1, 0);
  spineSpots.forEach((s, i) => {
    q.setFromUnitVectors(up, s.n);
    const mid = s.p.clone().addScaledVector(s.n, s.base + s.len / 2);
    m.compose(mid, q, V(1, s.len, 1)); necks.setMatrixAt(i, m);
    m.compose(s.p.clone().addScaledVector(s.n, s.base + s.len), q, V(s.r, s.r * 1.2, s.r)); heads.setMatrixAt(i, m);
  }); }
add(heads); add(necks);
const spineMats = spineSpots.map((_, i) => { const a = new THREE.Matrix4(), b = new THREE.Matrix4(); necks.getMatrixAt(i, a); heads.getMatrixAt(i, b); return [a, b]; });

// axon: trigger zone, then myelin sheaths with gaps (nodes of Ranvier)
const hillockMat = membrane({ ...GOLD, glow: 0xFFF0C0 });
const hillock = add(taperTube(new THREE.CatmullRomCurve3([V(0, -0.95), V(0, -1.7), V(0.02, -2.4)]), 0.42, 0.12, hillockMat));
const axonC = new THREE.CatmullRomCurve3([V(0.02, -2.4), V(0.12, -3.6), V(0.5, -5.6), V(0.9, -7.6), V(0.8, -9.6), V(0.45, -11.3), V(1.4, -12.7)]);
const axonMat = membrane({ ...GOLD, glow: 0xFFF4D0 });
add(taperTube(axonC, 0.11, 0.1, axonMat, { capStart: false }));
const NODES = [0.1, 0.28, 0.46, 0.64, 0.82];
const myelin = [];
for (let i = 0; i < NODES.length - 1; i++) {
  const a = NODES[i] + 0.014, b = NODES[i + 1] - 0.014;
  const seg = new THREE.CatmullRomCurve3(Array.from({ length: 8 }, (_, k) => axonC.getPointAt(a + (b - a) * k / 7)));
  const mat = membrane(MYELIN);
  myelin.push(add(taperTube(seg, 0.33, 0.33, mat, { capStart: false, capEnd: false, profile: u => 0.35 + 0.65 * Math.sqrt(Math.min(1, u / 0.07, (1 - u) / 0.07)) })));
}
// axon terminal and the next neuron
const termEnd = axonC.getPointAt(1);
const termA = branch(termEnd, V(0.6, -0.6, 0.2), 1.1, rnd, { n: 3 }), termB = branch(termEnd, V(1, 0.1, -0.2), 1.4, rnd, { n: 3 });
add(taperTube(termA, 0.09, 0.07, axonMat)); add(taperTube(termB, 0.09, 0.07, axonMat));
const outBoutonMat = membrane({ ...GOLD, glow: 0xFFE8A0 });
const outBouton = add(new THREE.Mesh(withAlong(new THREE.SphereGeometry(0.34, 20, 14)), outBoutonMat)); outBouton.position.copy(termA.getPointAt(1));
add(new THREE.Mesh(withAlong(new THREE.SphereGeometry(0.26, 18, 12)), outBoutonMat)).position.copy(termB.getPointAt(1));
const nextMat = membrane({ base: 0x3c2f18, rim: 0x9a8350, glow: 0xFFD27A, opacity: 0.6 });
const nextD = add(taperTube(new THREE.CatmullRomCurve3([V(-4, -15.4, -1), V(-0.5, -14.6, -0.4), V(2.2, -14.1, 0), V(6.5, -14.8, 0.6)]), 0.28, 0.16, nextMat));

// inputs: three excitatory neighbours (copper) and one inhibitory basket cell (blue)
let T_AXON = 1.7, T_BIND = 1.9, T_DEND = 1.0, AP_SCALE = 1, AP_TRAVEL = 3.0, REFRACT = 2.6;
const HOST_U = 0.82;
function makeInput(kind, host, start, name) {
  const look = kind === 'E' ? NEIGH : INH;
  const c = host.userData.curve, p = c.getPointAt(HOST_U), t = c.getTangentAt(HOST_U);
  const n = V(0, 0, 1).cross(t).normalize(); if (n.dot(start.clone().sub(p)) < 0) n.negate();
  const spineHead = p.clone().addScaledVector(n, 0.42);
  const boutonPos = spineHead.clone().addScaledVector(n, 0.42);
  // the receiving spine (a little larger than the rest)
  const spine = add(taperTube(new THREE.CatmullRomCurve3([p.clone().addScaledVector(n, 0.1), spineHead]), 0.05, 0.16, membrane({ ...GOLD, glow: 0xFFC860 }), { capStart: false }));
  const pts = [start.clone()]; const mid = start.clone().lerp(boutonPos, 0.5).add(V((rnd() - 0.5) * 3, (rnd() - 0.5) * 3, -1.5));
  pts.push(start.clone().lerp(mid, 0.6), mid, mid.clone().lerp(boutonPos, 0.55), boutonPos.clone().addScaledVector(n, 0.9), boutonPos);
  const path = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  const mat = membrane(look);
  const axon = add(taperTube(path, 0.1, 0.1, mat, { capEnd: false, profile: u => 1 + 0.6 * Math.max(0, Math.sin(u * 40)) ** 8 }));  // little beads along the axon
  const bMat = membrane({ ...look, glow: kind === 'E' ? 0xFFD48A : 0xD6E2FF });
  const boutonG = withAlong(new THREE.SphereGeometry(0.36, 22, 16)); boutonG.scale(1, 0.85, 1);
  const bouton = add(new THREE.Mesh(boutonG, bMat)); bouton.position.copy(boutonPos);
  return { kind, host, path, mat, bMat, bouton, spine, axon, name, lost: false };
}
const inputs = [
  makeInput('E', basal[0], V(-17, 7, -3), 'Synapse 1'),
  makeInput('E', obl[1], V(16, 13, -3), 'Synapse 2'),
  makeInput('E', basal[1], V(17, -7, 2), 'Synapse 3'),
];
// inhibitory basket cell: its axon wraps the cell body
const inhStart = V(-16, -10, 2);
const inhPath = new THREE.CatmullRomCurve3([inhStart, V(-10, -7, 1.5), V(-5.5, -4, 1), V(-2.6, -2.2, 0.8), V(-1.35, -0.9, 0.5)], false, 'centripetal');
const inhMat = membrane(INH);
add(taperTube(inhPath, 0.1, 0.09, inhMat, { capEnd: false }));
const inhBMat = membrane({ ...INH, glow: 0xD6E2FF });
const inhBoutons = [V(-1.25, -0.75, 0.45), V(-0.6, -1.0, 0.85), V(-1.15, 0.1, 0.55)].map((p, i) => {
  if (i) add(taperTube(new THREE.CatmullRomCurve3([V(-1.35, -0.9, 0.5), p.clone().lerp(V(-1.35, -0.9, 0.5), 0.4).add(V(0, 0, 0.25)), p]), 0.06, 0.05, inhMat));
  const b = add(new THREE.Mesh(withAlong(new THREE.SphereGeometry(0.24, 18, 12)), inhBMat)); b.position.copy(p); return b; });
inputs.push({ kind: 'I', host: null, path: inhPath, mat: inhMat, bMat: inhBMat, bouton: inhBoutons[0], name: 'Inhibitory synapse', lost: false });

// ------------------------------------------------------------------ how each condition changes the neurons
// Based on post-mortem and animal studies (see README): Alzheimer's plaques, tangles, clustered spine loss and
// broken dendrites; schizophrenia fewer spines, shorter dendrites, smaller cell body, dimmer PV basket cell;
// epilepsy lost inhibitory cell and new excitatory self-connections; Parkinson's spine loss as dopamine
// fibres die back; ADHD no visible change (the difference is chemical and network timing).
const morph = add(new THREE.Group());
const plaqueMat = new THREE.MeshStandardMaterial({ color: 0xa8957a, roughness: 0.95, transparent: true, opacity: 0.0, depthWrite: false });
const plaqueCore = new THREE.MeshStandardMaterial({ color: 0x7a6852, roughness: 1, transparent: true, opacity: 0.0 });
function blob(r, bump, seed) {
  const g = new THREE.IcosahedronGeometry(r, 4), p = g.attributes.position, v = V(0, 0), rr = seeded(seed);
  const ph = [rr() * 9, rr() * 9, rr() * 9];
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const n = Math.sin(v.x * 5 + ph[0]) * Math.sin(v.y * 6 + ph[1]) * Math.sin(v.z * 5.5 + ph[2]);
    v.multiplyScalar(1 + bump * n + bump * 0.5 * (rr() - 0.5)); p.setXYZ(i, v.x, v.y, v.z); }
  g.computeVertexNormals(); return g;
}
const plaques = [[basal[2], 0.62, 1.1], [obl[0], 0.7, 0.9], [basal[3], 0.5, 1.0]].map(([d, u, r], i) => {
  const c = d.userData.curve.getPointAt(u).add(V(0.6, 0.4, 0.8));
  const g = new THREE.Group(); g.position.copy(c);
  g.add(new THREE.Mesh(blob(r, 0.35, 11 + i), plaqueMat)); g.add(new THREE.Mesh(blob(r * 0.45, 0.2, 31 + i), plaqueCore));
  // fibrils radiating from the plaque
  for (let k = 0; k < 18; k++) { const dir = V(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize();
    const f = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.02, r * 1.3, 4), plaqueCore); f.position.copy(dir.clone().multiplyScalar(r * 0.75));
    f.quaternion.setFromUnitVectors(V(0, 1, 0), dir); g.add(f); }
  // swollen, dystrophic neurite bulbs on the nearby dendrite
  for (let k = 0; k < 4; k++) { const b = new THREE.Mesh(withAlong(new THREE.SphereGeometry(0.16 + rnd() * 0.08, 14, 10)), membrane({ ...GOLD, base: 0x5a4020 }));
    b.position.copy(d.userData.curve.getPointAt(Math.min(0.98, u - 0.1 + k * 0.06)).sub(c)); g.add(b); }
  morph.add(g); g.scale.setScalar(0.001); return g;
});
// tau tangle: a dark twisted flame of fibres inside the cell body
const tangle = new THREE.Group();
for (let k = 0; k < 7; k++) {
  const pts = []; for (let j = 0; j <= 10; j++) { const t = j / 10; pts.push(V(Math.sin(t * 6 + k) * 0.12 * (1 - t) + (k - 3) * 0.03, -0.55 + t * 1.5, Math.cos(t * 6 + k) * 0.12 * (1 - t))); }
  tangle.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 30, 0.035, 5), new THREE.MeshBasicMaterial({ color: 0x1a0f05, transparent: true, opacity: 0, depthTest: false })));
}
tangle.renderOrder = 5; morph.add(tangle);
// epilepsy: new axon branches sprouting back onto the neuron's own dendrites
const sproutMat = membrane({ ...GOLD, glow: 0xFFE8A0, opacity: 0 });
const sprouts = [[0.3, basal[0], 0.45], [0.42, basal[1], 0.5]].map(([au, d, du]) => {
  const a = axonC.getPointAt(au), b = d.userData.curve.getPointAt(du);
  const c = new THREE.CatmullRomCurve3([a, a.clone().add(V(-1.8 * Math.sign(b.x || 1) * -1, 1, 1.2)), b.clone().add(V(0, -1.2, 0.9)), b.clone().add(V(0, -0.3, 0.2))], false, 'centripetal');
  const t = add(taperTube(c, 0.07, 0.06, sproutMat)); const bt = add(new THREE.Mesh(withAlong(new THREE.SphereGeometry(0.2, 14, 10), 1), sproutMat)); bt.position.copy(c.getPointAt(1));
  return t;
});
// a modulatory fibre (dopamine): healthy beaded fibre, or dying back in Parkinson's / sparse in ADHD
const daCurve = new THREE.CatmullRomCurve3([V(-16, 3, -2), V(-9, 2.2, -0.8), V(-4, 1.6, -0.6), V(1, 1.9, -1), V(6, 2.6, -1.5), V(16, 3.5, -2)], false, 'centripetal');
const daMat = membrane({ base: 0x3d2a50, rim: 0xB68CE0, glow: 0xD8B8FF, opacity: 0 });
const daFibre = add(taperTube(daCurve, 0.07, 0.07, daMat, { profile: u => 1 + 1.4 * Math.max(0, Math.sin(u * 60)) ** 10 }));
const M = { spines: 1, clustered: 0, cutA: 9, cutB: 9, plaque: 0, tangle: 0, inhib: 1, sprout: 0, dopa: 0, dopaCut: 9, soma: 1, pv: 1 };
const MT = { ...M };
const MORPH = {
  healthy: {},
  alzheimers: { spines: 0.45, clustered: 1, cutA: 0.55, cutB: 0.68, plaque: 1, tangle: 1 },
  schizophrenia: { spines: 0.38, cutA: 0.66, cutB: 0.74, soma: 0.84, pv: 0.4 },
  epilepsy: { inhib: 0.15, sprout: 1 },
  parkinsons: { spines: 0.55, cutA: 0.85, dopa: 1, dopaCut: 0.45 },
  adhd: { dopa: 0.5 },
};
const CUT_A = [tuft[0], tuft[2], obl[2], basal[4]], CUT_B = [obl[0], basal[3]];
function setMorph(c) { Object.assign(MT, { spines: 1, clustered: 0, cutA: 9, cutB: 9, plaque: 0, tangle: 0, inhib: 1, sprout: 0, dopa: 0, dopaCut: 9, soma: 1, pv: 1 }, MORPH[c] || {}); }
function stepMorph(dt) {
  const k = Math.min(dt * 1.2, 1); let changed = false;
  for (const key in M) { const d = MT[key] - M[key]; if (Math.abs(d) > 1e-3) { M[key] += key.startsWith('cut') || key === 'dopaCut' ? (MT[key] > 2 || M[key] > 2 ? d : d * k) : d * k; changed = true; } }
  if (!changed && stepMorph.done) return; stepMorph.done = !changed;
  CUT_A.forEach(d => (d.userData.mat.uniforms.uCut.value = M.cutA)); CUT_B.forEach(d => (d.userData.mat.uniforms.uCut.value = M.cutB));
  // spines: lost at random, or in clusters (Alzheimer's)
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  spineSpots.forEach((sp, i) => {
    const cut = CUT_A.includes(dendrites[sp.di]) ? M.cutA : CUT_B.includes(dendrites[sp.di]) ? M.cutB : 9;
    const score = M.clustered > 0.5 ? sp.clump * 0.7 + sp.rank * 0.3 : sp.rank;
    const keep = sp.u < cut - 0.02 && score < M.spines + 0.001;
    necks.setMatrixAt(i, keep ? spineMats[i][0] : zero); heads.setMatrixAt(i, keep ? spineMats[i][1] : zero);
  });
  necks.instanceMatrix.needsUpdate = heads.instanceMatrix.needsUpdate = true;
  plaques.forEach(g => g.scale.setScalar(Math.max(0.001, M.plaque))); plaqueMat.opacity = 0.75 * M.plaque; plaqueCore.opacity = 0.9 * M.plaque;
  tangle.children.forEach(t => (t.material.opacity = 0.9 * M.tangle)); somaMat.uniforms.uOpacity.value = 1 - 0.45 * M.tangle; somaMat.transparent = M.tangle > 0.01;
  soma.scale.setScalar(M.soma);
  sproutMat.uniforms.uOpacity.value = M.sprout; sprouts.forEach(t => (t.visible = M.sprout > 0.02));
  daMat.uniforms.uOpacity.value = 0.9 * M.dopa; daMat.transparent = true; daMat.uniforms.uCut.value = M.dopaCut; daFibre.visible = M.dopa > 0.02;
  [inhMat, inhBMat].forEach(m => { m.uniforms.uOpacity.value = M.inhib; m.transparent = M.inhib < 0.99; m.depthWrite = M.inhib > 0.5; m.uniforms.uDim.value = M.pv; });
  inhBoutons.forEach((b, i) => (b.visible = i === 0 || M.inhib > 0.5));
}
stepMorph.done = false;
const MORPH_LABELS = {
  alzheimers: [['Amyloid plaque', () => plaques[0].position.clone().add(V(1.3, 0.9, 0))], ['Tau tangle inside the cell', () => V(-2.6, 1.6, 0.5)],
    ['Broken, shortened dendrite', () => obl[2].userData.curve.getPointAt(0.5).add(V(-1.6, 0.5, 0))], ['Spines lost in clusters', () => apical.userData.curve.getPointAt(0.62).add(V(-2.4, 0, 0))]],
  schizophrenia: [['Fewer spines, shorter dendrites', () => apical.userData.curve.getPointAt(0.62).add(V(-2.8, 0, 0))], ['Dimmer inhibitory (PV) cell', () => V(-4.2, -2.4, 0.5)]],
  epilepsy: [['Inhibitory cell mostly lost', () => V(-4.2, -2.6, 0.5)], ['New self-connection (sprouting)', () => sprouts[0].userData.curve.getPointAt(0.4).add(V(-1.6, 0, 0))]],
  parkinsons: [['Dopamine fibre dying back', () => daCurve.getPointAt(0.18).add(V(0, 1, 0))], ['Spines lost', () => apical.userData.curve.getPointAt(0.62).add(V(-1.8, 0, 0))]],
  adhd: [['Neurons look normal; dopamine signalling is weaker', () => daCurve.getPointAt(0.2).add(V(0, 1, 0))]],
};
const morphEls = Array.from({ length: 4 }, () => { const d = document.createElement('div'); d.className = 'lbl m'; $('labels').appendChild(d); return d; });

// glows and drifting dust
const GT = glowTexture();
const sprite = (color, size) => { const s = add(new THREE.Sprite(new THREE.SpriteMaterial({ map: GT, color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })));
  s.scale.setScalar(size); s.visible = false; return s; };
const somaGlow = sprite(0xFFD27A, 7);
const ring = add(new THREE.Mesh(new THREE.RingGeometry(0.9, 1.05, 64), new THREE.MeshBasicMaterial({ color: 0xFFF0C8, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })));
const nodeGlows = NODES.map(u => { const s = sprite(0xFFE9B0, 1.6); s.position.copy(axonC.getPointAt(u)); return s; });
const dust = new Float32Array(1600 * 3); for (let i = 0; i < dust.length; i += 3) { dust[i] = (rnd() - 0.5) * 70; dust[i + 1] = (rnd() - 0.5) * 50; dust[i + 2] = -rnd() * 40 + 8; }
const dustG = new THREE.BufferGeometry(); dustG.setAttribute('position', new THREE.BufferAttribute(dust, 3));
const dustP = add(new THREE.Points(dustG, new THREE.PointsMaterial({ color: 0xB8A070, size: 0.06, transparent: true, opacity: 0.4, depthWrite: false })));

// a field of faint neighbouring neurons, revealed when the camera pulls back
const ghostPos = [], ghostPh = [];
for (let n = 0; n < 340; n++) {
  let c; do { c = V((rnd() - 0.5) * 150, (rnd() - 0.5) * 95, -rnd() * 120 + 20); } while (c.length() < 22);
  const ph = rnd(), sc = 0.7 + rnd() * 0.6, seg = (a, b) => { ghostPos.push(a.x, a.y, a.z, b.x, b.y, b.z); ghostPh.push(ph, ph); };
  const walk = (p, d, len, depth) => { let q = p.clone(); for (let k = 0; k < 4; k++) { const nq = q.clone().addScaledVector(d.clone().add(V(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(0.6)).normalize(), len / 4 * sc); seg(q, nq); q = nq; }
    if (depth < 1) walk(q, d.clone().add(V(rnd() - 0.5, rnd() - 0.5, 0)).normalize(), len * 0.5, depth + 1); };
  walk(c, V(0, 1, 0), 12, 0); for (let k = 0; k < 4; k++) walk(c, V(Math.cos(k * 1.6 + ph * 6), -0.5, Math.sin(k * 1.6)).normalize(), 5, 1);
  walk(c, V(0, -1, 0), 14, 1);
}
const ghostG = new THREE.BufferGeometry();
ghostG.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ghostPos), 3));
ghostG.setAttribute('ph', new THREE.BufferAttribute(new Float32Array(ghostPh), 1));
const ghostMat = new THREE.ShaderMaterial({ uniforms: { uA: { value: 0 }, uT: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  vertexShader: `attribute float ph; uniform float uT; varying float vF; void main() { float f = fract(uT * 0.35 + ph); vF = 0.35 + 1.4 * exp(-f * 14.0);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `uniform float uA; varying float vF; void main() { gl_FragColor = vec4(vec3(0.85, 0.62, 0.22) * vF * uA, 1.0); }` });
const ghosts = add(new THREE.LineSegments(ghostG, ghostMat)); ghosts.frustumCulled = false;

// labels
const LABELS = [
  ['Cell body (soma)', () => V(1.9, 1.4, 0)],
  ['Dendrites: inputs arrive here', () => basal[2].userData.curve.getPointAt(0.55).add(V(-2.6, 0, 0))],
  ['Synapse', () => inputs[1].bouton.position.clone().add(V(1.4, 0.7, 0))],
  ['Dendritic spines', () => apical.userData.curve.getPointAt(0.85).add(V(1.8, 0, 0))],
  ['Inhibitory synapse', () => V(-3.4, -0.4, 0.5), 'i'],
  ['Axon hillock: the trigger zone', () => V(3.6, -1.7, 0)],
  ['Myelin sheath (insulation)', () => axonC.getPointAt(0.37).add(V(3.4, 0, 0))],
  ['Node of Ranvier', () => axonC.getPointAt(NODES[3]).add(V(-2.8, 0, 0))],
  ['Next neuron', () => V(5.6, -15.6, 0.5)],
  ['Axon from a neighbour', () => inputs[0].path.getPointAt(0.3).add(V(0, 1.1, 0))],
];
const labelEls = LABELS.map(([t, , c]) => { const d = document.createElement('div'); d.className = 'lbl' + (c ? ' ' + c : ''); d.textContent = t; $('labels').appendChild(d); return d; });

// close-up of the synapse
const close = new Closeup($('cleft'), $('clabels'));

// ------------------------------------------------------------------ simulation
let speed = 1, freeSpeed = 1, simT = 0, paused = false, hidden = false, mode = 'guided', condition = 'healthy';
let rateE = 0.45, rateI = 0.15;
let A_E = 6.5, A_I = -8.0;
let TAU = 0.7;
const spikes = [], kernels = [], blobs = [], marks = [];
let ap = null, refractUntil = -1, V_now = V_REST, apCount = 0, lastArrive = -99;
const hist = [];
function fireInput(i, amp = 1, delay = 0, self = false) { const inp = inputs[i]; if (inp && !inp.lost) spikes.push({ inp, t0: simT + delay, amp, self }); }
function arrive(inp, amp = 1, self = false) {
  if (mode !== 'play' || close.t > 1.0 || inp.kind === 'I' && condition !== 'parkinsons') close.release(inp.kind, inp.name, { fewer: condition === 'alzheimers' });
  lastArrive = simT;
  inp.flash = simT;
  marks.push({ t: simT + T_BIND, kind: inp.kind });
  if (inp.kind === 'E') { blobs.push({ inp, t0: simT + T_BIND }); kernels.push({ t0: simT + T_BIND + T_DEND * 0.6, amp: A_E * amp, kind: 'E', self }); }
  else kernels.push({ t0: simT + T_BIND, amp: A_I * amp, kind: 'I' });
}
// a synaptic bump: an alpha function, or in play a fast-rising double exponential (normalised to peak 1)
let _kn = { tau: 0, rise: 0, n: 1 };
function kernel(s) {
  if (s <= 0) return 0;
  if (!RISE) return (s / TAU) * Math.exp(1 - s / TAU);
  if (_kn.tau !== TAU || _kn.rise !== RISE) { const pk = Math.log(TAU / RISE) * TAU * RISE / (TAU - RISE); _kn = { tau: TAU, rise: RISE, n: Math.exp(-pk / TAU) - Math.exp(-pk / RISE) }; }
  return (Math.exp(-s / TAU) - Math.exp(-s / RISE)) / _kn.n;
}
function apShape(s) {
  s /= AP_SCALE;
  if (s < 0.3) return V_TH + (V_PEAK - V_TH) * Math.pow(s / 0.3, 1.6);
  if (s < 0.8) return V_PEAK + (V_AHP - V_PEAK) * Math.sin(((s - 0.3) / 0.5) * Math.PI / 2);
  if (s < 2.3) return V_AHP + (V_REST - V_AHP) * (1 - Math.pow(1 - (s - 0.8) / 1.5, 2));
  return null;
}
let inhNow = 0;
function stepSim(dt) {
  simT += dt;
  const arrived = [];
  for (let k = spikes.length - 1; k >= 0; k--) if (simT - spikes[k].t0 >= T_AXON) { arrived.push(spikes[k]); spikes.splice(k, 1); }
  arrived.sort((a, b) => (a.inp.kind === 'I') - (b.inp.kind === 'I')).forEach(s => arrive(s.inp, s.amp, s.self));
  for (let k = blobs.length - 1; k >= 0; k--) if (simT - blobs[k].t0 > T_DEND) blobs.splice(k, 1);
  for (let k = kernels.length - 1; k >= 0; k--) if (simT - kernels[k].t0 > TAU * 7) kernels.splice(k, 1);
  if (ap) { const v = apShape(simT - ap.t0); if (v === null) ap = null; else V_now = v; }
  inhNow = 0;
  for (const k of kernels) if (k.kind === 'I') inhNow += -k.amp * kernel(simT - k.t0) / 8;
  if (!ap) {
    let v = V_REST; for (const k of kernels) v += k.amp * kernel(simT - k.t0);
    V_now = v;
    if (V_now >= V_TH && simT > refractUntil) {
      ap = { t0: simT, out: false }; refractUntil = simT + REFRACT; apCount++;
      for (const k of kernels) if (k.t0 <= simT) { k.ampWas = k.amp; k.amp = 0; }
      onAP();
    }
  }
  hist.push([simT, V_now]); while (hist.length && simT - hist[0][0] > 16) hist.shift();
  if (mode === 'free') {
    for (let i = 0; i < 3; i++) if (Math.random() < rateE * 0.55 * dt) fireInput(i);
    if (Math.random() < rateI * 0.45 * dt) fireInput(3);
  } else if (mode === 'play') playStep(dt);
  else guidedStep();
}
function onAP() {
  if (mode === 'play') { playAP(); return; }
  say(mode === 'free' ? '<b>Action potential!</b> Enough input pushed the voltage past −55 mV, so sodium channels flew open. All-or-nothing.'
    : '<b>Action potential!</b> Past the −55 mV threshold, sodium channels fly open and the voltage shoots to about +40 mV. Then potassium flows out and resets it, briefly dipping below rest. It\'s all-or-nothing: a neuron fires fully or not at all.', mode === 'free' ? '' : 'syn_08', true);
}

// guided story: [time, chapter, camera shot, action]
const CHAPTERS = ['Rest', 'One input', 'Adding up', 'Action potential', 'Down the axon', 'Inhibition'];
const SCRIPT = [
  [0.4, 0, 'overview', () => say('This gold neuron listens to its neighbours through <b>synapses</b>, tiny gaps where signals pass from cell to cell. Its voltage is on the right: at rest it sits at <b>−70 mV</b> (negative inside).', 'syn_01')],
  [6, 1, 'syn0', () => { fireInput(0); say('A neighbour fires. Its electrical signal travels along its <b>axon</b> toward a synapse on one of our neuron\'s <b>dendrites</b>.', 'syn_02'); }],
  [7.9, 1, 'syn0', () => say('At the synapse (zoomed in on the right): <b>calcium</b> rushes in, little bubbles called <b>vesicles</b> spill <b>glutamate</b> into the gap, and it opens <b>receptors</b> that let <b>sodium</b> into our neuron.', 'syn_03')],
  [10.8, 1, 'soma', () => say('The small charge flows down the dendrite to the cell body and nudges the voltage up: an <b>EPSP</b>. But it fades. One input is not enough to make the neuron fire.', 'syn_04')],
  [17, 2, 'overview', () => { fireInput(0); fireInput(1); say('Two neighbours fire at the same moment. Their small bumps <b>add up</b> (scientists call this <b>summation</b>)…', 'syn_05'); }],
  [21.2, 2, 'soma', () => say('…closer, but still below the <b>−55 mV threshold</b>. Still no spike.', 'syn_06')],
  [27, 3, 'overview', () => { fireInput(0); fireInput(1); fireInput(2); say('Now three neighbours fire together…', 'syn_07'); }],
  [31.0, 3, 'soma', null],
  [33.2, 4, 'axon', () => say('The spike races down the <b>axon</b>. Fatty <b>myelin</b> insulates it, so the signal <b>jumps</b> from gap to gap (the <b>nodes of Ranvier</b>). That makes it up to 100× faster.', 'syn_09')],
  [37.6, 4, 'terminal', () => say('At the end it releases glutamate onto the <b>next neuron</b>, and the message carries on. Billions of these hand-offs make up every thought.', 'syn_10')],
  [43, 5, 'overview', () => { fireInput(0); fireInput(1); fireInput(2); fireInput(3); say('Again three neighbours fire, but this time an <b>inhibitory</b> neuron (blue) fires too…', 'syn_11'); }],
  [47.2, 5, 'soma', () => say('It releases <b>GABA</b>, which lets <b>chloride</b> in and pulls the voltage down. Even three inputs can\'t reach threshold: inhibition works like a <b>brake</b>. Brain rhythms depend on this braking to keep timing clean.', 'syn_12')],
  [56, 5, 'far', () => { if (outro) { ghostsOn = true; say('Now zoom out. This neuron is one of about <b>16 billion</b> in your cortex, each wired to thousands of others…', 'syn_13'); }
    else say('Try it yourself: press <b>Play</b> and fire the neuron with your <b>space bar</b>.', 'syn_14'); }],
  [63, 0, 'overview', () => { if (outro) { outro = false; notify('zoomout'); } else restartGuided(); }],
];
let scriptI = 0, scriptT0 = 0, shot = 'overview', chapter = 0, outro = params.get('outro') !== '0', ghostsOn = false;
function notify(msg) { document.title = msg + ':' + Date.now(); }
function guidedStep() {
  // narration holds the story: while a line is being spoken the next beat waits for it
  // (the neuron keeps moving in slow motion meanwhile, so the picture doesn't run ahead of the words)
  voHold = (VO.speaking || !!VO.next) && scriptI < SCRIPT.length && simT - scriptT0 >= SCRIPT[scriptI][0];
  // the action-potential line plays in slow motion from the spike itself, so the axon race waits for the next line
  if (!voHold && (VO.next === 'syn_08' || (VO.speaking && VO.cur === 'syn_08'))) { voHold = true; }
  if (voHold && scriptI < SCRIPT.length && simT - scriptT0 >= SCRIPT[scriptI][0]) { scriptT0 = simT - SCRIPT[scriptI][0]; return; }
  while (scriptI < SCRIPT.length && simT - scriptT0 >= SCRIPT[scriptI][0]) {
    const [, ch, s, fn] = SCRIPT[scriptI++]; chapter = ch; shot = s; showChapter(); if (fn) fn();
  }
}
function restartGuided() { scriptI = 0; scriptT0 = simT; ghostsOn = false; }
function say(html, id, queue) { $('cap').innerHTML = '<span>' + html + '</span>'; if (id) voice(id, queue); }
// voice-over: plays web/voice/<id>.mp3 when that file exists (silently skips missing ones)
const VO = { on: true, a: new Audio(), speaking: false, next: null }; VO.a.volume = 0.95;
for (const ev of ['error', 'pause']) VO.a.addEventListener(ev, () => { VO.speaking = false; });
VO.a.addEventListener('ended', () => { VO.speaking = false; if (VO.next) { const n = VO.next; VO.next = null; voice(n); } });
VO.a.addEventListener('playing', () => { VO.speaking = true; });
function voice(id, queue = false) {
  if (!VO.on || hidden) return;
  if (queue && VO.speaking) { VO.next = id; return; }          // wait for the current line to finish
  VO.next = null; VO.cur = id;
  try { VO.a.pause(); VO.a.src = 'voice/' + id + '.mp3'; VO.a.currentTime = 0; VO.a.play().catch(() => {}); } catch (e) {}
}
function showChapter() {
  $('chapters').innerHTML = mode === 'guided' ? CHAPTERS.map((c, i) => `<span class="${i === chapter ? 'on' : i < chapter ? 'done' : ''}">${i + 1} ${c}</span>`).join('') : '';
}

// ------------------------------------------------------------------ Play: fire the neuron ON CUE with the space bar
// A gold ring shrinks onto the neuron; tap SPACE about three times quickly so the neuron fires as the ring lands.
// Each tap makes one neighbour fire. Bumps fade (they must arrive close together), each synapse has a few vesicles
// that refill slowly (mashing runs it dry), and a spike off cue costs a heart. A short walkthrough teaches each idea
// before the first round (H replays it), and each condition adds one twist with its own practice.
// Fairness rules: your own mistakes cost hearts; background noise and stray signals cost points. The exception is
// on purpose: schizophrenia's intrusions can't be prevented and cost a heart, so you start that one at a disadvantage.
// Each condition has a signature mechanic that grows round by round (see OBST):
//   epilepsy      echoes after your spikes (brake with B); later: more echoes, shorter windows, echoes that chain
//   ADHD          fast-fading bumps and stray signals; from round 2, blue distractor rings you must NOT fire on
//   schizophrenia intrusions you can't stop, phantom rings that vanish just before landing, and drifting timing
//   Alzheimer's   rings fade out before they land (fire from memory); a synapse weakens mid-round; hidden vesicles
//   Parkinson's   the beta brake, plus freezing: the neuron ignores taps until you tap a steady beat four times
const PLAY_RULES = {
  healthy: { neuron: 'Cortical pyramidal neuron', rule: 'About 3 quick taps reach threshold. Plenty of vesicles.',
    A: 6.5, tau: 0.45, pool: 4, refill: 0.75, gap: 3.0 },
  epilepsy: { neuron: 'Pyramidal neuron in a seizure focus', rule: 'Fires with just 2 taps. After a spike it may <b>echo</b>: a red ring appears, press <b>B</b> before it closes.',
    A: 9.0, tau: 0.45, pool: 5, refill: 0.5, gap: 3.2, echo: 0.6, brakeKey: true,
    twist: 'This neuron has lost most of its brakes and has new self-connections. After a spike it may <b>echo</b> (fire again by itself). When a <b>red ring</b> appears, press <b>B</b> before it closes to stop the echo. Later rounds bring more echoes, less time, and echoes that come straight back. Let\'s try: tap SPACE twice to fire it, then press B when the red ring shows.' },
  alzheimers: { neuron: 'Memory neuron (entorhinal cortex)', rule: 'One synapse is gone and the others are weaker: 3 very tight taps or 4 quick ones, and vesicles are precious.',
    A: 6.0, tau: 0.45, pool: 3, refill: 1.2, gap: 3.4,
    twist: 'One synapse is lost (faded) and the other two are weaker, so you need <b>3 very tight taps or 4 quick ones</b>, and their vesicles refill slowly. Its signature is <b>memory</b>: rings <b>fade out before they land</b>, so you fire from memory. In this practice ring the last half second is hidden.' },
  schizophrenia: { neuron: 'Prefrontal pyramidal neuron', rule: 'Inputs arrive late and uneven; noise can fire it. Stray spikes cost points, not hearts.',
    A: 6.5, tau: 0.42, pool: 4, refill: 0.7, gap: 3.0, jitter: true, noise: 0.3,
    twist: 'Inputs arrive <b>a little late and uneven</b>, and background noise sometimes fires the neuron by itself. Tap 3–4 times and start slightly early. In the rounds you\'ll also meet <b>intrusions</b> (spikes you can\'t prevent, each costs a heart) and <b>phantom rings</b> that look real but vanish just before landing: don\'t fire on those. Try the practice ring.' },
  parkinsons: { neuron: 'Motor-circuit neuron (low dopamine)', rule: 'A blue beta brake pulses every second and crushes inputs: tap in the gaps.',
    A: 7.0, tau: 0.4, pool: 4, refill: 0.6, gap: 3.0, brake: 1.0,
    twist: 'Without dopamine, a rigid <b>beta brake</b> pulses every second (the blue dial at the top, and a blue flash on the neuron). Taps that land on a pulse are crushed. The rings are timed to land in a gap: tap <b>right after</b> a blue pulse. In the rounds the neuron will also <b>freeze</b> (it turns icy and ignores taps): break the freeze by tapping a <b>steady beat four times</b>, the way rhythmic cues help people with Parkinson\'s start moving. Try the practice ring.' },
  adhd: { neuron: 'Prefrontal neuron (attention)', rule: 'Bumps fade very fast: tap in a tight burst. Stray signals cost points, not hearts.',
    A: 7.0, tau: 0.28, pool: 4, refill: 0.55, gap: 2.9, stray: 0.15,
    twist: 'Here the bumps <b>fade very fast</b>, so your taps must be a <b>tight burst</b>: tap-tap-tap as fast as you can, or tap four times. Now and then a stray signal fires it on its own: that costs points, not hearts. From Round 2, <b>blue distractor rings</b> appear: don\'t fire on them (impulse control). Try the practice ring.' },
};
const LEVELS = [
  { gap: 1, good: 0.42, perfect: 0.18, cues: 8, poolD: 0, refillK: 1, pairs: 0, name: 'Round 1' },
  { gap: 0.76, good: 0.30, perfect: 0.12, cues: 9, poolD: -1, refillK: 1.15, pairs: 2, name: 'Round 2 · harder' },
  { gap: 0.64, good: 0.22, perfect: 0.09, cues: 10, poolD: -1, refillK: 1.35, pairs: 3, name: 'Round 3 · expert' }];
// each condition's signature obstacles, per round
const OBST = {
  healthy: [{}, {}, {}],
  epilepsy: [{ echo: 0.5, win: 1.1 }, { echo: 0.7, win: 0.85 }, { echo: 0.85, win: 0.7, chain: 0.45 }],
  adhd: [{ decoys: 0 }, { decoys: 3 }, { decoys: 5 }],
  schizophrenia: [{ intr: 1, phantoms: 1, vanish: 0.55 }, { intr: 1, phantoms: 2, vanish: 0.45 }, { intr: 2, phantoms: 3, vanish: 0.45, drift: true }],
  alzheimers: [{ hide: 0.5 }, { hide: 0.9, fade: true }, { hide: 1.3, fade: true, blind: true }],
  parkinsons: [{ freezes: 1 }, { freezes: 2 }, { freezes: 3, irregular: true }],
};
const BRIEF = {
  healthy: ['8 rings. Find the rhythm.', '9 rings, faster, with tighter timing and fewer vesicles. Some rings come in <b>quick pairs</b>.', '10 rings at expert timing, fewer vesicles, slower refills and more quick pairs.'],
  epilepsy: ['About half your spikes will <b>echo</b>: brake each one with <b>B</b>.', 'Most spikes echo, and you have <b>less time</b> to brake.', 'Nearly every spike echoes, the window is short, and a braked echo can <b>come straight back</b>: brake again.'],
  adhd: ['Bumps fade fast and stray signals fire it now and then.', 'New: <b>3 blue distractor rings</b>. Don\'t fire on them!', '<b>5 distractor rings</b> mixed in with the real ones.'],
  schizophrenia: ['<b>1 intrusion</b> you can\'t prevent (costs a heart) and <b>1 phantom ring</b> that vanishes before landing: don\'t fire on it.', '1 intrusion and <b>2 phantoms</b> that vanish later, so you must wait longer to be sure.', '<b>2 intrusions</b>, <b>3 phantoms</b>, and your timing <b>drifts</b> during the round.'],
  alzheimers: ['Each ring <b>disappears for its last half second</b>: remember when it lands.', 'Rings vanish <b>earlier</b>, and another synapse <b>weakens</b> halfway through.', 'You only see each ring <b>start</b>, and the vesicle count is <b>hidden</b>.'],
  parkinsons: ['<b>1 freezing episode</b>: when the neuron turns icy, tap a <b>steady beat ×4</b> to break it, then hit the ring.', '<b>2 freezes</b>.', '<b>3 freezes</b> and an <b>irregular</b> beta brake.'],
};
const RING_T = 1.9, LIVES = 3, GO = 0.5;
const play = { lives: LIVES, started: false, done: false, t0: 0, cues: [], score: 0, combo: 0, maxCombo: 0, presses: 0, misfires: 0, fizzles: 0, braked: 0,
  pools: [0, 0, 0], refillAcc: [0, 0, 0], next: 0, brakeT: 0, best: {}, level: {}, echo: null, tut: null, tutDone: {}, tries: 0, lastJudge: null, endAt: 0 };
let voHold = false;
let lastPress = -9, timeScale = 1, slowUntil = 0, chaseUntil = 0, lastAPreal = 0, RISE = 0;
const timers = [];
function later(sec, fn) { timers.push({ at: simT + sec, fn }); }
// the walkthrough goes at your pace: a step waits for SPACE before moving on
function waitSpace(html, step, fn, label = 'continue') { setTut(html + `<div class="go">Press <b>SPACE</b> to ${label}</div>`, step); if (play.tut) play.tut.wait = fn; }
const BASICS = ['one', 'three', 'ring'];
// the basics are taught on a healthy neuron's rules; each condition's twist comes after
function playRules() { return play.tut && BASICS.includes(play.tut.step) ? PLAY_RULES.healthy : (PLAY_RULES[condition] || PLAY_RULES.healthy); }
function lvl() { return LEVELS[play.level[condition] || 0]; }
function ob() { const li = play.started ? (play.level[condition] || 0) : 0; return ((OBST[condition] || OBST.healthy)[li]) || {}; }
function poolMax() { return Math.max(2, playRules().pool + (play.started ? lvl().poolD : 0)); }
function nCues() { return play.started ? play.cues.filter(c => c.kind === 'real').length : lvl().cues; }
function setPlayTiming(on) {
  // in play, a tap reaches the cell body in about a quarter of a second, so timing feels direct
  if (on) { T_AXON = 0.05; T_BIND = 0.04; T_DEND = 0.08; AP_SCALE = 0.55; AP_TRAVEL = 1.2; REFRACT = 1.0; TAU = playRules().tau; RISE = 0.06; }
  else { T_AXON = 1.7; T_BIND = 1.9; T_DEND = 1.0; AP_SCALE = 1; AP_TRAVEL = 3.0; REFRACT = 2.6; TAU = 0.7; RISE = 0; }
}
function setTut(html, step) { const el = $('tut'); if (!el) return; if (!html) { el.classList.remove('on'); return; } el.innerHTML = (step ? `<small>${step}</small>` : '') + html; el.classList.add('on'); }
function applyRules() {
  const r = playRules(), basics = r === PLAY_RULES.healthy;
  A_E = r.A; TAU = r.tau; A_I = basics ? -8 : ({ parkinsons: -4.5, epilepsy: -3, schizophrenia: -4 }[condition] ?? -8);
}
function playReset() {
  play.tut = null;
  const r = playRules();
  Object.assign(play, { lives: LIVES, started: false, done: false, out: false, cues: [], score: 0, combo: 0, maxCombo: 0, presses: 0, misfires: 0, fizzles: 0, braked: 0,
    pools: [r.pool, r.pool, condition === 'alzheimers' ? 0 : r.pool], refillAcc: [0, 0, 0], next: 0, brakeT: simT, echo: null, endAt: 0, tries: 0,
    pulses: null, intr: [], freezes: [], frozen: null, faded: false, intrusions: 0, unfrozen: 0, resisted: 0 });
  spikes.length = kernels.length = blobs.length = 0; ap = null;
  A_E = r.A; A_I = { parkinsons: -4.5, epilepsy: -3, schizophrenia: -4 }[condition] ?? -8; setPlayTiming(true);
  $('ncard').innerHTML = `<small>YOU ARE PLAYING · ${lvl().name.toUpperCase()}</small><b>${r.neuron}</b><span>${r.rule}</span>
    <div class="keys"><i>SPACE</i> tap ×3 quickly${r.brakeKey ? ' · <i>B</i> stop an echo' : ''} · <i>H</i> how to play</div>`;
  $('presult').classList.remove('on'); $('bkey').style.display = r.brakeKey ? 'block' : 'none';
  $('rings').innerHTML = ''; playHud();
  // first time in play: the full walkthrough; first time in a condition: just its twist
  if (!play.tutDone.basics) tutStart('one');
  else if (condition !== 'healthy' && !play.tutDone[condition]) tutStart('twist');
  else tutStart('ready');
}
// ---------------- walkthrough
function tutStart(step) {
  timers.length = 0;
  play.tut = { step, t: simT, n: 0 }; applyRules(); play.cues = []; play.tries = 0; play.echo = null;
  const r = playRules(), sk = ' <span class="dim">(S skips the walkthrough)</span>';
  if (step === 'one') { setTut('Press <b>SPACE</b> once. One neighbour fires and the voltage (graph on the right) gets a small bump, then it fades. <b>One input isn\'t enough</b> to make the neuron fire.' + sk, 'HOW TO PLAY · 1 of 4'); say('<b>How to play:</b> press SPACE once and watch the voltage graph.'); }
  else if (step === 'three') { setTut('Now tap <b>SPACE three times quickly</b> (tap-tap-tap). Close together, the bumps <b>add up</b> past the threshold line and the neuron fires an <b>action potential</b>.' + sk, 'HOW TO PLAY · 2 of 4'); }
  else if (step === 'ring') { waitSpace('Now the timing. A <b>gold ring</b> shrinks onto the neuron. When it turns bright, tap-tap-tap so the neuron fires <b>as the ring lands</b>. This one is practice: it doesn\'t count.' + sk, 'HOW TO PLAY · 3 of 4', () => practiceCue(1.6), 'start the practice ring'); }
  else if (step === 'twist') { waitSpace(r.twist, `${r.neuron.toUpperCase()} · WHAT'S DIFFERENT`, () => { if (!r.brakeKey) practiceCue(1.6); else setTut('Tap SPACE twice to fire it, then press <b>B</b> when the red ring shows.', 'EPILEPSY · PRACTICE'); }, r.brakeKey ? 'try it' : 'start the practice ring'); }
  else if (step === 'ready') {
    const li = play.level[condition] || 0;
    setTut(`<b>${lvl().name}:</b> ${(BRIEF[condition] || BRIEF.healthy)[li]}<br><br><span class="dim">Off-cue spikes cost a heart (you have 3). Vesicles (gold dots at the bottom) run out if you mash. Grade B or better unlocks the next round.</span><br><br>Press <b>SPACE</b> to start.`, `${playRules().neuron.toUpperCase()} · READY`);
    say(`<b>${r.neuron}:</b> ${r.rule} Press SPACE to start.`);
  }
}
function practiceCue(delay) { play.cues = [{ T: alignCue(simT + delay + RING_T * 0.4), res: null, practice: true, kind: 'real' }]; }
function tutNext() {
  const s = play.tut && play.tut.step;
  if (s === 'one') tutStart('three');
  else if (s === 'three') tutStart('ring');
  else if (s === 'ring') { play.tutDone.basics = true; if (condition !== 'healthy' && !play.tutDone[condition]) tutStart('twist'); else tutStart('ready'); }
  else if (s === 'twist') { play.tutDone[condition] = true; tutStart('ready'); }
}
function tutSkip() { play.tutDone.basics = true; play.tutDone[condition] = true; tutStart('ready'); }
// Parkinson's: put the target in the middle of a gap between beta pulses
function alignCue(T) {
  const r = playRules(); if (!r.brake) return T;
  if (play.pulses) { for (let i = 0; i < play.pulses.length - 1; i++) { const p = play.pulses[i]; if (p + 0.7 >= T && play.pulses[i + 1] - p >= 0.95) return p + 0.7; } return T; }
  const k = Math.ceil((T - play.brakeT - 0.7) / r.brake); return play.brakeT + k * r.brake + 0.7;
}
function startRound() {
  const r = playRules(), L = lvl();
  play.tut = null; setTut(null); applyRules();
  play.started = true; play.t0 = simT; play.brakeT = simT; play.cues = []; play.intr = []; play.freezes = []; play.frozen = null; play.faded = false;
  const O = ob(), pm = poolMax(); play.pools = play.pools.map((v, i) => inputs[i].lost ? 0 : pm);
  if (r.brake) { play.pulses = []; let pt = simT + 0.4; while (pt < simT + 120) { play.pulses.push(pt); pt += O.irregular ? 0.78 + Math.random() * 0.5 : r.brake; } }
  // pick which rings get a quick pair, a fake ring after them, an intrusion after them, or a freeze before them
  const pick = (n, from, avoid) => { const out = new Set(); let guard = 0; while (out.size < n && guard++ < 200) { const k = from + ((Math.random() * (L.cues - from - 1)) | 0); if (!avoid.has(k)) out.add(k); } return out; };
  const none = new Set(), pairs = pick(L.pairs, 1, none);
  const fakes = pick((O.decoys || 0) + (O.phantoms || 0), 0, pairs), intr = pick(O.intr || 0, 1, new Set([...pairs, ...fakes])), frz = pick(O.freezes || 0, 1, none);
  const fakeKind = O.decoys ? 'decoy' : 'phantom';
  let t = simT + 2.6;
  for (let i = 0; i < L.cues; i++) {
    if (frz.has(i)) t += 1.4;                                   // room for the freeze before this ring
    const T = alignCue(t); play.cues.push({ T, res: null, kind: 'real' });
    if (frz.has(i)) play.freezes.push({ at: T - 2.3, T, done: false });
    t = T + (pairs.has(i) ? 1.35 : r.gap * L.gap + (i % 3 === 2 ? 0.5 : 0) + Math.random() * 0.4);
    if (fakes.has(i)) { const F = alignCue(T + 1.6); play.cues.push({ T: F, res: null, kind: fakeKind }); t = Math.max(t, F + 1.6); }
    if (intr.has(i)) { play.intr.push(T + 1.3); t = Math.max(t, T + 2.8); }
  }
  play.cues.sort((a, b) => a.T - b.T);
  const sm = $('ncard').querySelector('small'); if (sm) sm.textContent = `YOU ARE PLAYING · ${L.name.toUpperCase()}`;
  say(`<b>${L.name}.</b> ${(BRIEF[condition] || BRIEF.healthy)[play.level[condition] || 0]}`);
}
function press() {
  if (mode !== 'play') return;
  $('key').classList.remove('hit'); void $('key').offsetWidth; $('key').classList.add('hit');
  if (play.done) { playReset(); return; }
  if (play.tut && play.tut.wait) { const f = play.tut.wait; play.tut.wait = null; setTut(null); f(); return; }
  if (play.tut && play.tut.step === 'ready') { startRound(); return; }
  const r = playRules(), live = [0, 1, 2].filter(i => !inputs[i].lost && play.pools[i] > 0);
  play.presses++;
  if (play.frozen) {                                        // Parkinson's freeze: taps don't get through; a steady beat breaks it
    const F = play.frozen; F.taps.push(simT); if (F.taps.length > 4) F.taps.shift();
    if (F.taps.length === 4) {
      const d = [F.taps[1] - F.taps[0], F.taps[2] - F.taps[1], F.taps[3] - F.taps[2]], m = (d[0] + d[1] + d[2]) / 3;
      if (m >= 0.2 && m <= 0.75 && Math.max(...d.map(x => Math.abs(x - m))) < 0.3 * m) { play.frozen = null; play.unfrozen++; play.score += 80; popup('UNFROZEN!', 'good', 'a steady beat got it moving'); }
      else popup('KEEP IT STEADY', 'warn', 'four evenly spaced taps');
    }
    return;
  }
  lastPress = simT;
  if (play.tut && play.tut.step === 'one') { play.tut.n++; if (play.tut.n === 1) later(0.9, () => { if (play.tut && play.tut.step === 'one') { waitSpace('See the small bump on the graph? It faded before reaching the dashed <b>threshold</b> line.', 'HOW TO PLAY · 1 of 4', tutNext); } }); }
  if (!live.length) { play.fizzles++; popup('OUT OF VESICLES', 'warn', 'wait a moment for them to refill'); return; }
  const i = live[play.next++ % live.length]; play.pools[i]--;
  const dr = ob().drift, drift = dr ? 0.08 + 0.08 * Math.sin((simT - play.t0) * Math.PI * 2 / 17) : 0;   // round 3: timing wanders
  if (r.jitter) fireInput(i, 0.75 + Math.random() * 0.4, drift + Math.random() * (dr ? 0.1 : 0.2)); else fireInput(i);
}
function brakeKey() {
  if (mode !== 'play' || play.done || !playRules().brakeKey) return;
  fireInput(3);                                             // the inhibitory neighbour fires (blue), for show
  if (play.echo) {
    const chained = play.echo.chained; play.echo = null; play.braked++; if (play.started) play.score += 100; popup('BRAKED!', 'good', 'echo stopped');
    const O = ob(); if (play.started && O.chain && !chained && Math.random() < O.chain) later(0.25, () => { if (!play.done) { play.echo = { t0: simT, at: simT + O.win, win: O.win, chained: true }; popup('IT CAME BACK', 'warn', 'brake again!'); } }); if (play.tut && play.tut.step === 'twist') { waitSpace('<b>Nice!</b> That\'s what the lost inhibitory cells used to do for this neuron.', 'EPILEPSY', tutNext); } }
  else if (play.started) { play.score = Math.max(0, play.score - 20); popup('NO ECHO', 'warn', 'only brake when the red ring shows'); }
}
function playStep(dt) {
  const r = playRules();
  for (let i = timers.length - 1; i >= 0; i--) if (timers[i] && simT >= timers[i].at) { const f = timers[i].fn; timers.splice(i, 1); f(); }
  for (let i = 0; i < 3; i++) { if (inputs[i].lost) continue; play.refillAcc[i] += dt;
    const rf = r.refill * (play.started ? lvl().refillK : 1), pm = poolMax();
    while (play.refillAcc[i] >= rf) { play.refillAcc[i] -= rf; play.pools[i] = Math.min(pm, play.pools[i] + 1); } }
  if (r.brake) {
    if (play.pulses && play.started) { while (play.pulses.length && simT >= play.pulses[0]) { play.brakeT = play.pulses.shift(); fireInput(3); } }
    else if (simT - play.brakeT >= r.brake) { play.brakeT += r.brake; fireInput(3); }
  }
  if (play.started && !play.done) {
    for (let i = play.intr.length - 1; i >= 0; i--) if (simT >= play.intr[i]) { play.intr.splice(i, 1); kernels.push({ t0: simT, amp: 26, kind: 'E', self: true, intrusion: true }); }
    for (const f of play.freezes) {
      if (!f.done && simT >= f.at) { f.done = true; play.frozen = { taps: [], T: f.T }; }
    }
    if (play.frozen && simT > play.frozen.T + lvl().good) { play.frozen = null; }   // the moment passed
    const O = ob();
    if (O.fade && !play.faded && play.cues.filter(c => c.kind === 'real' && c.res).length >= Math.floor(nCues() / 2)) {
      play.faded = true; A_E *= 0.88; popup('A SYNAPSE IS FADING', 'warn', 'every input is weaker now');
    }
  }
  if (play.echo && simT >= play.echo.at) { play.echo = null; kernels.push({ t0: simT, amp: 24, kind: 'E', self: true, echo: true }); }
  if (play.done) return;
  const active = play.started || (play.tut && play.cues.length);
  if (play.started) {
    if (r.noise && Math.random() < r.noise * dt) fireInput((Math.random() * 3) | 0, 0.5 + Math.random() * 0.45, 0, true);
    if (r.stray && Math.random() < r.stray * dt) { const i = (Math.random() * 3) | 0; fireInput(i, 1.0, 0, true); fireInput((i + 1) % 3, 1.0, 0.03, true); fireInput((i + 2) % 3, 0.7, 0.06, true); }
  }
  if (!active) return;
  for (const c of play.cues) if (!c.res && simT > c.T + lvl().good) {
    if (c.kind === 'decoy') { c.res = 'avoided'; play.resisted++; play.score += 50; popup('RESISTED', 'good', 'you ignored the distraction · +50'); continue; }
    if (c.kind === 'phantom') { c.res = 'avoided'; play.resisted++; play.score += 50; popup('NOT REAL', 'good', 'you didn\'t fall for the phantom · +50'); continue; }
    c.res = 'miss'; play.combo = 0; popup('MISS', 'bad', play.frozen ? 'still frozen' : lastPress > c.T - 2 ? 'not enough taps close together' : 'no taps');
    if (c.practice) practiceResult(false, null);
  }
  if (play.started && !play.endAt && play.cues.every(c => c.res)) play.endAt = simT + 1.4;
  if (play.endAt && simT > play.endAt) playEnd();
}
function practiceResult(ok, err) {
  play.tries++;
  const s = play.tut && play.tut.step; if (!s) return;
  const how = err == null ? 'It didn\'t fire in time: tap three times close together as the ring turns bright.' : err < 0 ? `You fired <b>${(-err).toFixed(2)} s early</b>: start tapping a little later.` : `You fired <b>${err.toFixed(2)} s late</b>: start tapping a little sooner.`;
  if (ok || play.tries >= 3) { waitSpace(ok ? '<b>Perfect timing!</b> That\'s the whole game.' : 'Close enough. You\'ll get the feel in the real round.', s === 'twist' ? 'PRACTICE' : 'HOW TO PLAY · 3 of 4', tutNext); }
  else { waitSpace(how, s === 'twist' ? 'PRACTICE' : 'HOW TO PLAY · 3 of 4', () => practiceCue(1.4), 'try another practice ring'); }
}
function playAP() {
  let mineV = 0, selfV = 0, echoV = 0, intrV = 0;
  for (const k of kernels) if (k.kind === 'E') { const v = (k.ampWas ?? k.amp) * kernel(simT - k.t0); if (k.echo) echoV += v; else if (k.intrusion) intrV += v; else if (k.self) selfV += v; else mineV += v; }
  const kind = intrV > mineV && intrV >= echoV ? 'intrusion' : echoV > mineV && echoV >= selfV ? 'echo' : (mineV >= selfV && simT - lastPress < 2.0) ? 'mine' : 'stray';
  // the cinematic moment: a short slow-motion zoom on the neuron (it stays in view, so you can react)
  slowUntil = performance.now() + 750; lastAPreal = performance.now();
  $('flash').classList.remove('on'); void $('flash').offsetWidth; $('flash').classList.add('on');
  // epilepsy: a spike you caused may echo; it's announced with a red ring, and B stops it
  const r = playRules();
  if (kind === 'mine' && r.echo && !play.echo && (play.started || (play.tut && play.tut.step === 'twist'))) {
    const O = ob(), pe = play.started ? O.echo : 1, win = O.win || 1.1;
    if (Math.random() < pe) play.echo = { t0: simT, at: simT + win, win };
  }
  if (play.tut) {
    if (play.tut.step === 'three' && kind === 'mine') { waitSpace('<b>That\'s an action potential!</b> Three bumps close together crossed the threshold.', 'HOW TO PLAY · 2 of 4', tutNext); return; }
    if (kind === 'echo' && play.tut.step === 'twist') { setTut('The echo fired by itself: runaway firing like that is how a seizure starts. Tap twice again, and press <b>B</b> as soon as the red ring appears.', 'EPILEPSY'); return; }
    if (play.cues.length && kind === 'mine') judgeAP(kind);
    return;
  }
  if (!play.started || play.done) return;
  judgeAP(kind);
}
function judgeAP(kind) {
  const L = lvl(), open = play.cues.filter(c => !c.res);
  if (kind === 'echo') { play.misfires++; play.combo = 0; loseLife('ECHO!', 'it fired again by itself: press B when the red ring shows'); return; }
  if (kind === 'intrusion') { play.intrusions++; play.combo = 0; loseLife('INTRUSION', 'a stray thought fired it: nothing you could do'); return; }
  if (kind === 'stray') { play.misfires++; play.combo = 0; play.score = Math.max(0, play.score - 50); popup('STRAY SPIKE', 'warn', 'the condition fired it · −50 points, no heart lost'); return; }
  const c = open.find(c => c.kind === 'real' && Math.abs(simT - c.T) <= L.good);
  const fake = !c && open.find(c => c.kind !== 'real' && Math.abs(simT - c.T) <= L.good + 0.15);
  if (fake) { fake.res = 'fell'; play.combo = 0; play.misfires++;
    if (fake.kind === 'decoy') loseLife('IMPULSE!', 'that was a blue distractor ring'); else loseLife('PHANTOM!', 'that ring wasn\'t real: it vanished before landing');
    return; }
  if (c) {
    const err = simT - c.T, perfect = Math.abs(err) <= L.perfect;
    c.res = perfect ? 'perfect' : 'good';
    if (c.practice) { popup(perfect ? 'PERFECT!' : 'GOOD', perfect ? 'perfect' : 'good', perfect ? '' : `${Math.abs(err).toFixed(2)} s ${err < 0 ? 'early' : 'late'}`); practiceResult(true, err); return; }
    play.combo++; play.maxCombo = Math.max(play.maxCombo, play.combo);
    play.score += (perfect ? 300 : 120) + 40 * (play.combo - 1);
    popup(perfect ? 'PERFECT!' : 'GOOD', perfect ? 'perfect' : 'good', (perfect ? '' : `${Math.abs(err).toFixed(2)} s ${err < 0 ? 'early' : 'late'} · `) + (play.combo > 1 ? `${play.combo}× combo` : ''));
  } else {
    const soon = open.find(c => c.kind === 'real' && c.T - simT > 0 && c.T - simT < 1.8);
    if (soon && soon.practice) { popup('TOO EARLY', 'bad', `${(soon.T - simT).toFixed(2)} s before the ring landed`); practiceResult(false, simT - soon.T); soon.res = 'miss'; return; }
    if (play.tut) return;
    const late = play.cues.find(c => c.kind === 'real' && c.res === 'miss' && simT - c.T > 0 && simT - c.T < L.good + 0.6);
    if (late) { popup('TOO LATE', 'bad', `${(simT - late.T).toFixed(2)} s after the ring landed`); return; }   // already a miss: no heart on top
    play.combo = 0; play.misfires++;
    loseLife(soon ? 'TOO EARLY' : 'OFF CUE', soon ? `${(soon.T - simT).toFixed(2)} s before the ring landed` : 'no ring was landing');
  }
}
function loseLife(text, sub) {
  if (play.lives <= 0 || play.done) return;
  play.lives--; play.score = Math.max(0, play.score - 100);
  popup(text, 'bad', `${sub} · −1 heart`);
  $('playhud').classList.remove('hurt'); void $('playhud').offsetWidth; $('playhud').classList.add('hurt');
  if (play.lives <= 0) { play.cues.forEach(c => { if (!c.res) c.res = 'miss'; }); play.out = true; setTimeout(playEnd, 900); }
}
function popup(text, kind, sub = '') {
  const box = $('pops'); while (box.children.length > 1) box.firstChild.remove();       // never stack more than two
  const d = document.createElement('div'); d.className = 'pop ' + kind; d.innerHTML = text + (sub ? `<small>${sub}</small>` : '');
  box.appendChild(d); setTimeout(() => d.remove(), 1600);
}
function playEnd() {
  if (play.done) return; play.done = true; play.echo = null;
  const N = nCues(), hits = play.cues.filter(c => c.res === 'perfect' || c.res === 'good').length, perf = play.cues.filter(c => c.res === 'perfect').length;
  const acc = Math.round(100 * (perf + 0.6 * (hits - perf)) / N);
  const grade = play.out ? 'D' : acc >= 90 && play.lives === LIVES ? 'S' : acc >= 72 ? 'A' : acc >= 52 ? 'B' : acc >= 32 ? 'C' : 'D';
  const key = condition + (play.level[condition] || 0), prev = play.best[key]; if (!prev || play.score > prev) play.best[key] = play.score;
  const healthyBest = play.best.healthy0, li = play.level[condition] || 0, up = ['S', 'A', 'B'].includes(grade) && li < LEVELS.length - 1;
  if (up) play.level[condition] = li + 1;
  const lesson = {
    healthy: 'That\'s a healthy neuron: a few inputs close together, with vesicles to spare. Now try a condition and feel the difference.',
    epilepsy: `You stopped ${play.braked} echo${play.braked === 1 ? '' : 'es'}. With weak brakes and new self-connections, one spike feeds the next: that runaway firing is how a seizure starts.`,
    alzheimers: `You fired from memory, ${play.fizzles} tap${play.fizzles === 1 ? '' : 's'} found no vesicles${play.faded ? ', and a synapse faded mid-round' : ''}. With synapses lost and supplies slow to refill, memory circuits struggle to get a signal through in time.`,
    schizophrenia: `${play.intrusions} intrusion${play.intrusions === 1 ? '' : 's'} you couldn't stop, and ${play.resisted} phantom${play.resisted === 1 ? '' : 's'} you saw through. When you can't fully trust your inputs or your own timing, every decision gets harder: that's the noisy, mistimed signalling linked to schizophrenia.`,
    parkinsons: `The beta brake crushed inputs on its beat, and you broke ${play.unfrozen} freeze${play.unfrozen === 1 ? '' : 's'} with a steady rhythm. Rhythmic cues really do help people with Parkinson's start moving again.`,
    adhd: `Bumps faded so fast you needed a tight burst, and you resisted ${play.resisted} distraction${play.resisted === 1 ? '' : 's'}. Holding focus and not acting on every impulse takes extra effort.`,
  }[condition];
  $('presult').innerHTML = `<h4>${play.out ? 'Out of hearts' : ['S', 'A'].includes(grade) ? 'Brilliant' : grade === 'B' ? 'Nice work' : 'Tough neuron'}</h4>
    <div class="grade">${grade}</div><div class="stats"><span><b>${play.score}</b> points</span><span><b>${hits}/${N}</b> on cue</span><span><b>${play.maxCombo}×</b> best combo</span></div>
    ${condition !== 'healthy' && healthyBest ? `<p class="cmp">Your healthy best: ${healthyBest} points</p>` : ''}
    <p class="lesson">${lesson}</p><p class="again">${up ? `Unlocked <b>${LEVELS[li + 1].name}</b>. Press <b>SPACE</b> to play it.` : `Grade B or better unlocks the next round. Press <b>SPACE</b> to try again.`} <span class="dim">H: how to play</span></p>`;
  $('presult').classList.add('on');
}
function playHud() {
  const r = playRules();
  $('pscore').textContent = play.score;
  $('plives').innerHTML = Array.from({ length: LIVES }, (_, i) => `<i class="${i < play.lives ? 'on' : ''}">♥</i>`).join('');
  $('pcombo').textContent = play.combo > 1 ? `${play.combo}× combo` : '';
  $('pcues').innerHTML = (play.started ? play.cues.filter(c => c.kind === 'real') : Array(lvl().cues).fill({})).map(c => `<i class="${c.res || ''}"></i>`).join('');
  const pm = poolMax(), blind = play.started && ob().blind;
  $('pools').innerHTML = [0, 1, 2].map(i => inputs[i].lost ? '<div class="pool lost">synapse lost</div>'
    : blind ? `<div class="pool"><span>S${i + 1}</span><em>?</em></div>`
    : `<div class="pool"><span>S${i + 1}</span>${Array.from({ length: pm }, (_, k) => `<i class="${k < play.pools[i] ? 'on' : ''}"></i>`).join('')}</div>`).join('');
  $('brake').style.display = r.brake ? 'block' : 'none';
  if (r.brake) $('brake').style.setProperty('--b', Math.max(0, 1 - (simT - play.brakeT) / 0.35).toFixed(2));
  $('bkey').classList.toggle('alert', !!play.echo);
}
function drawRings() {
  if (mode !== 'play') { $('rings').innerHTML = ''; return; }
  const q = V(0, 0.2, 0).project(camera), r = stage.getBoundingClientRect();
  const cx = (q.x + 1) / 2 * r.width, cy = (1 - q.y) / 2 * r.height;
  const box = $('rings'); box.style.left = cx + 'px'; box.style.top = cy + 'px';
  let html = `<div class="core"></div>`;
  const O = ob();
  for (const c of play.cues) {
    if (c.res) continue;
    const left = c.T - simT; if (left > RING_T || left < -lvl().good) continue;
    const k = Math.max(0, left) / RING_T, size = 64 + 300 * k, hot = left <= GO;
    let op = Math.min(1, (RING_T - left) * 1.8);
    if (c.kind === 'phantom') op *= Math.max(0, Math.min(1, (left - O.vanish) / 0.12));            // vanishes before landing
    if (c.kind === 'real' && O.hide && (play.started || play.tut)) op *= Math.max(0, Math.min(1, (left - O.hide) / 0.15));   // Alzheimer's: fades out
    if (op <= 0.01) continue;
    html += `<div class="ring ${c.kind === 'decoy' ? 'decoy' : hot ? 'hot' : ''}" style="width:${size}px;height:${size}px;opacity:${op.toFixed(2)}"></div>`;
  }
  if (play.frozen) html += `<div class="ice"></div><div class="echotxt icetxt">FROZEN · tap a steady beat ${'●'.repeat(play.frozen.taps.length)}${'○'.repeat(4 - play.frozen.taps.length)}</div>`;
  html += `<div class="gozone" style="width:${64 + 300 * GO / RING_T}px;height:${64 + 300 * GO / RING_T}px"></div>`;
  if (play.echo) { const k = Math.max(0, (play.echo.at - simT) / (play.echo.win || 1.1)), size = 70 + 230 * k;
    html += `<div class="echo" style="width:${size}px;height:${size}px"></div><div class="echotxt">ECHO · press B</div>`; }
  box.innerHTML = html;
}
addEventListener('keydown', e => {
  if (e.code === 'Space') { e.preventDefault(); press(); }
  if (e.code === 'KeyB') brakeKey();
  if (e.code === 'KeyH' && mode === 'play') { play.done = false; $('presult').classList.remove('on'); play.started = false; play.tutDone.basics = false; play.tutDone[condition] = false; playReset(); }
  if (e.code === 'KeyS' && mode === 'play' && play.tut && play.tut.step !== 'ready') tutSkip();
});


// camera shots
function shotPose(name) {
  if (name.startsWith('syn')) { const t = inputs[+name.slice(3)].bouton.position.clone().lerp(V(0, 0), 0.25);
    return { t, p: t.clone().add(V(2.5, 1.5, 15)) }; }
  if (name === 'soma') return { t: V(0, -0.2), p: V(3.5, 1.2, 15.5) };
  if (name === 'axon') { const u = ap ? Math.min(Math.max((simT - ap.t0 - 0.3) / 3.0, 0), 1) : 0.5; const t = axonC.getPointAt(u);
    return { t, p: t.clone().add(V(5.5, 1.5, 13)) }; }
  if (name === 'terminal') return { t: V(1.6, -13.4), p: V(6, -11, 13) };
  if (name === 'far') return { t: V(0, -2), p: V(14, 8, 120) };
  if (name === 'play') return { t: V(0.5, -1.5), p: V(4, 1.5, 24) };
  if (name === 'apcam') return { t: V(0, -0.4), p: V(2.2, 0.8, 10) };
  return { t: V(0, -0.8), p: V(4, 1.5, 34) };
}

// ------------------------------------------------------------------ voltage graph
const tc = $('trace'), tx = tc.getContext('2d');
function fit(c) { const r = c.getBoundingClientRect(), d = devicePixelRatio || 1; if (c.width !== Math.round(r.width * d)) { c.width = Math.round(r.width * d); c.height = Math.round(r.height * d); } return d; }
function phaseText() {
  if (ap) { const s = simT - ap.t0; return s < 0.3 ? ['Na⁺ rushing in', '#FFB070'] : s < 0.8 ? ['K⁺ flowing out', '#8FD0FF'] : ['Resetting below rest', '#9FB4E0']; }
  if (inhNow > 0.25) return ['Pulled down by inhibition', '#9FB4E0'];
  if (V_now > -68.5) return [V_now > -58 ? 'Close to threshold!' : 'EPSP: voltage rising', '#E8C063'];
  return ['Resting', '#8A8270'];
}
function drawTrace() {
  const d = fit(tc), W = tc.width / d, H = tc.height / d;
  tx.setTransform(d, 0, 0, d, 0, 0); tx.clearRect(0, 0, W, H);
  const L = 52, R = 16, T = 84, B = H - 34;
  const y = v => T + (B - T) * (1 - (v + 90) / 140), x = t => L + (W - L - R) * (1 - (simT - t) / 16);
  tx.font = '11px -apple-system, Helvetica, sans-serif';
  for (let v = -80; v <= 40; v += 20) { tx.strokeStyle = 'rgba(237,228,204,.05)'; tx.beginPath(); tx.moveTo(L, y(v)); tx.lineTo(W - R, y(v)); tx.stroke(); }
  tx.fillStyle = '#6F6858'; [40, 0, -70].forEach(v => tx.fillText((v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v), 12, y(v) + 4));
  tx.strokeStyle = 'rgba(237,228,204,.25)'; tx.setLineDash([2, 4]); tx.beginPath(); tx.moveTo(L, y(-70)); tx.lineTo(W - R, y(-70)); tx.stroke();
  tx.strokeStyle = 'rgba(227,155,58,.85)'; tx.setLineDash([6, 5]); tx.beginPath(); tx.moveTo(L, y(-55)); tx.lineTo(W - R, y(-55)); tx.stroke(); tx.setLineDash([]);
  tx.fillStyle = '#E39B3A'; tx.fillText('threshold  −55 mV', L + 6, y(-55) - 6);
  tx.fillStyle = '#8A8270'; tx.fillText('rest  −70 mV', L + 6, y(-70) + 14);
  if (hist.length > 1) {
    // fill: gold above rest, blue below
    const grad = tx.createLinearGradient(0, y(40), 0, y(-90));
    grad.addColorStop(0, 'rgba(255,214,120,.35)'); grad.addColorStop((y(-70) - y(40)) / (y(-90) - y(40)), 'rgba(255,214,120,.04)');
    grad.addColorStop((y(-70) - y(40)) / (y(-90) - y(40)) + 0.001, 'rgba(140,170,240,.05)'); grad.addColorStop(1, 'rgba(140,170,240,.35)');
    tx.fillStyle = grad; tx.beginPath(); tx.moveTo(x(hist[0][0]), y(-70));
    hist.forEach(([t, v]) => tx.lineTo(x(t), y(v))); tx.lineTo(x(hist[hist.length - 1][0]), y(-70)); tx.fill();
    const line = (w, col, blur) => { tx.lineWidth = w; tx.strokeStyle = col; tx.shadowColor = '#FFC85A'; tx.shadowBlur = blur; tx.beginPath();
      hist.forEach(([t, v], i) => i ? tx.lineTo(x(t), y(v)) : tx.moveTo(x(t), y(v))); tx.stroke(); tx.shadowBlur = 0; };
    line(5, 'rgba(255,200,90,.18)', 14); line(2, '#F2CF7A', 0);
    // annotate a visible action potential
    let peak = null; for (const [t, v] of hist) if (v > 30 && (!peak || v > peak[1])) peak = [t, v];
    if (peak) { tx.fillStyle = '#FFE4A8'; tx.fillText('action potential', Math.min(x(peak[0]) - 40, W - R - 96), y(peak[1]) - 8); }
  }
  for (const m of marks) { if (simT - m.t > 16 || m.t > simT) continue; tx.fillStyle = m.kind === 'E' ? '#D9A82E' : '#9FB4E0';
    tx.beginPath(); tx.arc(x(m.t), B + 14, 3.2, 0, 7); tx.fill(); }
  while (marks.length && simT - marks[0].t > 17) marks.shift();
  tx.fillStyle = '#8A8270'; tx.fillText('inputs:', L - 44, B + 18);
  tx.fillStyle = '#D9A82E'; tx.fillText('● excitatory', W - R - 150, B + 18); tx.fillStyle = '#9FB4E0'; tx.fillText('● inhibitory', W - R - 70, B + 18);
  $('vm').textContent = `${V_now < 0 ? '−' : '+'}${Math.abs(Math.round(V_now))} mV`;
  const [pt, pc] = phaseText(); $('phase').textContent = pt; $('phase').style.color = pc;
}

// ------------------------------------------------------------------ frame
let last = performance.now();
const smooth = (cur, tgt, k) => cur.lerp(tgt, k);
const gov = { n: 0, sum: 0, warm: 90 };
function governor(rawDt) {                                   // keep the frame rate up on big or high-DPI screens
  if (gov.warm > 0) { gov.warm--; return; }
  gov.n++; gov.sum += rawDt;
  if (gov.n < 40) return;
  const avg = gov.sum / gov.n; gov.n = 0; gov.sum = 0;
  if (avg > 0.026) {                                         // under ~38 fps
    if (PR.v > 0.8) { PR.v = Math.max(0.75, PR.v * 0.82); resize(); }
    else if (fx) { fx = null; close.fx = null; resize(); }   // last resort: drop the glow
    gov.warm = 30;
  }
}
function frame(now) {
  requestAnimationFrame(frame);
  const rawDt = (now - last) / 1000;
  const dt = Math.min(rawDt, 0.1); last = now;
  if (hidden) { gov.warm = 60; return; }
  governor(Math.min(rawDt, 0.25));
  const nowR = performance.now();
  const slowTarget = mode === 'play' && nowR < slowUntil ? 0.28 : mode === 'guided' && voHold ? 0.1 : 1; timeScale += (slowTarget - timeScale) * Math.min(dt * 10, 1);
  if (mode === 'play') shot = nowR < lastAPreal + 700 ? 'apcam' : 'play';      // zoom in on each spike, then straight back
  const sdt = paused ? 0 : dt * speed * (mode === 'free' ? freeSpeed : 1) * (mode === 'play' || mode === 'guided' ? timeScale : 1);
  if (sdt) { stepSim(sdt); close.step(sdt); }
  // presynaptic spikes travelling along each neighbour's axon
  for (const inp of inputs) {
    const list = spikes.filter(s => s.inp === inp && simT >= s.t0).map(s => [Math.min((simT - s.t0) / T_AXON, 1), 1.6]);
    setPulses(inp.mat, list);
    const f = inp.flash !== undefined ? Math.max(0, 1 - (simT - inp.flash) / 1.4) : 0;
    inp.bMat.uniforms.uAct.value = f * 1.4;
    if (inp.kind === 'I') inhBoutons.forEach(b => (b.material.uniforms.uAct.value = f * 1.4));
    if (inp.spine) inp.spine.userData.mat.uniforms.uAct.value = Math.max(0, f - 0.3) * 1.2;
  }
  // dendritic signals flowing to the soma, fading as they go
  for (const d of dendrites) setPulses(d.userData.mat, []);
  for (const b of blobs) { const k = (simT - b.t0) / T_DEND; if (k >= 0 && k <= 1) setPulses(b.inp.host.userData.mat, [[HOST_U * (1 - k), 1.3 * (1 - 0.5 * k)]]); }
  // soma colour follows the voltage; inhibition cools it; a spike flashes it white
  const v01 = Math.min(Math.max((V_now - V_REST) / (V_TH - V_REST), 0), 1.4);
  const spikeK = ap ? Math.max(0, 1 - (simT - ap.t0) / 0.9) : 0;
  somaMat.uniforms.uAct.value = 0.3 * v01 + 1.2 * spikeK;
  somaMat.uniforms.uCool.value = Math.min(inhNow * 0.9, 0.8);
  hillockMat.uniforms.uAct.value = 0.6 * v01 + 2.5 * spikeK;
  somaGlow.visible = v01 > 0.03 || spikeK > 0; somaGlow.material.opacity = Math.min(0.8, 0.1 * v01 + 0.55 * spikeK); somaGlow.scale.setScalar(3.5 + 2.5 * spikeK);
  // shock ring at the moment of firing
  const rs = ap ? simT - ap.t0 : 9;
  ring.material.opacity = rs < 1.4 ? (1 - rs / 1.4) * 0.45 : 0; ring.scale.setScalar(1 + rs * 4); ring.lookAt(camera.position);
  // the action potential jumping node to node
  nodeGlows.forEach(g => (g.visible = false)); setPulses(axonMat, []); myelin.forEach(m => { m.userData.mat.uniforms.uAct.value = 0; setPulses(m.userData.mat, []); });
  if (ap) {
    const s = simT - ap.t0;
    if (s > 0.3 * AP_SCALE) {
      const k = Math.min((s - 0.3 * AP_SCALE) / AP_TRAVEL, 1), seg = k * NODES.length, ni = Math.floor(seg), f = seg - ni;
      const jump = f < 0.3 ? f / 0.3 : 1;
      const a = ni === 0 ? 0 : NODES[ni - 1], b = NODES[Math.min(ni, NODES.length - 1)];
      if (k < 1) setPulses(axonMat, [[a + (b - a) * jump, 2.0]]);
      if (ni > 0 && ni <= myelin.length && jump < 1) { const mm = myelin[ni - 1].userData.mat; setPulses(mm, [[jump, 1.1]]); mm.uniforms.uAct.value = 0.25; }
      for (let i = 0; i < Math.min(ni + 1, NODES.length); i++) { const age = seg - i - (i === ni ? 0 : 0); if (age < 2.2 && (i < ni || jump >= 1)) { nodeGlows[i].visible = true; nodeGlows[i].material.opacity = Math.max(0, 1 - age * 0.45); nodeGlows[i].scale.setScalar(1.8 - age * 0.3); } }
      if (k >= 1 && !ap.out) { ap.out = true; ap.outT = simT; close.release('E', 'out'); }
    }
  }
  const of = ap && ap.out ? Math.max(0, 1 - (simT - ap.outT) / 1.6) : 0;
  outBoutonMat.uniforms.uAct.value = of * 1.5;
  sproutMat.uniforms.uAct.value = ap ? Math.max(0, 1.2 - (simT - ap.t0) * 0.8) * M.sprout : 0; nextMat.uniforms.uAct.value = Math.max(0, of - 0.2);
  stepMorph(dt);
  { const L = MORPH_LABELS[condition] || [], r = stage.getBoundingClientRect();
    morphEls.forEach((el, i) => { const it = L[i]; el.style.display = it && shot !== 'far' && mode !== 'play' ? '' : 'none'; if (!it) return;
      if (el.textContent !== it[0]) el.textContent = it[0]; const q = it[1]().project(camera);
      el.style.left = ((q.x + 1) / 2 * r.width) + 'px'; el.style.top = ((1 - q.y) / 2 * r.height) + 'px'; }); }
  // the zoom-out field
  ghostMat.uniforms.uT.value = simT; ghostMat.uniforms.uA.value += ((ghostsOn ? 1 : 0) - ghostMat.uniforms.uA.value) * Math.min(dt * 0.8, 1); ghosts.visible = ghostMat.uniforms.uA.value > 0.01;
  // dust drifts slowly
  dustP.rotation.y += dt * 0.004; dustP.position.y = Math.sin(now / 9000) * 0.6;
  // camera follows the story unless the user is steering
  userHold = Math.max(0, userHold - dt);
  if ((mode === 'guided' || mode === 'play') && !userHold) {
    const pose = shotPose(shot), k = 1 - Math.exp(-dt * (mode === 'play' ? 3.2 : 1.1));
    smooth(camera.position, pose.p, k); smooth(controls.target, pose.t, k);
  }
  controls.update();
  if (fx) fx.comp.render(); else renderer.render(scene, camera);
  const r = stage.getBoundingClientRect();
  LABELS.forEach(([, at], i) => { const q = at().project(camera); const el = labelEls[i];
    el.style.left = ((q.x + 1) / 2 * r.width) + 'px'; el.style.top = ((1 - q.y) / 2 * r.height) + 'px'; el.style.display = q.z < 1 && shot !== 'far' ? '' : 'none'; });
  close.render(); $('cleft-t').textContent = close.title;
  if (mode === 'play') { playHud(); drawRings(); }
  drawTrace();
}
function resize() {
  const r = stage.getBoundingClientRect(); const d = PR.v;
  renderer.setPixelRatio(d); renderer.setSize(r.width, r.height, false);
  camera.aspect = r.width / r.height;
  camera.fov = camera.aspect < 0.9 ? Math.min(2 * Math.atan(Math.tan(19 * Math.PI / 180) * 0.9 / camera.aspect) * 180 / Math.PI, 85) : 38;   // portrait phones: keep the neuron in frame
  camera.updateProjectionMatrix();
  if (fx) { fx.comp.setPixelRatio(d); fx.comp.setSize(r.width, r.height); }
  close.resize();
}
addEventListener('resize', resize); resize();
requestAnimationFrame(frame);

// ------------------------------------------------------------------ controls (in-page when standalone; the app drives these through window.synapse)
function setMode(m) {
  mode = ['free', 'play'].includes(m) ? m : 'guided';
  document.body.classList.toggle('playing', mode === 'play');
  setPlayTiming(mode === 'play');
  ['guided', 'free', 'play'].forEach(k => $('b-' + k).classList.toggle('on', mode === k));
  $('free').classList.toggle('on', mode === 'free');
  if (mode === 'play') { shot = 'play'; ghostsOn = false; playReset(); showChapter(); return; }
  setCondition(condition);
  $('b-guided').classList.toggle('on', mode === 'guided'); $('b-free').classList.toggle('on', mode === 'free'); $('b-play').classList.toggle('on', mode === 'play');
  $('free').classList.toggle('on', mode === 'free');
  if (mode === 'guided') restartGuided();
  else { shot = 'overview'; say('<b>Free mode:</b> neighbours fire at random. Raise <b>excitatory input</b> until the neuron starts firing; add <b>inhibition</b> to hold it back.', 'free_intro'); }
  showChapter();
}
function setLabels(on) { $('labels').classList.toggle('off', !on); $('clabels').classList.toggle('off', !on); $('b-labels').classList.toggle('on', on); }
function fire(kind) { if (kind === 'one') fireInput(0); if (kind === 'three' || kind === 'block') { fireInput(0); fireInput(1); fireInput(2); } if (kind === 'block') fireInput(3); }
$('b-guided').onclick = () => setMode('guided'); $('b-free').onclick = () => setMode('free'); $('b-play').onclick = () => setMode('play');
$('b-labels').onclick = () => setLabels(!$('b-labels').classList.contains('on'));
$('b-one').onclick = () => fire('one'); $('b-three').onclick = () => fire('three'); $('b-block').onclick = () => fire('block');
$('s-exc').oninput = e => (rateE = e.target.value / 100); $('s-inh').oninput = e => (rateI = e.target.value / 100);
$('s-speed').oninput = e => (freeSpeed = e.target.value / 100);

const NOTES = {
  epilepsy: '<b>Epilepsy:</b> many inhibitory cells are lost, so the brakes are weak, and surviving axons <b>sprout</b> new connections, some looping back to excite their own neighbourhood. Both push the circuit toward runaway firing.',
  schizophrenia: '<b>Schizophrenia:</b> prefrontal layer 3 pyramidal neurons have <b>fewer spines</b>, shorter dendrites and smaller cell bodies, so fewer excitatory inputs. The fast inhibitory (PV) cells make less of their key protein.',
  alzheimers: '<b>Alzheimer\'s:</b> sticky <b>amyloid plaques</b> build up outside neurons, <b>tau tangles</b> fill them from inside, and spines and synapses are lost, often in clusters. Here Synapse 3 is gone and dendrites are broken.',
  parkinsons: '<b>Parkinson\'s:</b> the <b>dopamine fibres</b> (purple) die back. Neurons that depended on them, especially in the striatum, lose many of their <b>spines</b>.',
  adhd: '<b>ADHD:</b> neurons look structurally normal. The differences are in chemical signalling (dopamine, noradrenaline) and in how networks are timed, so the dopamine fibre here releases less.',
};
function setCondition(c) {
  condition = c || 'healthy'; setMorph(condition); A_E = 6.5; A_I = -8.0;
  if (condition === 'epilepsy') A_I = -8.0 * 0.35;
  if (condition === 'schizophrenia') { A_I = -4.0; A_E = 6.5 * 0.85; }
  const lost = condition === 'alzheimers'; inputs[2].lost = lost;
  [inputs[2].axon, inputs[2].spine].forEach(g => g.traverse(o => { if (o.material) { o.material.uniforms.uOpacity.value = lost ? 0.12 : 1; o.material.transparent = lost; o.material.depthWrite = !lost; } }));
  inputs[2].bouton.visible = !lost;
  $('note').innerHTML = NOTES[condition] || ''; $('note').style.display = NOTES[condition] && mode !== 'play' ? 'block' : 'none';
  if (mode === 'play') playReset();
}
window.synapse = {
  setMode, setCondition, setLabels, fire, press, brakeKey, setOutro(on) { outro = !!on; },
  showTitle() { const el = $('areatitle'); el.classList.remove('on'); void el.offsetWidth; el.classList.add('on'); },
  setInput(level) { rateE = Math.min(Math.max(level, 0), 1); $('s-exc').value = Math.round(rateE * 100); },
  setRates(e, i) { rateE = e; rateI = i; $('s-exc').value = Math.round(e * 100); $('s-inh').value = Math.round(i * 100); },
  setSpeed(s) { freeSpeed = s; $('s-speed').value = Math.round(s * 100); },
  voiceSpeaking: () => VO.speaking,
  setVoice(on) { VO.on = !!on; if (!on) VO.a.pause(); },
  setPaused(p) { paused = !!p; if (p) VO.a.pause(); }, setHidden(h) { const was = hidden; hidden = !!h; if (h) VO.a.pause(); if (!h) { last = performance.now(); if (was) window.synapse.showTitle(); } },
  restart() { spikes.length = kernels.length = blobs.length = 0; ap = null; restartGuided(); },
  state: () => ({ t: +simT.toFixed(2), V: +V_now.toFixed(1), aps: apCount, mode, condition, chapter, shot, play: { ...play, best: undefined } }),
  _play: () => play, _tutSkip: () => tutSkip(), _cond: () => playRules(), _ob: () => ob(), _lvl: () => play.level[condition] || 0,
  _skip(dt) { for (let i = 0; i < dt * 30; i++) { stepSim(1 / 30); close.step(1 / 30); } },
};
setCondition(params.get('condition') || 'healthy');
setMode(params.get('mode') || 'free');
window.ready = true;
