/* ThreeScene: the 3D PC (ported from GeorgiEdit's static/js/scene modules)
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
 * - any WebGL failure calls onFallback so App can swap back to the SVG.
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
  fan_header: { dir: [-0.6, 0.5, 0.6], dist: 0.7, hideOutside: true },
  // The mains plug leaves through the rear panel, so it slides out along -x
  // and stays visible: an unplugged lead is supposed to hang outside the case,
  // and it is what the "plug it back in" step asks the participant to grab.
  mains_cable: { dir: [-1, -0.28, 0], dist: 0.62, hideOutside: false, keepVisible: true },
};

/* The open side of the case: the plane z = 1.15 (outer face of the frame). */
const CASE_OPENING_Z = 1.15;

/* Derive, from one state snapshot, which components are currently out of
 * the PC and whether the PSU is switched off.  Steps up to step_index are
 * done; the fastener cycle's `out` list overrides for the panel screws. */
export function deriveComponentState(s) {
  const removed = new Set();
  const released = new Set();
  let psuOff = false;
  // The front button is a soft power switch: every press flips the machine
  // between on and off, and the machine starts the session running.
  let buttonOff = false;
  for (let i = 0; i < (s.step_index || 0); i++) {
    const st = (s.steps || [])[i];
    if (!st) break;
    // "disconnect"/"connect" unplug and re-plug a lead (GPU power, fan
    // header, mains cable); they animate like remove/install so the plug
    // and its cable leave with the step instead of floating where the part
    // used to be.
    const act = st.expected_action;
    if (act === "remove" || act === "disconnect") removed.add(st.component_id);
    else if (act === "install" || act === "connect") removed.delete(st.component_id);
    else if (st.component_id === "psu_switch") psuOff = !psuOff;
    else if (st.component_id === "power_button") buttonOff = !buttonOff;
    // A retention clip pops open and STAYS open until the module is seated
    // again, otherwise it snaps shut the moment the step advances.
    else if (act === "release") released.add(st.component_id);
    if (act === "install") released.clear();
  }
  const cyc = s.fastener_cycle;
  if (cyc) {
    for (const f of cyc.fasteners || []) {
      if ((cyc.out || []).includes(f)) removed.add(f);
      else removed.delete(f);
    }
  }
  // The PC only runs when the button is not toggled off, the rocker is at I
  // and the mains lead is in its socket: pull any one of them and the fans,
  // the fans' rings and the case lighting all stop.
  const powered = !buttonOff && !psuOff && !removed.has("mains_cable");
  return { removed, psuOff, released, powered, buttonOff };
}

export default function ThreeScene({ s, onAction, onFallback, apiRef }) {
  const hostRef = useRef(null);
  const stateRef = useRef(s);
  stateRef.current = s;

  useEffect(() => {
    const host = hostRef.current;
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true });
    } catch (e) {
      onFallback();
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
    const { modelRoot, components, movingParts } = buildPC(scene);

    /* Fit the camera to the TOWER, not to everything in the model root.
     * The mains lead runs from the case to a wall socket several metres
     * away, so a bounding box over the whole root inflated the framing
     * sphere enormously: the tower ended up a speck and the zoom limits
     * were derived from the cable, which is why zooming in did nothing
     * (minDistance sat outside the case).  Only the component groups and
     * the case body define the framing now. */
    const pcBounds = new THREE.Box3();
    let hasBounds = false;
    for (const g of Object.values(components)) {
      pcBounds.expandByObject(g);
      hasBounds = true;
    }
    const caseBody = modelRoot.children.find((c) => c.name === "case");
    if (caseBody) {
      pcBounds.expandByObject(caseBody);
      hasBounds = true;
    }
    if (!hasBounds) pcBounds.setFromObject(modelRoot);
    const pcSphere = pcBounds.getBoundingSphere(new THREE.Sphere());
    const viewDirection = new THREE.Vector3(6.8, 2.2, 9.2).normalize();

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
    const hideWhenOut = ["side_panel"];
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
      const homeBox = new THREE.Box3().setFromObject(part);
      if (homeBox.isEmpty()) continue;
      const size = homeBox.getSize(new THREE.Vector3());
      const centre = homeBox.getCenter(new THREE.Vector3());
      const geo = new THREE.BoxGeometry(
        Math.max(size.x, 0.13) * 1.1,
        Math.max(size.y, 0.13) * 1.1,
        Math.max(size.z, 0.13) * 1.1);
      const ghost = new THREE.Group();
      ghost.userData.componentId = id;
      ghost.userData.seatGhost = true;
      ghost.position.copy(centre);
      ghost.renderOrder = 3;
      ghost.add(new THREE.Mesh(geo, ghostFill));
      ghost.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo), ghostEdge));
      ghost.visible = false;
      scene.add(ghost);
      ghosts.set(id, ghost);
    }

    // Highlight for the current step's target (B/C only): a thick, bright,
    // always-visible outline with a glowing fill (see three/highlight.js).
    const hl = createHighlight(scene);
    const highlight = hl.object;          // e2e hooks read highlight.visible
    const targetBox = new THREE.Box3();
    const partBox = new THREE.Box3();

    // ---- picking -------------------------------------------------------
    const raycaster = new THREE.Raycaster();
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
      const targetId = (stateRef.current || {}).target_component || "";
      let nearest = null;
      for (const h of raycaster.intersectObjects(scene.children, true)) {
        if (!pickable(h)) continue;
        let o = h.object;
        while (o && !o.userData.componentId) o = o.parent;
        if (!o || !o.userData.componentId) continue;
        const id = o.userData.componentId;
        if (!nearest) nearest = id;
        if (id === targetId) return id;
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
      if (hit) onAction(hit.id, null, { x: hit.x, y: hit.y });
    };
    dom.addEventListener("pointerdown", onDown);
    dom.addEventListener("pointerup", onUp);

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
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(clock.getDelta(), 0.1);

      const cur = stateRef.current || {};
      const { removed, psuOff, released, powered, buttonOff } = deriveComponentState(cur);

      const powerWant = powered ? 1 : 0;
      powerLevel += (powerWant - powerLevel) * Math.min(1, dt * 3.6);
      if (Math.abs(powerLevel - powerWant) < 0.004) powerLevel = powerWant;

      // fan rotors spin while the PC runs and coast down when it powers off
      for (const [rotor, speed] of movingParts) {
        rotor.rotation.z += speed * dt * powerLevel;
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
        pressAnim *= Math.exp(-dt * 7);
        if (pressAnim < 0.01) pressAnim = 0;
        pb.position.y = -0.05 * pressAnim;
      }

      for (const tw of tweens.values()) {
        tw.target = removed.has(tw.group.userData.componentId) ? 1 : 0;
        tw.t += (tw.target - tw.t) * Math.min(1, dt * 6);
        if (Math.abs(tw.t - tw.target) < 0.005) tw.t = tw.target;
        tw.group.position.copy(tw.base).addScaledVector(tw.dir, tw.t * tw.dist);
        // keepVisible parts stay on screen when out (the unplugged mains lead)
        let shown = tw.keepVisible || tw.t < 0.98;
        // Once a part has slid completely out through the open side it is
        // gone: never show a PC part floating outside the PC.
        if (shown && tw.hideOutside && tw.t > 0.02) {
          partBox.setFromObject(tw.group);
          if (partBox.min.z > CASE_OPENING_Z) shown = false;
        }
        tw.group.visible = shown;
      }
      for (const id of hideWhenOut) {
        const g = components[id];
        if (g) g.visible = !removed.has(id);
      }

      // A ghost appears only while its part is out AND that part is the
      // current install/connect target, so re-seating a removed part has a
      // hitbox exactly where the part belongs.
      const stepNow = (cur.steps || [])[cur.step_index] || {};
      const wantsSeat = stepNow.expected_action === "install"
        || stepNow.expected_action === "connect";
      for (const [id, ghost] of ghosts) {
        const real = components[id];
        ghost.visible = wantsSeat
          && stepNow.component_id === id
          && removed.has(id)
          && !(real && real.visible);
      }
      // The PSU rocker flips with the switch state. Only the lever turns: the
      // lever's own pivot sits inside the switch body, so it rocks in place
      // instead of swinging around the case origin.
      const sw = components.psu_switch;
      const lever = sw && sw.userData.toggleLever;
      if (lever) {
        swAnim += ((psuOff ? 1 : 0) - swAnim) * Math.min(1, dt * 9);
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
        clipAnim[id] += (want - clipAnim[id]) * Math.min(1, dt * 9);
        if (Math.abs(clipAnim[id] - want) < 0.004) clipAnim[id] = want;
        // +x rotation tips the arm toward the open side of the case, which is
        // the direction a latch actually pops; the two DIMM clips mirror each
        // other, the PCIe latch leans out over the card's end.
        g.rotation.x = open * clipAnim[id];
      }

      // highlight the current step's target (server decides: B and C only)
      const target = cur.target_component;
      const tg = target && components[target];
      const seat = target ? ghosts.get(target) : null;
      const marked = (seat && seat.visible) ? seat : (tg && tg.visible ? tg : null);
      if (marked) {
        targetBox.setFromObject(marked);
        hl.show(targetBox, clock.elapsedTime);
      } else {
        hl.hide();
      }

      controls.update();
      // Per-frame room bookkeeping: hide walls and props the camera is
      // behind or inside, and keep the case glow light in sync with the
      // RGB lighting. Without this a 360-degree orbit ends up looking
      // straight into the monitor or the desk lamp at a black frame.
      room.update(camera);
      pipeline.render();
    };
    tick();

    // Headless e2e hook (?e2e=1): lets tests project a component's world
    // position to screen coordinates and click there.  Harmless otherwise.
    if (new URLSearchParams(window.location.search).has("e2e")) {
      // project(id): a component's world center as normalized canvas
      // coordinates, so tests can click exactly where the part is drawn.
      const project = (id) => {
        const g = components[id];
        if (!g) return null;
        const box = new THREE.Box3().setFromObject(g);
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
        movingParts, ghosts, rgbMats,
      };
    }

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      dom.removeEventListener("pointerdown", onDown);
      dom.removeEventListener("pointerup", onUp);
      controls.dispose();
      hl.dispose();
      pmrem.dispose();
      renderer.dispose();
      host.removeChild(dom);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return <div ref={hostRef} className="w-full h-full min-h-0" />;
}

