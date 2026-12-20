// The 3D synapse close-up: a cut-away axon terminal above, the receiving spine below, and the
// molecules that carry the signal across. Each release plays out as a small particle simulation.
import * as THREE from 'three';
import { membrane, withAlong, seeded, bloomComposer } from './syn_common.js';

const ease = x => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);
const COL = {
  ca: new THREE.Color(0xFFE066), glu: new THREE.Color(0x6FA8FF), gaba: new THREE.Color(0xB58CFF),
  na: new THREE.Color(0xFF9A4D), cl: new THREE.Color(0x6EE28A),
};

export class Closeup {
  constructor(canvas, labelBox) {
    this.canvas = canvas; this.labelBox = labelBox;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
    this.renderer.setClearColor(0x070605);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(36, 1, 0.1, 100);
    this.t = 99; this.kind = 'E'; this.title = ''; this.drift = 0;
    this.rnd = seeded(5);
    this.build();
    bloomComposer(this.renderer, this.scene, this.camera, 0.5, 0.4, 0.5).then(c => { this.fx = c; this.resize(); });
  }

  build() {
    const S = this.scene, rnd = this.rnd;
    S.add(new THREE.AmbientLight(0xffffff, 0.45));
    const k = new THREE.DirectionalLight(0xfff0d8, 1.3); k.position.set(4, 8, 6); S.add(k);
    const r = new THREE.DirectionalLight(0x7f95d0, 0.5); r.position.set(-6, -3, -4); S.add(r);

    // presynaptic terminal: back half of a rounded bulb, flattened where it meets the cleft
    this.preMat = membrane({ base: 0x3e2f12, rim: 0x9c7a34, glow: 0xFFD27A, texture: 2.2, side: THREE.DoubleSide });
    const pre = new THREE.SphereGeometry(4.2, 72, 48, Math.PI * 0.02, Math.PI * 0.96);   // half shell, open toward camera
    this.shape(pre, +1); withAlong(pre, 0.5);
    this.pre = new THREE.Mesh(pre, this.preMat); this.pre.position.y = 4.3; this.pre.rotation.y = Math.PI; S.add(this.pre);
    // postsynaptic spine head
    this.postMat = membrane({ base: 0x33280f, rim: 0x8a6a30, glow: 0xFFB24D, texture: 2.2, side: THREE.DoubleSide });
    const post = new THREE.SphereGeometry(4.2, 72, 48, Math.PI * 0.02, Math.PI * 0.96);
    this.shape(post, -1); withAlong(post, 0.5);
    this.post = new THREE.Mesh(post, this.postMat); this.post.position.y = -4.3; this.post.rotation.y = Math.PI; S.add(this.post);
    // postsynaptic density
    const psd = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.3, 0.16, 48, 1, false, 0, Math.PI),
      new THREE.MeshStandardMaterial({ color: 0x2a2010, roughness: 0.9 }));
    psd.position.y = -0.52; psd.rotation.y = Math.PI; S.add(psd);

    // vesicles, each holding a few transmitter molecules
    this.vesMat = new THREE.MeshPhysicalMaterial({ color: 0x9a9078, roughness: 0.2, metalness: 0, clearcoat: 0.6, transparent: true, opacity: 0.5 });
    this.vesicles = [];
    const placed = [];
    const dock = [[-1.1, -0.35], [0.0, -0.55], [1.15, -0.3], [-0.55, -1.2], [0.6, -1.2]];
    for (let i = 0; i < 20; i++) {
      let p;
      if (i < dock.length) p = new THREE.Vector3(dock[i][0], 0.95, dock[i][1]);
      else for (let tries = 0; tries < 50; tries++) {
        p = new THREE.Vector3((rnd() - 0.5) * 5, 1.5 + rnd() * 2.4, -0.3 - rnd() * 2.6);
        if (placed.every(q => q.distanceTo(p) > 0.75)) break;
      }
      placed.push(p);
      const g = new THREE.Group(); g.position.copy(p);
      const shell = new THREE.Mesh(new THREE.SphereGeometry(0.33, 24, 16), this.vesMat.clone()); g.add(shell);
      const dots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.055, 8, 6), new THREE.MeshBasicMaterial({ color: COL.glu }), 7);
      const m = new THREE.Matrix4();
      for (let d = 0; d < 7; d++) { m.makeTranslation((rnd() - 0.5) * 0.36, (rnd() - 0.5) * 0.36, (rnd() - 0.5) * 0.36); dots.setMatrixAt(d, m); }
      g.add(dots); S.add(g);
      this.vesicles.push({ g, shell, dots, home: p.clone(), docked: i < dock.length, active: i < 3 });
    }
    // mitochondrion: the terminal's power plant
    const mito = new THREE.Group();
    const mbody = new THREE.Mesh(new THREE.CapsuleGeometry(0.55, 1.9, 12, 24), new THREE.ShaderMaterial({
      uniforms: {}, vertexShader: `varying vec3 vP, vN; void main() { vP = position; vN = normalMatrix * normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying vec3 vP, vN; void main() { float s = smoothstep(0.35, 0.5, abs(fract(vP.y * 2.4) - 0.5) * 2.0);
        float l = 0.4 + 0.6 * max(dot(normalize(vN), normalize(vec3(0.4, 0.8, 0.6))), 0.0);
        vec3 c = mix(vec3(0.55, 0.28, 0.25), vec3(0.85, 0.55, 0.45), s) * l; gl_FragColor = vec4(c, 1.0); }` }));
    mito.add(mbody); mito.position.set(1.9, 3.0, -1.6); mito.rotation.set(0.3, 0.2, 1.15); S.add(mito); this.mito = mito;

    // calcium channels in the terminal membrane
    this.caCh = [];
    for (const [x, z] of [[-1.7, -0.6], [1.7, -0.5], [-0.6, -1.7], [0.7, 0.2]]) {
      const ch = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.42, 12), new THREE.MeshStandardMaterial({ color: 0xC9B060, emissive: 0x000000, roughness: 0.4 }));
      ch.position.set(x, 0.42, z); S.add(ch); this.caCh.push(ch);
    }
    // receptors: ring-shaped channel proteins on the postsynaptic density
    this.receptors = [];
    const rpos = [[-1.3, -0.4], [-0.45, -0.2], [0.45, -0.25], [1.3, -0.45], [-0.85, -1.2], [0.05, -1.15], [0.9, -1.25], [-0.2, -0.65]];
    for (const [x, z] of rpos) {
      const g = new THREE.Group(); g.position.set(x, -0.33, z);
      const subs = [];
      for (let s = 0; s < 5; s++) {
        const a = s / 5 * Math.PI * 2;
        const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.065, 0.32, 4, 10), new THREE.MeshStandardMaterial({ color: 0x7d8a60, roughness: 0.5, emissive: 0x000000 }));
        m.position.set(Math.cos(a) * 0.12, 0, Math.sin(a) * 0.12); g.add(m); subs.push({ m, a });
      }
      S.add(g); this.receptors.push({ g, subs, open: 0, boundUntil: -1, x, z });
    }
    // particles (ions and transmitter)
    this.N = 520;
    this.pm = new THREE.InstancedMesh(new THREE.SphereGeometry(0.07, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }), this.N);
    this.pm.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.pm.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(this.N * 3), 3);
    S.add(this.pm);
    this.parts = Array.from({ length: this.N }, () => ({ on: false }));
    // dust in the extracellular space
    const dust = new Float32Array(600 * 3); for (let i = 0; i < dust.length; i++) dust[i] = (rnd() - 0.5) * 18;
    const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(dust, 3));
    S.add(new THREE.Points(dg, new THREE.PointsMaterial({ color: 0x8a7a55, size: 0.03, transparent: true, opacity: 0.35 })));

    // labels
    this.labels = [
      ['Ca²⁺ channel', () => this.caCh[1].position.clone().add(new THREE.Vector3(0.9, 0.35, 0)), () => 1],
      ['vesicle (packed with transmitter)', () => this.vesicles[8].g.position.clone().add(new THREE.Vector3(0, 0.55, 0)), () => 1],
      ['mitochondrion (power)', () => this.mito.position.clone().add(new THREE.Vector3(0.2, 1.2, 0)), () => 1],
      ['synaptic cleft · 20 nm', () => new THREE.Vector3(-2.2, 0.02, 0.4), () => 1],
      ['receptors', () => new THREE.Vector3(2.35, -0.25, -0.3), () => 1],
      ['', () => new THREE.Vector3(-1.6, -1.6, 0.2), () => this.ionLabelA],
      ['', () => new THREE.Vector3(1.6, 0.25, 0.4), () => this.ntLabelA],
      ['our neuron (dendritic spine)', () => new THREE.Vector3(0, -2.2, 0.3), () => 0.8],
      ['', () => new THREE.Vector3(-2.3, 2.2, 0.3), () => 0.8],
    ];
    this.labelEls = this.labels.map(() => { const d = document.createElement('div'); d.className = 'clbl'; this.labelBox.appendChild(d); return d; });
    this.ionLabelA = 0; this.ntLabelA = 0;
  }

  shape(g, sgn) {   // flatten the side that faces the cleft into a membrane patch
    const p = g.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const lim = -4.2 + 0.2 + 0.035 * (v.x * v.x + v.z * v.z);
      if (sgn > 0 && v.y < lim) v.y = lim;
      if (sgn < 0) { v.y = -v.y; if (v.y < lim) v.y = lim; v.y = -v.y; }
      p.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals();
  }

  spawn(type, pos, vel, life) {
    const k = this.parts.findIndex(q => !q.on); if (k < 0) return null;
    const q = this.parts[k]; Object.assign(q, { on: true, type, p: pos.clone(), v: vel.clone(), age: 0, life, bound: null, state: 'free' });
    return q;
  }

  // Start a release: kind 'E' (glutamate) or 'I' (GABA). opts: { who, fewer }
  release(kind, who, opts = {}) {
    this.t = 0; this.kind = kind; this.who = who; this.fewer = !!opts.fewer;
    for (const q of this.parts) q.on = false;
    this.receptors.forEach(r => { r.open = 0; r.boundUntil = -1; });
    const inh = kind === 'I';
    this.preMat.uniforms.uBase.value.set(inh ? 0x222c45 : 0x3e2f12); this.preMat.uniforms.uRim.value.set(inh ? 0x6f86b8 : 0x9c7a34);
    this.preMat.uniforms.uGlow.value.set(inh ? 0xBFD2FF : 0xFFD27A);
    const nt = inh ? COL.gaba : COL.glu;
    this.vesicles.forEach((v, i) => { v.dots.material.color.copy(nt); v.active = i < (this.fewer ? 2 : 3); v.fused = false; v.g.visible = true;
      v.g.position.copy(v.home); v.g.scale.setScalar(1); v.shell.material.opacity = 0.5; });
    this.receptors.forEach(r => r.subs.forEach(s => s.m.material.color.set(inh ? 0x6a6aa8 : 0x7d8a60)));
    this.labels[8][0] = inh ? 'inhibitory terminal' : (who === 'out' ? 'our neuron\'s terminal' : 'axon terminal of a neighbour');
    this.labels[7][0] = who === 'out' ? 'the next neuron' : 'our neuron (dendritic spine)';
    if (inh) this.labels[7][0] = 'our neuron (cell body)';
  }

  step(dt) {
    this.drift += dt;
    const t = (this.t += dt), inh = this.kind === 'I', rnd = Math.random;
    const nt = inh ? 'gaba' : 'glu', ion = inh ? 'cl' : 'na';
    // terminal flash as the spike arrives
    this.preMat.uniforms.uAct.value = t < 1.2 ? Math.exp(-t * 3) * 0.7 : 0;
    // calcium channels open and calcium streams in
    const caOpen = t > 0.15 && t < 1.3;
    this.caCh.forEach(ch => ch.material.emissive.setRGB(caOpen ? 0.6 : 0, caOpen ? 0.5 : 0, caOpen ? 0.1 : 0));
    if (caOpen && rnd() < dt * 40) {
      const ch = this.caCh[(rnd() * 4) | 0];
      this.spawn('ca', ch.position.clone().add(new THREE.Vector3((rnd() - 0.5) * 0.3, -0.45, (rnd() - 0.5) * 0.3)), new THREE.Vector3((rnd() - 0.5) * 0.3, 1.6, (rnd() - 0.5) * 0.3), 1.1);
    }
    // docked vesicles move in, fuse, and empty their transmitter into the cleft
    this.vesicles.forEach((v, i) => {
      if (!v.active) { if (t > 0) { v.g.position.y = v.home.y + Math.sin(this.drift * 0.7 + i) * 0.03; } return; }
      const d0 = 0.7 + i * 0.12, k = ease((t - d0) / 0.45), f = ease((t - d0 - 0.45) / 0.35);
      v.g.position.set(v.home.x, v.home.y + (0.42 - v.home.y) * k, v.home.z);
      if (f > 0) { v.g.scale.set(1 + f * 0.8, Math.max(0.05, 1 - f), 1 + f * 0.8); v.shell.material.opacity = 0.55 * (1 - f); }
      if (f > 0.35 && !v.fused) {
        v.fused = true;
        const n = this.fewer ? 18 : 28;
        for (let j = 0; j < n; j++) this.spawn(nt, new THREE.Vector3(v.home.x + (rnd() - 0.5) * 0.25, 0.28, v.home.z + (rnd() - 0.5) * 0.25),
          new THREE.Vector3((rnd() - 0.5) * 1.6, -0.8 - rnd() * 1.4, (rnd() - 0.5) * 1.6), 3.6);
      }
      if (f >= 1) v.dots.visible = false; else v.dots.visible = true;
      // recycling: a fresh vesicle refills at home
      const back = ease((t - 4.3) / 0.8);
      if (back > 0) { v.g.position.copy(v.home); v.g.scale.setScalar(back); v.shell.material.opacity = 0.55 * back; v.dots.visible = true; }
    });
    // receptors: open while transmitter is bound; ions flow through open ones
    this.receptors.forEach(r => {
      const target = t < r.boundUntil ? 1 : 0; r.open += (target - r.open) * Math.min(dt * 8, 1);
      r.subs.forEach(s => { const rr = 0.12 + 0.06 * r.open; s.m.position.set(Math.cos(s.a) * rr, 0, Math.sin(s.a) * rr);
        s.m.material.emissive.setRGB(r.open * (inh ? 0.35 : 0.3), r.open * (inh ? 0.25 : 0.55), r.open * (inh ? 0.75 : 0.2)); });
      if (r.open > 0.5 && rnd() < dt * 9)
        this.spawn(ion, new THREE.Vector3(r.x + (rnd() - 0.5) * 0.08, -0.05, r.z + (rnd() - 0.5) * 0.08), new THREE.Vector3(0, -1.5, 0), 1.1);
    });
    const anyOpen = this.receptors.reduce((a, r) => a + r.open, 0) / this.receptors.length;
    this.postMat.uniforms.uAct.value = anyOpen * 0.45;
    this.postMat.uniforms.uGlow.value.set(inh ? 0x7EE29A : 0xFFB24D);
    this.ionLabelA += ((anyOpen > 0.15 ? 1 : 0) - this.ionLabelA) * Math.min(dt * 4, 1);
    this.labels[5][0] = inh ? 'Cl⁻ flows in → voltage drops' : 'Na⁺ flows in → voltage rises';
    const ntOn = this.parts.some(q => q.on && (q.type === 'glu' || q.type === 'gaba'));
    this.ntLabelA += ((ntOn ? 1 : 0) - this.ntLabelA) * Math.min(dt * 4, 1);
    this.labels[6][0] = inh ? 'GABA' : 'glutamate';

    // particle motion
    const m = new THREE.Matrix4(), sc = new THREE.Vector3(), q4 = new THREE.Quaternion();
    for (let i = 0; i < this.N; i++) {
      const q = this.parts[i];
      if (!q.on) { m.makeScale(0, 0, 0); this.pm.setMatrixAt(i, m); continue; }
      q.age += dt;
      if (q.type === 'glu' || q.type === 'gaba') {
        if (q.state === 'bound') {
          if (t > q.bound.boundUntil) { q.state = 'free'; q.v.set((rnd() - 0.5), 0.8, (rnd() - 0.5)); }
          else q.p.set(q.bound.x, -0.12, q.bound.z);
        } else {
          q.v.x += (rnd() - 0.5) * 9 * dt; q.v.y += (rnd() - 0.5) * 9 * dt; q.v.z += (rnd() - 0.5) * 9 * dt;
          q.v.multiplyScalar(Math.exp(-dt * 1.5));
          if (t > 3.0) { const out = new THREE.Vector3(q.p.x, 0, q.p.z).normalize(); q.v.addScaledVector(out, dt * 3); }  // cleared away
          q.p.addScaledVector(q.v, dt);
          if (q.p.y > 0.25) { q.p.y = 0.25; q.v.y = -Math.abs(q.v.y); }
          if (q.p.y < -0.22) {
            const r = this.receptors.find(r => Math.hypot(r.x - q.p.x, r.z - q.p.z) < 0.24 && t > r.boundUntil);
            if (r && t < 3.0) { q.state = 'bound'; q.bound = r; r.boundUntil = t + 0.9 + rnd() * 0.8; }
            q.p.y = -0.22; q.v.y = Math.abs(q.v.y);
          }
        }
        if (q.age > q.life) q.on = false;
      } else {                                   // ions: drift along their path
        q.v.x += (rnd() - 0.5) * 2 * dt; q.v.z += (rnd() - 0.5) * 2 * dt;
        q.p.addScaledVector(q.v, dt); if (q.age > q.life) q.on = false;
      }
      const fade = Math.min(1, q.age * 6) * Math.min(1, (q.life - q.age) * 3);
      sc.setScalar(q.type === 'ca' || q.type === 'na' || q.type === 'cl' ? 1.15 * fade : 0.85 * fade);
      m.compose(q.p, q4, sc); this.pm.setMatrixAt(i, m); this.pm.setColorAt(i, COL[q.type]);
    }
    this.pm.instanceMatrix.needsUpdate = true; this.pm.instanceColor.needsUpdate = true;

    // the step being shown
    const who = this.who === 'out' ? 'Our neuron → next neuron' : this.who || '';
    const s = t < 0.25 ? 'a spike arrives at the terminal' : t < 0.75 ? 'calcium channels open, Ca²⁺ rushes in'
      : t < 1.4 ? 'vesicles fuse with the membrane' : t < 2.0 ? (inh ? 'GABA spreads across the gap' : 'glutamate spreads across the gap')
      : t < 3.1 ? (inh ? 'receptors open, chloride flows in' : 'receptors open, sodium flows in')
      : t < 4.6 ? 'transmitter is cleared, vesicles refill' : 'ready again';
    this.title = t > 50 ? 'Waiting for a signal…' : `${who}: ${s}`;
  }

  render() {
    const a = this.drift * 0.07;
    this.camera.position.set(Math.sin(a) * 2.2 + 1.2, 1.4 + Math.sin(a * 1.3) * 0.3, 9.6);
    this.camera.lookAt(0, 0.3, -0.8);
    if (this.fx) this.fx.comp.render(); else this.renderer.render(this.scene, this.camera);
    const r = this.canvas.getBoundingClientRect();
    this.labels.forEach(([txt, at, alpha], i) => {
      const el = this.labelEls[i]; const op = txt ? alpha() : 0;
      if (el.textContent !== txt) el.textContent = txt;
      el.style.opacity = op.toFixed(2);
      const p = at().project(this.camera);
      el.style.left = ((p.x + 1) / 2 * r.width) + 'px'; el.style.top = ((1 - p.y) / 2 * r.height) + 'px';
    });
  }

  resize() {
    const r = this.canvas.getBoundingClientRect(); if (!r.width) return;
    const d = Math.min(devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(d); this.renderer.setSize(r.width, r.height, false);
    this.camera.aspect = r.width / r.height; this.camera.updateProjectionMatrix();
    if (this.fx) { this.fx.comp.setPixelRatio(d); this.fx.comp.setSize(r.width, r.height); }
  }
}
