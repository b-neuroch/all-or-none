// Shared pieces for the synapse view: a membrane material (soft wrap lighting, rim light,
// subtle organic texture, and glowing pulses that travel along a branch), and geometry helpers.
import * as THREE from 'three';

const NOISE = `
float h3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float vnoise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z);
}`;

export function membrane({ base = 0x6b5220, rim = 0xE9C46A, glow = 0xFFD27A, opacity = 1, texture = 6.0, side = THREE.FrontSide } = {}) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uBase: { value: new THREE.Color(base) }, uRim: { value: new THREE.Color(rim) }, uGlow: { value: new THREE.Color(glow) },
      uAct: { value: 0 }, uCool: { value: 0 }, uOpacity: { value: opacity }, uTex: { value: texture }, uCut: { value: 9 }, uDim: { value: 1 },
      uPU: { value: [0, 0, 0, 0] }, uPA: { value: [0, 0, 0, 0] }, uPW: { value: 0.06 },
      uLight: { value: new THREE.Vector3(0.45, 0.75, 0.5).normalize() },
    },
    transparent: opacity < 1, depthWrite: opacity >= 1, side,
    vertexShader: `
      attribute float along; varying float vU; varying vec3 vN, vV, vW;
      void main() {
        vec4 p = vec4(position, 1.0); vec3 n = normal;
        #ifdef USE_INSTANCING
          p = instanceMatrix * p; n = mat3(instanceMatrix) * n;
        #endif
        vec4 w = modelMatrix * p; vW = w.xyz; vU = along;
        vec4 mv = viewMatrix * w; vV = -mv.xyz;
        vN = normalize(mat3(viewMatrix) * mat3(modelMatrix) * n);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform vec3 uBase, uRim, uGlow, uLight; uniform float uAct, uCool, uOpacity, uTex, uPW, uCut, uDim;
      uniform float uPU[4], uPA[4];
      varying float vU; varying vec3 vN, vV, vW;
      ${NOISE}
      void main() {
        if (vU > uCut) discard;                                         // a shortened branch
        if (vU > uCut - 0.2 && fract(vU * 34.0) < 0.38) discard;        // broken into fragments near its end
        vec3 N = normalize(vN), V = normalize(vV);
        if (!gl_FrontFacing) N = -N;
        vec3 L = normalize(mat3(viewMatrix) * uLight);
        float wrap = clamp((dot(N, L) + 0.45) / 1.45, 0.0, 1.0);
        float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.4);
        float n = vnoise(vW * uTex) * 0.6 + vnoise(vW * uTex * 2.7) * 0.4;
        float pulse = 0.0;
        for (int i = 0; i < 4; i++) pulse += uPA[i] * exp(-pow((vU - uPU[i]) / uPW, 2.0));
        vec3 col = uBase * (0.18 + 0.82 * wrap) * (0.8 + 0.4 * n);
        col += uRim * fres * (0.45 + 0.35 * n);
        float spec = pow(clamp(dot(reflect(-L, N), V), 0.0, 1.0), 24.0) * 0.25;
        col += vec3(spec);
        col += uGlow * (uAct * (0.35 + 0.9 * fres) + pulse * (0.9 + 0.8 * fres));
        col = mix(col, col * vec3(0.55, 0.7, 1.25) + vec3(0.05, 0.1, 0.3) * fres, uCool);
        col *= uDim;
        gl_FragColor = vec4(col, uOpacity * (0.75 + 0.25 * fres + 0.25 * pulse));
      }`,
  });
}

// Set up to 4 travelling pulses on a membrane material: [[u, amplitude], ...]
export function setPulses(mat, list) {
  for (let i = 0; i < 4; i++) { mat.uniforms.uPU.value[i] = list[i] ? list[i][0] : -9; mat.uniforms.uPA.value[i] = list[i] ? list[i][1] : 0; }
}

// A smooth tube whose radius tapers from r0 to r1, with rounded ends; 'along' runs 0..1.
export function taperTube(curve, r0, r1, mat, { segs = 120, radial = 14, capStart = true, capEnd = true, profile = null } = {}) {
  const g = new THREE.TubeGeometry(curve, segs, 1, radial, false);
  const pos = g.attributes.position, uv = g.attributes.uv, along = new Float32Array(pos.count);
  const c = new THREE.Vector3(), p = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    const u = uv.getX(i); along[i] = u;
    curve.getPointAt(u, c); p.fromBufferAttribute(pos, i).sub(c);
    let r = r0 + (r1 - r0) * Math.pow(u, 0.8);
    if (profile) r *= profile(u);
    p.multiplyScalar(r).add(c); pos.setXYZ(i, p.x, p.y, p.z);
  }
  g.setAttribute('along', new THREE.BufferAttribute(along, 1));
  g.computeVertexNormals();
  const group = new THREE.Group(); const mesh = new THREE.Mesh(g, mat); group.add(mesh);
  const cap = (u, r) => { const s = new THREE.SphereGeometry(r, radial, 10); s.setAttribute('along', new THREE.BufferAttribute(new Float32Array(s.attributes.position.count).fill(u), 1));
    const m = new THREE.Mesh(s, mat); m.position.copy(curve.getPointAt(u)); group.add(m); };
  if (capStart) cap(0, r0 * (profile ? profile(0) : 1)); if (capEnd) cap(1, r1 * (profile ? profile(1) : 1));
  group.userData = { curve, mat, mesh };
  return group;
}

export function withAlong(geo, u = 0) {
  geo.setAttribute('along', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count).fill(u), 1)); return geo;
}

// A wiggly natural branch from a start point in a direction.
export function branch(start, dir, length, rnd, { n = 6, wiggle = 0.25, bend = null } = {}) {
  const pts = [start.clone()]; const d = dir.clone().normalize(); let p = start.clone();
  for (let i = 1; i <= n; i++) {
    if (bend) d.lerp(bend, 0.12).normalize();
    d.add(new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, (rnd() - 0.5) * 0.6).multiplyScalar(wiggle)).normalize();
    p = p.clone().addScaledVector(d, length / n); pts.push(p);
  }
  return new THREE.CatmullRomCurve3(pts, false, 'centripetal');
}

export function seeded(s) { return () => ((s = (s * 16807) % 2147483647) / 2147483647); }

export function glowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.2, 'rgba(255,255,255,.6)');
  gr.addColorStop(0.5, 'rgba(255,255,255,.12)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c);
}

export function bloomComposer(renderer, scene, camera, strength = 0.9, radius = 0.55, threshold = 0.18) {
  return Promise.all([
    import('./vendor/postprocessing/EffectComposer.js'), import('./vendor/postprocessing/RenderPass.js'),
    import('./vendor/postprocessing/UnrealBloomPass.js'), import('./vendor/postprocessing/OutputPass.js'),
  ]).then(([{ EffectComposer }, { RenderPass }, { UnrealBloomPass }, { OutputPass }]) => {
    const comp = new EffectComposer(renderer);
    comp.addPass(new RenderPass(scene, camera));
    const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), strength, radius, threshold);
    comp.addPass(bloom); comp.addPass(new OutputPass());
    return { comp, bloom };
  });
}

// Shared pixel-ratio cap: synapse.js lowers it automatically when the machine can't keep up.
export const PR = { v: Math.min(devicePixelRatio || 1, 2) };
