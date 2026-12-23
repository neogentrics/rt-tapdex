// The floating card: a thin card in dark space with one warm light, flipped by dragging or clicking. Falls back to a flat flip (no
// graphics acceleration needed, no WebGL) when the machine can't do 3D or the person asks for simple motion.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { drawFace } from '../shared/draw.js';
import { FACE_W, FACE_H } from '../shared/card.js';

const CW = 3.5, CH = 2.0, R = 0.14, D = 0.045;

function faceCanvas() { const c = document.createElement('canvas'); c.width = FACE_W; c.height = FACE_H; return c; }

function roundedShape() {
  const s = new THREE.Shape(); const x = -CW / 2, y = -CH / 2;
  s.moveTo(x + R, y); s.lineTo(x + CW - R, y); s.quadraticCurveTo(x + CW, y, x + CW, y + R); s.lineTo(x + CW, y + CH - R);
  s.quadraticCurveTo(x + CW, y + CH, x + CW - R, y + CH); s.lineTo(x + R, y + CH); s.quadraticCurveTo(x, y + CH, x, y + CH - R);
  s.lineTo(x, y + R); s.quadraticCurveTo(x, y, x + R, y); return s;
}
function uvs(g) { const p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + CW / 2) / CW, (p.getY(i) + CH / 2) / CH); uv.needsUpdate = true; }

function faceMaterial(finish, map) {
  if (finish === 'metallic') return new THREE.MeshPhysicalMaterial({ map, metalness: 0.65, roughness: 0.3, envMapIntensity: 1.1, clearcoat: 0.3 });
  if (finish === 'crystal') return new THREE.MeshPhysicalMaterial({ map, metalness: 0.05, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.04, iridescence: 0.55, iridescenceIOR: 1.35, envMapIntensity: 1.3 });
  if (finish === 'glass') return new THREE.MeshPhysicalMaterial({ map, transparent: true, opacity: 0.86, metalness: 0, roughness: 0.04, clearcoat: 1, clearcoatRoughness: 0.02, ior: 1.5, specularIntensity: 1, envMapIntensity: 1.8 });
  return new THREE.MeshStandardMaterial({ map, metalness: 0, roughness: 0.72 });
}

function tryWebGL(container, opts) {
  const canvas = document.createElement('canvas'); canvas.className = 'stage-canvas';
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'default' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  container.append(canvas);
  const scene = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.28; pm.dispose();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  const group = new THREE.Group(); scene.add(group);
  scene.add(new THREE.HemisphereLight(0xa8a4e0, 0x1d1840, 0.9));
  const light = new THREE.DirectionalLight(0xffe2a8, 2.4); light.position.set(3, 4, 5); scene.add(light);   // the one light

  const shape = roundedShape();
  const frontG = new THREE.ShapeGeometry(shape, 10); uvs(frontG);
  const backG = new THREE.ShapeGeometry(shape, 10); uvs(backG);
  const edge = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: D, bevelEnabled: false, curveSegments: 10 }), new THREE.MeshStandardMaterial({ color: 0xc9a24a, metalness: 0.9, roughness: 0.32 }));
  edge.position.z = -D / 2;
  const canvases = { front: faceCanvas(), back: faceCanvas() };
  const tex = {}; for (const k of ['front', 'back']) { tex[k] = new THREE.CanvasTexture(canvases[k]); tex[k].colorSpace = THREE.SRGBColorSpace; tex[k].anisotropy = renderer.capabilities.getMaxAnisotropy(); }
  let front = new THREE.Mesh(frontG, faceMaterial('matte', tex.front)); front.position.z = D / 2 + 0.001;
  let back = new THREE.Mesh(backG, faceMaterial('matte', tex.back)); back.rotation.y = Math.PI; back.position.z = -D / 2 - 0.001;
  group.add(edge, front, back);

  let finish = 'matte', active = false, raf = 0, last = 0, t = 0;
  let target = 0, cur = 0, dragging = false, moved = 0, lastX = 0, flipped = false;
  const reduced = () => opts.reduceMotion?.() ?? false;

  const size = () => {
    const w = Math.max(200, container.clientWidth), h = Math.max(160, container.clientHeight);
    renderer.setSize(w, h, false); camera.aspect = w / h;
    const fitW = (CW * 1.08) / (2 * Math.tan((camera.fov * Math.PI) / 360) * camera.aspect), fitH = (CH * 1.6) / (2 * Math.tan((camera.fov * Math.PI) / 360));
    camera.position.set(0, 0, Math.max(fitW, fitH)); camera.updateProjectionMatrix();
  };
  const ro = new ResizeObserver(size); ro.observe(container); size();

  const snap = () => { const k = Math.round(cur / Math.PI); target = k * Math.PI; flipped = Math.abs(k) % 2 === 1; };
  const flip = () => { const k = Math.round(target / Math.PI); target = (k + 1) * Math.PI; flipped = !flipped; };

  canvas.addEventListener('pointerdown', (e) => { dragging = true; moved = 0; lastX = e.clientX; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => { if (!dragging) return; const dx = e.clientX - lastX; lastX = e.clientX; moved += Math.abs(dx); cur += dx * 0.012; target = cur; });
  const up = () => { if (!dragging) return; dragging = false; if (moved < 5) { cur = Math.round(cur / Math.PI) * Math.PI; target = cur; flip(); } else snap(); };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);

  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016); last = now; t += dt;
    if (!dragging) cur += (target - cur) * (reduced() ? 1 : 1 - Math.pow(0.0008, dt));
    const sway = !dragging && !reduced();
    group.rotation.y = cur + (sway ? Math.sin(t * 0.8) * 0.07 : 0);
    group.rotation.x = sway ? Math.sin(t * 0.6) * 0.05 : 0;
    group.position.y = sway ? Math.sin(t * 1.1) * 0.03 : 0;
    renderer.render(scene, camera);
  }

  return {
    mode: 'webgl', canvas,
    gpu: (() => { try { const g = renderer.getContext(); const d = g.getExtension('WEBGL_debug_renderer_info'); return d ? g.getParameter(d.UNMASKED_RENDERER_WEBGL) : ''; } catch { return ''; } })(),
    setCard(card, info) {
      for (const k of ['front', 'back']) { drawFace(canvases[k].getContext('2d'), card.design[k], FACE_W, FACE_H, info); tex[k].needsUpdate = true; }
      if (card.design.finish !== finish) {
        finish = card.design.finish; front.material.dispose(); back.material.dispose();
        front.material = faceMaterial(finish, tex.front); back.material = faceMaterial(finish, tex.back);
      }
    },
    flip, get flipped() { return flipped; },
    setActive(on) { if (on === active) return; active = on; cancelAnimationFrame(raf); if (on) { size(); last = performance.now(); raf = requestAnimationFrame(frame); } },
    stats: () => ({ rotation: cur, flipped }),
    dispose() { cancelAnimationFrame(raf); ro.disconnect(); renderer.dispose(); canvas.remove(); },
  };
}

function flatStage(container, opts) {
  const root = document.createElement('div'); root.className = 'flat-stage';
  const card = document.createElement('div'); card.className = 'flat-card';
  const canvases = { front: faceCanvas(), back: faceCanvas() };
  for (const k of ['front', 'back']) { canvases[k].className = `flat-face flat-${k}`; card.append(canvases[k]); }
  root.append(card); container.append(root);
  let flipped = false;
  const flip = () => { flipped = !flipped; card.classList.toggle('flipped', flipped); };
  card.addEventListener('click', flip);
  return {
    mode: 'flat', canvas: null,
    setCard(c, info) { for (const k of ['front', 'back']) drawFace(canvases[k].getContext('2d'), c.design[k], FACE_W, FACE_H, info); card.dataset.finish = c.design.finish; },
    flip, get flipped() { return flipped; }, setActive() {}, stats: () => ({ flipped }), dispose() { root.remove(); },
  };
}

/** Makes a stage in `container`. opts: { reduceMotion: () => boolean, forceFlat: boolean }. */
export function createStage(container, opts = {}) {
  if (!opts.forceFlat) { try { return tryWebGL(container, opts); } catch { /* no 3D here: fall through to the flat flip */ } }
  return flatStage(container, opts);
}
