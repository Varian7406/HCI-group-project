/* PC visual state derives from step progress; the server stays authoritative
 * for progression, this only mirrors it on screen. All three procedures share
 * the same opening (power button -> PSU off -> mains cable out -> four
 * thumbscrews -> panel) and closing (panel back on -> cable in -> PSU on ->
 * power button), so the map is step-id based. */

export const PROC_MAP = {
  pc_ram: { psuOff: "s01", panelOff: "s06", panelOn: "s11", psuOn: "s12" },
  pc_gpu: { psuOff: "s01", panelOff: "s06", panelOn: "s12", psuOn: "s13" },
  pc_fan: { psuOff: "s01", panelOff: "s06", panelOn: "s19", psuOn: "s20" },
};

/* Which steps are finished and which may be done right now.
 *
 * The server sends both sets: steps can be completed OUT of order (the
 * "any order" options), so "everything before the pointer" is no longer the
 * same thing as "done".  Without them (older payloads, unit tests) fall back
 * to the pointer: done = every step up to the last completed one, available =
 * the current step only. */
export function stepSets(s) {
  const ids = s.step_ids || [];
  const last = s.last_completed_step_id ? ids.indexOf(s.last_completed_step_id) : -1;
  const done = Array.isArray(s.done_step_ids)
    ? new Set(s.done_step_ids)
    : new Set(ids.filter((_, i) => i <= last));
  const avail = new Set(
    Array.isArray(s.available_step_ids) && s.available_step_ids.length
      ? s.available_step_ids
      : [s.step_id],
  );
  return { done, avail };
}

/* Turn one server state snapshot into every class flag the SVG scene needs. */
export function deriveScene(s) {
  if (!s || !s.procedure) return null;
  const m = PROC_MAP[s.procedure] || PROC_MAP.pc_ram;
  const { done: doneSet, avail } = stepSets(s);
  const d = (id) => doneSet.has(id); // step completed
  // a component is "out" from completing its remove step until completing
  // its install step (during the install step itself it is still out)
  const gone = (a, b) => d(a) && !d(b);

  const psuOff = gone(m.psuOff, m.psuOn);
  // Power button and mains cable bookend every procedure, so their ids are
  // the same in all three: p01/p14 press the button, p02/p13 unplug and
  // re-plug the lead.
  const buttonOff = gone("p01_power", "p14_power");
  const cableOut = gone("p02_cable", "p13_cable");
  const powered = !buttonOff && !psuOff && !cableOut;
  // A part that is out AND whose install step can be done right now shows as
  // a seated ghost (translucent, clickable, in position) instead of an
  // invisible removed element floating away from the overlay. Derived from
  // step progress alone, so every condition gets the same usable hitbox, and
  // with free-order screws every screw that may be refitted next has one.
  const ghost = (a, b) => gone(a, b) && avail.has(b);
  // Side panel: closed -> removed -> held (refit step) -> closed again.
  const openPhase = d(m.panelOff) && !d(m.panelOn) && !avail.has(m.panelOn);
  const held = avail.has(m.panelOn);
  // With the case shut only the rear cutout (PSU switch), the panel itself
  // and its thumbscrews are reachable. Panel off or held: everything.
  const reachable = (id) =>
    openPhase || held || id === "psu_switch" ||
    id === "power_button" || id === "mains_cable" ||
    id === "side_panel" || id.startsWith("side_screw");

  const flags = {
    psuOff, openPhase, held, reachable, buttonOff, cableOut, powered,
  };

  // The four panel thumbscrews: the server's fastener cycle (ported from
  // OneStep) is authoritative when present — a screw is out exactly while
  // it is in cycle.out, so after the panel goes back on the screws only ride
  // home as the participant installs each one.  Without a cycle (older
  // procedure files) fall back to step-progress derivation.
  const cyc = s.fastener_cycle;
  for (let k = 1; k <= 4; k++) {
    flags[`side_screw_${k}`] = cyc
      ? (cyc.out || []).includes(`side_screw_${k}`)
      : d(`s0${k + 1}`) && !d(m.panelOn);
  }

  if (s.procedure === "pc_ram") {
    // A released clip stays open until the module is seated again (s10);
    // the 3D view closes it on the same step, so both views agree.
    flags.dimm_clip_top_open = d("s07") && !d("s10");
    flags.dimm_clip_bottom_open = d("s08") && !d("s10");
    flags.dimm_a2_removed = gone("s09", "s10");
    flags.dimm_a2_ghost = ghost("s09", "s10");
  } else if (s.procedure === "pc_gpu") {
    flags.gpu_power_disconnected = gone("s07", "s11");
    // The rear bracket screw comes out before the latch (s07b) and goes back
    // in as its own step once the new card is seated (s10b).
    flags.gpu_bracket_screw_removed = gone("s07b", "s10b");
    flags.gpu_bracket_screw_ghost = ghost("s07b", "s10b");
    // like the RAM clips, the latch stays open until the card is seated again
    flags.pcie_latch_open = d("s08") && !d("s10");
    flags.gpu_card_removed = gone("s09", "s10");
    flags.gpu_card_ghost = ghost("s09", "s10");
  } else if (s.procedure === "pc_fan") {
    flags.fan_header_disconnected = gone("s07", "s18");
    // corner screws: s08-s11 out, s14-s17 back in
    for (let k = 1; k <= 4; k++) {
      flags[`fan_screw_${k}`] = gone(
        `s${String(k + 7).padStart(2, "0")}`,
        `s${String(k + 13).padStart(2, "0")}`,
      );
      flags[`fan_screw_${k}_ghost`] = ghost(
        `s${String(k + 7).padStart(2, "0")}`,
        `s${String(k + 13).padStart(2, "0")}`,
      );
    }
    flags.case_fan_removed = gone("s12", "s13");
    flags.case_fan_ghost = ghost("s12", "s13");
  }
  return flags;
}


/* ------------------------------------------------------------------
 * From snapshot to renderer state
 * ------------------------------------------------------------------
 * What the 3D renderer needs from one server snapshot: which components are
 * currently OUT of the PC, which clips/latches are released, and whether the
 * machine is running.  Pure logic (no three.js), so it is unit-tested apart
 * from the renderer.
 *
 * "Done" comes from the server's done set, not from the step pointer: with
 * the any-order options a step can be finished ahead of the pointer.  Steps
 * are replayed in SCRIPT order, which is safe because every member of an
 * unordered group acts on its own component. */

export function deriveComponentState(s) {
  const removed = new Set();
  const released = new Set();
  let psuOff = false;
  // The front button is a soft power switch: every press flips the machine
  // between on and off, and the machine starts the session running.
  let buttonOff = false;
  const { done } = stepSets(s);
  const steps = s.steps || [];
  for (const st of steps) {
    if (!done.has(st.id)) continue;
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

/* Components whose "put it back" step can be done right now: they get a
 * seated ghost (the removed part itself is hidden, so without a ghost there
 * would be nothing to click).  With free-order screws several are open at
 * once, so this is a set, not just the pointer's target. */
export function seatTargets(s) {
  const { avail } = stepSets(s);
  const byId = new Map((s.steps || []).map((st) => [st.id, st]));
  const out = new Set();
  for (const id of avail) {
    const st = byId.get(id);
    if (st && (st.expected_action === "install" || st.expected_action === "connect")) {
      out.add(st.component_id);
    }
  }
  return out;
}
