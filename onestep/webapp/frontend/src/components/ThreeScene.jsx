/* ThreeScene: the 3D PC (ported from OneStep's static/js/scene modules)
 * driven by OUR experiment state.  The scene modules build and light the
 * model; this component is the only place that touches React:
 *
 * - clicks raycast to the nearest component group and call onAction with
 *   the component id and normalized screen coordinates;
 * - the current step's target gets a pulsing, bright, thick highlight
 *   (conditions B and C only, the server decides);
 * - component states (removed / back in / PSU off) are derived from the
 *   session state each frame and animated with short slide tweens, the
 *   fastener cycle's `out` list being authoritative for the panel screws;
 * - the PC can be laid on its back (open side up) from the view controls;
 * - any WebGL failure calls onFallback so App can swap back to the SVG.
  *
 * The 3D view. Renders what the server says, raycasts what you click and
 * sends component ids back. No decisions are made here, on purpose.
*/
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { buildPC } from "../three/pc.js";
import { buildRoom } from "../three/room.js";
import { createPipeline } from "../three/pipeline.js";
import { createHighlight } from "../three/highlight.js";
import { rgbMats } from "../three/materials.js";
import { maxPixelRatio } from "../three/quality.js";
import { labelFor } from "../lib/labels.js";
import { deriveComponentState, seatTargets } from "../lib/pcState.js";

export { deriveComponentState };

/* Parts small enough to be hard to hit with a mouse (Fitts's law): each gets
 * an invisible, generously padded box that picks as the part itself. */
const HITBOX_PARTS = [
  "side_screw_1", "side_screw_2", "side_screw_3", "side_screw_4",
  "fan_screw_1", "fan_screw_2", "fan_screw_3", "fan_screw_4",
  "dimm_clip_top", "dimm_clip_bottom", "dimm_a2", "pcie_latch",
  "cmos_battery", "power_button", "psu_switch", "m2_shield",
  "gpu_bracket_screw",
  // (the cable-like parts - mains lead, GPU power lead, fan lead - are left
  // out on purpose: a padded box around a bent cable is mostly empty space
  // and would steal clicks from the parts behind it; their plugs are big
  // enough to hit as they are.)
];
const HITBOX_PAD = 0.12;     // model units added on every side
const HITBOX_MIN = 0.34;     // never smaller than this on any axis

/* Every part the overlay marks right now (B and C only; A gets none). */
function targetsOf(s) {
  const list = s && Array.isArray(s.target_components) && s.target_components.length
    ? s.target_components
    : (s && s.target_component ? [s.target_component] : []);
  return new Set(list);
}

const _tmpBox = new THREE.Box3();
const _shift = new THREE.Vector3();
/* Bounding box of an object WITHOUT its invisible hitboxes, in world space
 * (Box3.setFromObject would include them and inflate highlights and
 * framing). */
function boxOf(obj, out = new THREE.Box3()) {
  out.makeEmpty();
  obj.updateWorldMatrix(true, true);
  obj.traverse((n) => {
    if (n.userData.hitbox || !n.geometry) return;
    if (!n.geometry.boundingBox) n.geometry.computeBoundingBox();
    _tmpBox.copy(n.geometry.boundingBox).applyMatrix4(n.matrixWorld);
    out.union(_tmpBox);
  });
  return out;
}

/* How each component leaves the case: slide direction and distance, in
 * model units.  Small fasteners just fade out of the pickable set.
 *
 * Every procedure takes the glass side panel off first, so the open +z
 * face is the only way out: parts are pulled straight out of the board
 * toward the viewer instead of through the roof, front or back panel.
 * A part is hidden the moment it has cleared the opening completely
 * (hideOutside), so nothing is left hanging in the air outside the PC. */
const REMOVAL_MOVES = {
  // the panel itself is what opens the case, so it is allowed to leave it
  side_panel: { dir: [0, 0, 1], dist: 2.2, hideOutside: false },
  gpu_card: { dir: [0, 0.1, 1], dist: 2.5, hideOutside: true },
  gpu_power: { dir: [0.35, 0.75, 1.0], dist: 0.9, hideOutside: true },
  dimm_a2: { dir: [0, 0, 1], dist: 2.0, hideOutside: true },
  m2_shield: { dir: [0, 0, 1], dist: 2.0, hideOutside: true },
  case_fan: { dir: [0.25, 0, 1], dist: 1.8, hideOutside: true },
  // The fan lead comes out through the OPEN side like every other part: it
  // used to slide toward -x, straight through the rear wall of the case.
  fan_header: { dir: [0.1, 0.15, 1.0], dist: 2.3, hideOutside: true },
  // The mains plug leaves through the rear panel, so it slides out along -x
  // and stays visible: an unplugged lead is supposed to hang outside the case,
  // and it is what the "plug it back in" step asks the participant to grab.
  // Slides back along its own lead (the lead leaves the socket heading
  // -x and slightly down), and far enough to clear the lead's first bend:
  // at the old 0.62 the cable tube passed straight through the plug body.
  mains_cable: { dir: [-1, -0.15, 0], dist: 1.0, hideOutside: false, keepVisible: true },
};

/* The open side of the case: the plane z = 1.15 (outer face of the frame). */
const CASE_OPENING_Z = 1.15;
/* The inside face of the rear wall.  The wall is solid: no part that is being
 * pulled out may ever travel behind this plane (the mains lead is the one
 * exception, it leaves through its own socket and is marked keepVisible). */
const BACK_WALL_X = -2.24;

export default function ThreeScene({
  s, onAction, onFallback, apiRef, paused = false, reducedMotion = false, tool = "hands", lying = false,
}) {
  const hostRef = useRef(null);
  const stateRef = useRef(s);
  stateRef.current = s;
  // read every frame by the render loop, never a reason to rebuild the scene
  const flags = useRef({});
  flags.current = { paused, reducedMotion, tool, lying };
  // handle to the scene's imperative bits (the scene itself is built once)
  const sceneApi = useRef(null);
  // The scene is built ONCE (effect below has no deps), so its handlers must
  // never close over props: a captured onAction kept the first render's
  // `tool` ("hands") forever and every screw click in 3D was refused as
  // "select the screwdriver first".  Always call through the ref.
  const actionRef = useRef(onAction);
  actionRef.current = onAction;
  const fallbackRef = useRef(onFallback);
  fallbackRef.current = onFallback;

  useEffect(() => {
    const host = hostRef.current;
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true });
    } catch (e) {
      fallbackRef.current();
      return undefined;
    }
    host.appendChild(renderer.domElement);
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.display = "block";
    renderer.domElement.style.touchAction = "none";

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
    // Keep a stable viewing direction, then fit the actual PC model to the
    // available viewport once its geometry has been created below.
    camera.position.set(6.8, 2.2, 9.2);
    camera.lookAt(0, 0, 0);

    renderer.setPixelRatio(Math.min(window.devicePixelRatio, maxPixelRatio));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.86;

    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.3;

    const room = buildRoom(scene);
    const pcApi = buildPC(scene);
    const { modelRoot, components, movingParts } = pcApi;

    // Fitts's law: padded invisible hitboxes (children of the part, so they
    // follow it when it slides out).  Added to the part's own coordinate
    // space, sized from its real geometry.
    const worldBox = new THREE.Box3();
    for (const id of HITBOX_PARTS) {
      const g = components[id];
      if (!g) continue;
      boxOf(g, worldBox);
      if (worldBox.isEmpty()) continue;
      const inv = g.matrixWorld.clone().invert();
      const local = worldBox.clone().applyMatrix4(inv);
      const size = local.getSize(new THREE.Vector3());
      const centre = local.getCenter(new THREE.Vector3());
      const sc = new THREE.Vector3().setFromMatrixScale(g.matrixWorld);
      // a part that spans the scene (the mains lead runs to the wall) would
      // get a hitbox that swallows everything: skip anything that large
      if (Math.max(size.x * sc.x, size.y * sc.y, size.z * sc.z) > 2.0) continue;
      // pad only the THIN axes: a long, thin part (RAM stick, retention clip)
      // gets wider and deeper, but is not made longer than it is
      const dims = [size.x * sc.x, size.y * sc.y, size.z * sc.z].map(
        (d) => (d < 0.5 ? Math.max(d + HITBOX_PAD * 2, HITBOX_MIN) : d));
      const hit = new THREE.Mesh(
        new THREE.BoxGeometry(dims[0] / sc.x, dims[1] / sc.y, dims[2] / sc.z),
        new THREE.MeshBasicMaterial({ visible: false }),
      );
      hit.position.copy(centre);
      hit.userData.hitbox = true;
      hit.name = `hitbox_${id}`;
      g.add(hit);
    }

    /* Fit the camera to the TOWER, not to everything in the model root.
     * The mains lead runs from the case to a wall socket several metres
     * away, so a bounding box over the whole root inflated the framing
     * sphere enormously: the tower ended up a speck and the zoom limits
     * were derived from the cable, which is why zooming in did nothing
     * (minDistance sat outside the case).  Only the component groups and
     * the case body define the framing now. */
    const pcBounds = new THREE.Box3();
    let hasBounds = false;
    const partBounds = new THREE.Box3();
    for (const g of Object.values(components)) {
      pcBounds.union(boxOf(g, partBounds));
      hasBounds = true;
    }
    const caseBody = modelRoot.children.find((c) => c.name === "case");
    if (caseBody) {
      pcBounds.expandByObject(caseBody);
      hasBounds = true;
    }
    if (!hasBounds) pcBounds.setFromObject(modelRoot);
    const pcSphere = pcBounds.getBoundingSphere(new THREE.Sphere());
    const UPRIGHT_VIEW = new THREE.Vector3(6.8, 2.2, 9.2).normalize();
    // Laid on its back the open side faces up: look down into it, from the front.
    const LYING_VIEW = new THREE.Vector3(2.2, 8.2, 5.8).normalize();
    const viewDirection = UPRIGHT_VIEW.clone();

    // Distance that makes the whole tower fill the viewport, with a small
    // margin, for the current aspect ratio.
    const fitDistanceForAspect = () => {
      const verticalFov = THREE.MathUtils.degToRad(camera.fov);
      const horizontalFov = 2 * Math.atan(Math.tan(verticalFov / 2) * camera.aspect);
      const limitingFov = Math.min(verticalFov, horizontalFov);
      return (pcSphere.radius / Math.sin(limitingFov / 2)) * 1.05;
    };
    const fitCenter = pcSphere.center.clone();
    const fitDistance = fitDistanceForAspect();
    camera.position.copy(fitCenter).addScaledVector(viewDirection, fitDistance);
    camera.lookAt(fitCenter);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(fitCenter);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.enablePan = false;
    controls.minPolarAngle = 0.25;
    controls.maxPolarAngle = 1.45;
    controls.rotateSpeed = 0.55;
    controls.zoomSpeed = 1.1;
    controls.enableZoom = true;
    controls.zoomToCursor = false;
    controls.minDistance = 0.55;   // close enough to inspect a latch or a screw
    controls.maxDistance = fitDistance * 2.4;
    // Left-click belongs to the parts (picking); the camera orbits with
    // the right or middle button, or a one-finger drag on touch screens.
    // No auto-orbit exists in this scene (the camera only moves when the
    // participant drags it), so there is nothing to disable for reduced motion
    // beyond damping, which the frame loop switches off.
    controls.autoRotate = false;
    controls.mouseButtons = {
      LEFT: null,
      MIDDLE: THREE.MOUSE.ROTATE,
      RIGHT: THREE.MOUSE.ROTATE,
    };

    const pipeline = createPipeline(renderer, scene, camera);

    // Removal tweens: one registry entry per tracked group.
    const tweens = new Map(); // id -> {group, base, dir, dist, t, target}
    for (const [id, move] of Object.entries(REMOVAL_MOVES)) {
      const g = components[id];
      if (!g) continue;
      tweens.set(id, {
        group: g, base: g.position.clone(),
        dir: new THREE.Vector3(...move.dir), dist: move.dist,
        hideOutside: move.hideOutside,
        keepVisible: !!move.keepVisible,
        t: 0, target: 0,
      });
    }
    // Small fasteners and the panel simply hide when out.
    const hideWhenOut = ["side_panel", "gpu_bracket_screw"];
    for (let k = 1; k <= 4; k++) {
      hideWhenOut.push(`side_screw_${k}`, `fan_screw_${k}`);
    }

    /* Seated-ghost proxies.  A part that has been pulled out is hidden, so
     * its re-seat step would have nothing to click and the highlight would
     * have nothing to point at.  Every installable part therefore gets a
     * transparent proxy sitting in its home position; it appears only while
     * that part is the current install/connect target. */
    const GHOSTABLE = [
      "dimm_a2", "gpu_card", "case_fan", "gpu_power", "fan_header", "m2_shield",
      // The panel is hidden once it is off, so its re-fit step needs a ghost
      // too, otherwise the last step of the closing sequence has no hitbox.
      "side_panel",
      // the PCIe bracket bolt is refitted as its own step after the card
      "gpu_bracket_screw",
    ];
    for (let k = 1; k <= 4; k++) {
      GHOSTABLE.push(`side_screw_${k}`, `fan_screw_${k}`);
    }
    const ghostFill = new THREE.MeshBasicMaterial({
      color: 0x38bdf8, transparent: true, opacity: 0.17,
      depthWrite: false, side: THREE.DoubleSide,
    });
    const ghostEdge = new THREE.LineBasicMaterial({
      color: 0x7dd3fc, transparent: true, opacity: 0.65,
    });
    const ghosts = new Map();
    for (const id of GHOSTABLE) {
      const part = components[id];
      if (!part) continue;
      const homeBox = boxOf(part);
      if (homeBox.isEmpty()) continue;
      const size = homeBox.getSize(new THREE.Vector3());
      const centre = homeBox.getCenter(new THREE.Vector3());
      const geo = new THREE.BoxGeometry(
        Math.max(size.x, 0.2) * 1.1,
        Math.max(size.y, 0.2) * 1.1,
        Math.max(size.z, 0.2) * 1.1);
      const ghost = new THREE.Group();
      ghost.userData.componentId = id;
      ghost.userData.seatGhost = true;
      ghost.position.copy(centre);
      ghost.renderOrder = 3;
      ghost.add(new THREE.Mesh(geo, ghostFill));
      // Outline only for show.  Raycaster treats line objects as hit within
      // `params.Line.threshold` (default 1 WORLD UNIT), so a pickable outline
      // swallowed every click within ~1 unit of a ghost and a click on a
      // neighbouring part could resolve as the ghost (a false "correct").
      const outline = new THREE.LineSegments(new THREE.EdgesGeometry(geo), ghostEdge);
      outline.raycast = () => {};
      ghost.add(outline);
      ghost.visible = false;
      // child of the model root (positions above are its own frame while it
      // stands upright), so a ghost follows the PC when it is laid down
      modelRoot.add(ghost);
      ghosts.set(id, ghost);
    }

    // Highlight for the current step's target (B/C only): a thick, bright,
    // always-visible outline with a glowing fill (see three/highlight.js).
    // One highlight per part that may be done right now (four is the most any
    // procedure ever has open at once: a set of case or fan screws).
    const hls = Array.from({ length: 4 }, () => createHighlight(scene));
    const hl = {
      setResolution: (...a) => hls.forEach((h) => h.setResolution(...a)),
      dispose: () => hls.forEach((h) => h.dispose()),
    };
    const highlight = hls[0].object;      // e2e hooks read highlight.visible
    const targetBox = new THREE.Box3();
    const partBox = new THREE.Box3();
    const rootInv = new THREE.Matrix4();

    // ---- picking -------------------------------------------------------
    const raycaster = new THREE.Raycaster();
    raycaster.params.Line.threshold = 0.01;   // lines are never a click target
    let downAt = null;
    const dom = renderer.domElement;

    /* Raycast to a component id at normalized canvas coords.  The nearest
     * component hit wins, EXCEPT when the current step's target is anywhere
     * under the cursor: the panel is transparent glass and the case body
     * occludes the rear switch, so a click aimed at the highlighted part
     * (the highlight box is showing it) must reach it through what is in
     * front.  Without a shown target (condition A) it is pure nearest-hit. */
    /* A hit on an object hidden this frame (the room's per-frame culling
     * stows the monitor, lamp and plant) must not swallow the click: skip
     * any hit whose own chain up to the scene root carries an invisible
     * ancestor, so a click aimed through the hidden monitor reaches the
     * component behind it. */
    const pickable = (h) => {
      for (let o = h.object; o; o = o.parent) {
        if (o.visible === false) return false;
      }
      return true;
    };
    const raycastPick = (x, y) => {
      raycaster.setFromCamera(new THREE.Vector2(x * 2 - 1, -(y * 2 - 1)), camera);
      const targetIds = targetsOf(stateRef.current);
      let nearest = null;
      for (const h of raycaster.intersectObjects(scene.children, true)) {
        if (!pickable(h)) continue;
        let o = h.object;
        while (o && !o.userData.componentId) o = o.parent;
        if (!o || !o.userData.componentId) continue;
        const id = o.userData.componentId;
        if (!nearest) nearest = id;
        if (targetIds.has(id)) return id;
      }
      return nearest;
    };

    const pick = (ev) => {
      const rect = dom.getBoundingClientRect();
      const x = (ev.clientX - rect.left) / rect.width;
      const y = (ev.clientY - rect.top) / rect.height;
      const id = raycastPick(x, y);
      return id ? { id, x, y } : null;
    };
    const onDown = (ev) => { downAt = [ev.clientX, ev.clientY]; };
    const onUp = (ev) => {
      if (!downAt) return;
      const moved = Math.hypot(ev.clientX - downAt[0], ev.clientY - downAt[1]);
      downAt = null;
      if (moved > 5) return;              // that was an orbit drag, not a click
      const hit = pick(ev);
      if (hit) actionRef.current(hit.id, null, { x: hit.x, y: hit.y });
    };
    dom.addEventListener("pointerdown", onDown);
    dom.addEventListener("pointerup", onUp);

    /* Hover: plain-English label next to the pointer, and a pointer cursor
     * over anything that can be clicked.  Throttled; skipped while paused,
     * dragging the camera, or when a tool cursor is active (CSS draws it). */
    const tip = document.createElement("div");
    tip.className = "part-tip";
    tip.setAttribute("role", "tooltip");
    tip.hidden = true;
    host.appendChild(tip);
    let lastHover = 0;
    const onMove = (ev) => {
      const f = flags.current;
      if (f.paused || ev.buttons) { tip.hidden = true; dom.style.cursor = ""; return; }
      const now = performance.now();
      if (now - lastHover < 40) return;
      lastHover = now;
      const hit = pick(ev);
      if (!hit) { tip.hidden = true; dom.style.cursor = ""; return; }
      const rect = host.getBoundingClientRect();
      tip.textContent = labelFor(hit.id, (stateRef.current || {}).component_labels);
      tip.style.left = `${Math.min(ev.clientX - rect.left + 16, rect.width - 8)}px`;
      tip.style.top = `${ev.clientY - rect.top + 18}px`;
      tip.hidden = false;
      dom.style.cursor = f.tool === "hands" ? "pointer" : "";
    };
    const onLeave = () => { tip.hidden = true; dom.style.cursor = ""; };
    dom.addEventListener("pointermove", onMove);
    dom.addEventListener("pointerleave", onLeave);

    /* ---- zoom controls -------------------------------------------------
     * Wheel/pinch still work, and the panel's +/−/reset buttons drive the
     * same camera so a participant with a trackpad can still zoom.  Zoom
     * and reset move along the camera's CURRENT view direction, so pressing
     * them never snaps the orbit back to the opening shot. */
    const zoomBy = (factor) => {
      const offset = camera.position.clone().sub(controls.target);
      const dist = THREE.MathUtils.clamp(
        offset.length() * factor, controls.minDistance, controls.maxDistance
      );
      camera.position.copy(controls.target).add(offset.setLength(dist));
      controls.update();
    };
    const resetView = () => {
      controls.target.copy(fitCenter);
      camera.position.copy(fitCenter).addScaledVector(viewDirection, fitDistanceForAspect());
      camera.lookAt(fitCenter);
      controls.update();
    };
    if (apiRef) {
      apiRef.current = {
        zoomIn: () => zoomBy(0.8),
        zoomOut: () => zoomBy(1.25),
        resetView,
      };
    }

    // ---- resize --------------------------------------------------------
    // A resize only re-fits when the participant has not zoomed by hand;
    // their chosen distance is kept, and the orbit direction is never
    // overwritten (the old code rebuilt the position from the opening
    // direction, which threw the view back on every layout change).
    let previousFitDistance = fitDistance;
    let hasUserZoomed = false;
    controls.addEventListener("start", () => { hasUserZoomed = true; });
    const resize = () => {
      const w = host.clientWidth || 1;
      const h = host.clientHeight || 1;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      const nextFitDistance = fitDistanceForAspect();
      const offset = camera.position.clone().sub(controls.target);
      const dist = hasUserZoomed
        ? offset.length()
        : offset.length() * (nextFitDistance / previousFitDistance);
      controls.maxDistance = nextFitDistance * 2.4;
      camera.position.copy(controls.target)
        .add(offset.setLength(THREE.MathUtils.clamp(dist, controls.minDistance, controls.maxDistance)));
      previousFitDistance = nextFitDistance;
      controls.update();
      pipeline.setSize(w, h);
      hl.setResolution(w, h, renderer.getPixelRatio());
      renderer.shadowMap.needsUpdate = true;
    };
    const ro = new ResizeObserver(resize);
    ro.observe(host);
    resize();

    // ---- frame loop ----------------------------------------------------
    const clock = new THREE.Clock();
    let swAnim = 0;
    const clipAnim = {};
    // Power state: the fans and the RGB lighting follow it, so switching the
    // PC off visibly stops the machine instead of leaving it spinning.
    const rgbBase = rgbMats.map((m) => m.emissiveIntensity);
    let powerLevel = 1;
    let pressAnim = 0;
    let prevButtonOff = null;
    let raf;
    let drawn = false;
    // The very first frame jumps every animation straight to the session's
    // current state.  Switching 2D -> 3D rebuilds this scene mid-task, and
    // without this every removed part slid out again as if the steps had
    // just been done.
    let settled = false;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(clock.getDelta(), 0.1);
      const { paused: isPaused, reducedMotion } = flags.current;
      const calm = reducedMotion || !settled;

      // Paused: the whole 3D world holds still (no animation, no camera
      // orbit) and nothing is re-rendered.  getDelta() above still ran, so
      // resuming never produces one huge time step.
      controls.enabled = !isPaused;
      if (isPaused && drawn) return;
      controls.enableDamping = !calm;

      const cur = stateRef.current || {};
      const { removed, psuOff, released, powered, buttonOff } = deriveComponentState(cur);

      const powerWant = powered ? 1 : 0;
      powerLevel += (powerWant - powerLevel) * (calm ? 1 : Math.min(1, dt * 3.6));
      if (Math.abs(powerLevel - powerWant) < 0.004) powerLevel = powerWant;

      // fan rotors spin while the PC runs and coast down when it powers off
      if (!calm) {
        for (const [rotor, speed] of movingParts) {
          rotor.rotation.z += speed * dt * powerLevel;
        }
      }
      for (let i = 0; i < rgbMats.length; i++) {
        rgbMats[i].emissiveIntensity = rgbBase[i] * powerLevel;
      }

      // the button itself travels in when pressed and springs back
      const pb = components.power_button;
      if (pb) {
        if (prevButtonOff === null) prevButtonOff = buttonOff;
        if (buttonOff !== prevButtonOff) {
          prevButtonOff = buttonOff;
          pressAnim = 1;
        }
        pressAnim = calm ? 0 : pressAnim * Math.exp(-dt * 7);
        if (pressAnim < 0.01) pressAnim = 0;
        pb.position.y = -0.05 * pressAnim;
      }

      // the opening of the case is the model's own +z face, which is "up"
      // while the PC lies on its back: test parts in the model's frame
      modelRoot.updateWorldMatrix(true, false);
      rootInv.copy(modelRoot.matrixWorld).invert();
      for (const tw of tweens.values()) {
        tw.target = removed.has(tw.group.userData.componentId) ? 1 : 0;
        tw.t = calm ? tw.target : tw.t + (tw.target - tw.t) * Math.min(1, dt * 6);
        if (Math.abs(tw.t - tw.target) < 0.005) tw.t = tw.target;
        tw.group.position.copy(tw.base).addScaledVector(tw.dir, tw.t * tw.dist);
        // keepVisible parts stay on screen when out (the unplugged mains lead)
        let shown = tw.keepVisible || tw.t < 0.98;
        if (tw.t > 0.02 && !tw.keepVisible) {
          boxOf(tw.group, partBox).applyMatrix4(rootInv);
          // The rear wall is solid: whatever is in motion is held back at its
          // inner face, so nothing is ever drawn passing through the case.
          if (partBox.min.x < BACK_WALL_X) {
            const push = BACK_WALL_X - partBox.min.x;
            tw.group.position.x += push;
            partBox.translate(_shift.set(push, 0, 0));
          }
          // Once a part has slid completely out through the open side it is
          // gone: never show a PC part floating outside the PC.
          if (shown && tw.hideOutside && partBox.min.z > CASE_OPENING_Z) shown = false;
        }
        tw.group.visible = shown;
      }
      for (const id of hideWhenOut) {
        const g = components[id];
        if (g) g.visible = !removed.has(id);
      }

      // A ghost appears only while its part is out AND its install/connect
      // step can be done right now (with free-order screws that is several
      // screws at once, not just the pointer's), so re-seating a removed part
      // has a hitbox exactly where the part belongs.
      const seatNow = seatTargets(cur);
      // Condition A gets no target marking at all: the seat ghost keeps its
      // hitbox (so a removed part can still be put back) but is not drawn.
      const markTarget = cur.condition !== "A";
      ghostFill.visible = markTarget;
      ghostEdge.visible = markTarget;
      for (const [id, ghost] of ghosts) {
        const real = components[id];
        ghost.visible = seatNow.has(id)
          && removed.has(id)
          && !(real && real.visible);
      }
      // The PSU rocker flips with the switch state. Only the lever turns: the
      // lever's own pivot sits inside the switch body, so it rocks in place
      // instead of swinging around the case origin.
      const sw = components.psu_switch;
      const lever = sw && sw.userData.toggleLever;
      if (lever) {
        swAnim += ((psuOff ? 1 : 0) - swAnim) * (calm ? 1 : Math.min(1, dt * 9));
        if (Math.abs(swAnim - (psuOff ? 1 : 0)) < 0.004) swAnim = psuOff ? 1 : 0;
        lever.rotation.x = 0.25 - swAnim * 0.42;
      }
      if (sw) sw.rotation.x = 0;

      // Retention clips and latches stay open from their release step until
      // the part is seated again. Their group pivot is the hinge, so they
      // open a few centimetres over the slot and never leave the chassis.
      for (const [id, open] of Object.entries({
        dimm_clip_top: 0.85,
        dimm_clip_bottom: -0.85,
        pcie_latch: 0.7,
      })) {
        const g = components[id];
        if (!g) continue;
        const want = released.has(id) ? 1 : 0;
        clipAnim[id] = clipAnim[id] ?? 0;
        clipAnim[id] += (want - clipAnim[id]) * (calm ? 1 : Math.min(1, dt * 9));
        if (Math.abs(clipAnim[id] - want) < 0.004) clipAnim[id] = want;
        // +x rotation tips the arm toward the open side of the case, which is
        // the direction a latch actually pops; the two DIMM clips mirror each
        // other, the PCIe latch leans out over the card's end.
        g.rotation.x = open * clipAnim[id];
      }

      // highlight every part that may be done right now (the server decides:
      // B and C only).  Normally that is the current step's part; with "any
      // order" screws it is all the screws still to do.
      const targetList = markTarget ? [...targetsOf(cur)] : [];
      let used = 0;
      for (const id of targetList) {
        if (used >= hls.length) break;
        const tg = components[id];
        const seat = ghosts.get(id);
        const marked = (seat && seat.visible) ? seat : (tg && tg.visible ? tg : null);
        if (!marked) continue;
        boxOf(marked, targetBox);
        // reduced motion: a steady outline, no pulsing
        hls[used++].show(targetBox, (calm ? 0 : clock.elapsedTime));
      }
      for (let i = used; i < hls.length; i++) hls[i].hide();

      controls.update();
      // Per-frame room bookkeeping: hide walls and props the camera is
      // behind or inside, and keep the case glow light in sync with the
      // RGB lighting. Without this a 360-degree orbit ends up looking
      // straight into the monitor or the desk lamp at a black frame.
      room.update(camera);
      pipeline.render();
      drawn = true;
      settled = true;
    };

    /* ---- lying on its back ------------------------------------------- */
    const uprightFit = { center: fitCenter.clone(), radius: pcSphere.radius };
    let lyingFit = null;
    let isLying = false;
    const setLying = (on) => {
      if (on === isLying) return;
      isLying = on;
      pcApi.setLying(on);
      if (on && !lyingFit) {
        // measured once, from the case body alone: parts that happen to be out
        // of the PC at that moment must not shift the framing
        const box = new THREE.Box3();
        if (caseBody) box.setFromObject(caseBody); else box.setFromObject(modelRoot);
        const sphere = box.getBoundingSphere(new THREE.Sphere());
        lyingFit = { center: sphere.center.clone(), radius: sphere.radius };
      }
      const fit = on ? lyingFit : uprightFit;
      pcSphere.center.copy(fit.center);
      pcSphere.radius = fit.radius;
      fitCenter.copy(fit.center);
      viewDirection.copy(on ? LYING_VIEW : UPRIGHT_VIEW);
      // each orientation gets its own default view (and a fresh zoom)
      hasUserZoomed = false;
      const d = fitDistanceForAspect();
      previousFitDistance = d;
      controls.maxDistance = d * 2.4;
      controls.target.copy(fitCenter);
      camera.position.copy(fitCenter).addScaledVector(viewDirection, d);
      camera.lookAt(fitCenter);
      controls.update();
      // the lights inside the case and the soft shadow under it follow the model
      for (const light of room.caseLights) {
        light.position.copy(light.userData.base).applyMatrix4(modelRoot.matrixWorld);
      }
      room.pcShadow.scale.set(1, on ? 1.65 : 1, 1);
      renderer.shadowMap.needsUpdate = true;
      drawn = false;
    };
    sceneApi.current = { setLying };
    setLying(!!flags.current.lying);

    tick();

    // Headless e2e hook (?e2e=1): lets tests project a component's world
    // position to screen coordinates and click there.  Harmless otherwise.
    if (new URLSearchParams(window.location.search).has("e2e")) {
      // project(id): a component's world center as normalized canvas
      // coordinates, so tests can click exactly where the part is drawn.
      const project = (id) => {
        const g = components[id];
        if (!g) return null;
        const box = boxOf(g);
        const c = box.getCenter(new THREE.Vector3());
        const p = c.project(camera);
        return { x: (p.x + 1) / 2, y: (1 - p.y) / 2, visible: g.visible };
      };
      // pickAt(x, y): which component id a click at normalized canvas
      // coordinates would land on (same raycast the pointer handler uses).
      const pickAt = (x, y) => raycastPick(x, y);
      // rayHits(target): what the camera's line of sight to a world point
      // passes through, nearest first (e2e diagnostics).
      const rayHits = (tx, ty, tz) => {
        const dir = new THREE.Vector3(tx, ty, tz).sub(camera.position).normalize();
        const ray = new THREE.Raycaster(camera.position.clone(), dir);
        return ray.intersectObjects(scene.children, true).slice(0, 5).map((h) => ({
          d: +h.distance.toFixed(2),
          name: h.object.name || h.object.type,
          mat: h.object.material && h.object.material.type,
        }));
      };
      window.__p11 = {
        components, camera, renderer, project, pickAt, highlight,
        scene, controls, rayHits, tweens, Box3: THREE.Box3, THREE, modelRoot, room,
        movingParts, ghosts, rgbMats, setLying,
      };
    }

    return () => {
      sceneApi.current = null;
      cancelAnimationFrame(raf);
      ro.disconnect();
      dom.removeEventListener("pointerdown", onDown);
      dom.removeEventListener("pointerup", onUp);
      dom.removeEventListener("pointermove", onMove);
      dom.removeEventListener("pointerleave", onLeave);
      if (tip.parentNode) tip.parentNode.removeChild(tip);
      controls.dispose();
      hl.dispose();
      pmrem.dispose();
      renderer.dispose();
      host.removeChild(dom);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // the scene is built once; a change of orientation is applied to it here
  useEffect(() => {
    if (sceneApi.current) sceneApi.current.setLying(!!lying);
  }, [lying]);

  return <div ref={hostRef} className="w-full h-full min-h-0" />;
}

