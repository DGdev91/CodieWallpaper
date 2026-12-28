// Gizmo of the bottom right corner of the view: big arrows or big rings acting on
// the selected bone or target without having to aim at the handle on the character.
// The drawing never rotates, neither with the camera nor with the bone: the three
// axes always stay grabbable, even the one the view hides (depth).
// Drawn in the same canvas as the view (separate rendering window); the mouse is read
// on a transparent <div> placed above.
import * as THREE from 'three';

// ---- Drag computations (pure, tested) --------------------------------------------
// right, up: camera axes; dx, dy: mouse in pixels (dy upwards).
// An axis almost aligned with the view would be very short on screen: its length is
// bounded so that a small mouse movement does not send it to infinity.
const MIN_LEN2 = 0.15;

// Distance along an axis; wpp: metres per pixel at the depth of the object.
export function axisDrag(axis, right, up, dx, dy, wpp) {
  const x = axis.dot(right), y = axis.dot(up);
  return ((dx * x + dy * y) * wpp) / Math.max(MIN_LEN2, x * x + y * y);
}
// Movement in the plane of two axes: the point follows the mouse.
export function planeDrag(a, b, right, up, dx, dy, wpp) {
  const ax = a.dot(right), ay = a.dot(up), bx = b.dot(right), by = b.dot(up);
  let det = ax * by - ay * bx;
  if (Math.abs(det) < MIN_LEN2) det = det < 0 ? -MIN_LEN2 : MIN_LEN2;
  return a.clone().multiplyScalar(((dx * by - dy * bx) / det) * wpp).addScaledVector(b, ((ax * dy - ay * dx) / det) * wpp);
}
// Angle around an axis, by pulling the ring by the grabbed point (unit); radius in pixels.
export function ringDrag(axis, grab, right, up, dx, dy, radius) {
  const tan = new THREE.Vector3().crossVectors(axis, grab);
  const x = tan.dot(right), y = tan.dot(up);
  return (dx * x + dy * y) / (radius * Math.max(MIN_LEN2, x * x + y * y));
}

// ---- Drawing and mouse --------------------------------------------------------------------
const AXES = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) };
const COLOR = { x: 0xe3262b, y: 0x1fc41f, z: 0x2f55ff };
const HOVER = 0xffe14a;
const FOV = 30;
// Point of view of the drawing: three quarters, the three axes well apart.
const VIEW = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(new THREE.Vector3(1, 0.85, 1.35), new THREE.Vector3(), new THREE.Vector3(0, 1, 0)));
const VIEW_RIGHT = new THREE.Vector3(1, 0, 0).applyQuaternion(VIEW), VIEW_UP = new THREE.Vector3(0, 1, 0).applyQuaternion(VIEW);
// Axes the gizmo acts on: those of the bone (local), of the world, or of the view.
export function spaceQuaternion(space, object, camera) {
  return space === 'local' && object ? object.quaternion.clone() : space === 'camera' ? camera.quaternion.clone() : new THREE.Quaternion();
}
const HALF = 1.32; // visible half-height of the small gizmo (the ring has a radius of 1)

export class CornerGizmo {
  // el: mouse area; camera: camera of the view; target() → Object3D or null;
  // onStart / onChange / onEnd: same sequence as the handle of the view.
  // onHover(axis or null): hovered axis, to show on the view handle too.
  constructor({ el, camera, target, viewHeight, onStart, onChange, onEnd, onHover = () => {} }) {
    Object.assign(this, { el, camera, target, viewHeight, onStart, onChange, onEnd, onHover });
    this.scene = new THREE.Scene();
    this.scene.add(new THREE.AmbientLight(0xffffff, 1.6));
    this.light = new THREE.DirectionalLight(0xffffff, 2);
    this.scene.add(this.light);
    this.cam = new THREE.PerspectiveCamera(FOV, 1, 0.1, 50);
    this.root = new THREE.Group();
    this.scene.add(this.root);
    this.groups = { translate: this.#translate(), rotate: this.#rotate() };
    this.root.add(this.groups.translate, this.groups.rotate);
    this.ray = new THREE.Raycaster();
    this.drag = null; this.hot = null;
    this.mode = 'rotate'; this.space = 'local';
    el.addEventListener('pointerdown', e => this.#down(e));
    el.addEventListener('pointermove', e => { if (!this.drag) this.#hover(this.#hit(e)?.object.userData.id ?? null); });
    // The drag continues outside the small area: the mouse is followed over the whole window.
    window.addEventListener('pointermove', e => { if (this.drag) (e.buttons & 1 ? this.#move(e) : this.#up()); });
    window.addEventListener('pointerup', () => this.#up());
    window.addEventListener('pointercancel', () => this.#up());
    window.addEventListener('blur', () => this.#up());
    el.addEventListener('pointerleave', () => { if (!this.drag) this.#hover(null); });
    this.set({ visible: false });
  }

  set({ visible = this.visible, mode = this.mode, space = this.space } = {}) {
    // Selection lost during a drag: it is ended cleanly.
    if (this.drag && (!visible || mode !== this.mode)) this.#up();
    this.visible = visible; this.mode = mode; this.space = space;
    this.el.hidden = !visible;
    for (const [k, g] of Object.entries(this.groups)) g.visible = k === mode;
    this.#hover(null);
  }

  // Visible part (part) and wider, invisible grab area (pick).
  #part(group, id, color, geo, place, { opacity = 1, lit = false, pick = null } = {}) {
    const M = lit ? THREE.MeshLambertMaterial : THREE.MeshBasicMaterial;
    const mesh = new THREE.Mesh(geo, new M({ color, transparent: opacity < 1, opacity, side: THREE.DoubleSide, depthWrite: opacity === 1 }));
    place?.(mesh);
    mesh.userData = { id, color, part: true };
    group.add(mesh);
    const p = new THREE.Mesh(pick ?? geo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    place?.(p);
    p.visible = false; // raycasting ignores this flag
    p.userData = { id };
    group.add(p);
  }

  #translate() {
    const g = new THREE.Group();
    const Y = AXES.y;
    for (const [id, axis] of Object.entries(AXES)) {
      const along = d => m => { m.quaternion.setFromUnitVectors(Y, axis); m.position.copy(axis).multiplyScalar(d); };
      this.#part(g, id, COLOR[id], new THREE.CylinderGeometry(0.03, 0.03, 0.62, 12), along(0.56), { pick: new THREE.CylinderGeometry(0.11, 0.11, 0.62, 8) });
      this.#part(g, id, COLOR[id], new THREE.ConeGeometry(0.11, 0.28, 20), along(1.0), { pick: new THREE.ConeGeometry(0.18, 0.4, 10) });
      // Square: movement in the plane perpendicular to the axis of the same colour.
      this.#part(g, `p${id}`, COLOR[id], new THREE.PlaneGeometry(0.34, 0.34), m => {
        m.quaternion.setFromUnitVectors(AXES.z, axis);
        m.position.set(0.62, 0.62, 0.62).addScaledVector(axis, -0.62);
      }, { opacity: 0.38 });
    }
    this.#part(g, 'free', 0xd5d3da, new THREE.BoxGeometry(0.34, 0.34, 0.34), null, { opacity: 0.6, lit: true });
    return g;
  }

  #rotate() {
    const g = new THREE.Group();
    for (const [id, axis] of Object.entries(AXES)) {
      const place = m => m.quaternion.setFromUnitVectors(AXES.z, axis);
      this.#part(g, id, COLOR[id], new THREE.TorusGeometry(1, 0.045, 10, 72), place, { pick: new THREE.TorusGeometry(1, 0.12, 8, 48) });
    }
    this.#part(g, 'free', 0xb9b5bf, new THREE.SphereGeometry(0.42, 28, 20), null, { lit: true });
    return g;
  }

  #basis() {
    const q = this.camera.quaternion;
    return { right: new THREE.Vector3(1, 0, 0).applyQuaternion(q), up: new THREE.Vector3(0, 1, 0).applyQuaternion(q) };
  }

  sync() {
    this.cam.quaternion.copy(VIEW);
    this.cam.position.set(0, 0, HALF / Math.tan(THREE.MathUtils.degToRad(FOV / 2))).applyQuaternion(this.cam.quaternion);
    this.cam.updateMatrixWorld();
    this.light.position.copy(this.cam.position).add(new THREE.Vector3(0, 3, 0));
    this.root.updateMatrixWorld(true);
  }

  #hit(e) {
    const r = this.el.getBoundingClientRect();
    this.sync();
    this.ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), this.cam);
    const hits = this.ray.intersectObjects(this.groups[this.mode].children.filter(m => !m.userData.part), false);
    // An arrow or a ring takes precedence over the centre and the squares, which are bigger.
    return hits.find(h => AXES[h.object.userData.id]) ?? hits[0] ?? null;
  }

  #hover(id) {
    if (this.hot === id) return;
    this.hot = id;
    for (const g of Object.values(this.groups)) for (const m of g.children) if (m.userData.part) m.material.color.setHex(m.userData.id === id ? HOVER : m.userData.color);
    this.el.style.cursor = id ? 'grab' : '';
    this.onHover(AXES[id] ? id : null);
  }

  #down(e) {
    const o = this.target();
    const h = e.button === 0 && o ? this.#hit(e) : null;
    if (!h) return;
    e.preventDefault();
    this.#hover(h.object.userData.id);
    document.documentElement.style.cursor = 'grabbing';
    this.el.style.cursor = 'grabbing';
    const q = spaceQuaternion(this.space, o, this.camera);
    this.drag = {
      id: h.object.userData.id, x: e.clientX, y: e.clientY, dx: 0, dy: 0, q,
      grab: h.point.clone().normalize(), p0: o.position.clone(), q0: o.quaternion.clone(),
    };
    this.onStart();
  }

  #move(e) {
    const d = this.drag;
    const o = this.target();
    if (!o) return this.#up();
    const k = e.shiftKey ? 0.2 : 1; // Shift: fine adjustment
    d.dx += (e.clientX - d.x) * k; d.dy -= (e.clientY - d.y) * k;
    d.x = e.clientX; d.y = e.clientY;
    const { right, up } = this.#basis(); // view: for the centre, which follows the mouse
    const ax = id => AXES[id].clone().applyQuaternion(d.q);
    if (this.mode === 'translate') {
      const wpp = (2 * this.camera.position.distanceTo(d.p0) * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2))) / this.viewHeight();
      let v;
      // Pulling along the drawn arrow moves along the real axis.
      if (AXES[d.id]) v = ax(d.id).multiplyScalar(axisDrag(AXES[d.id], VIEW_RIGHT, VIEW_UP, d.dx, d.dy, wpp));
      else if (d.id === 'free') v = right.multiplyScalar(d.dx * wpp).addScaledVector(up, d.dy * wpp);
      else { const [a, b] = ['x', 'y', 'z'].filter(i => i !== d.id[1]).map(i => AXES[i]); v = planeDrag(a, b, VIEW_RIGHT, VIEW_UP, d.dx, d.dy, wpp).applyQuaternion(d.q); }
      o.position.copy(d.p0).add(v);
    } else {
      const radius = this.el.clientHeight / (2 * HALF);
      const r = new THREE.Quaternion();
      if (d.id === 'free') r.setFromAxisAngle(up, d.dx / radius).multiply(new THREE.Quaternion().setFromAxisAngle(right, -d.dy / radius));
      else r.setFromAxisAngle(ax(d.id), ringDrag(AXES[d.id], d.grab, VIEW_RIGHT, VIEW_UP, d.dx, d.dy, radius));
      o.quaternion.copy(r.multiply(d.q0)).normalize();
    }
    this.onChange();
  }

  #up() {
    if (!this.drag) return;
    this.drag = null;
    document.documentElement.style.cursor = '';
    this.el.style.cursor = this.hot ? 'grab' : '';
    this.onEnd();
  }

  // To be called after rendering the view, in the same canvas.
  render(renderer) {
    if (!this.visible || !this.target()) return;
    this.sync();
    const c = renderer.domElement.getBoundingClientRect(), r = this.el.getBoundingClientRect();
    const box = [r.left - c.left, c.bottom - r.bottom, r.width, r.height];
    const auto = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setViewport(...box); renderer.setScissor(...box); renderer.setScissorTest(true);
    renderer.clearDepth();
    renderer.render(this.scene, this.cam);
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, c.width, c.height);
    renderer.autoClear = auto;
  }
}
