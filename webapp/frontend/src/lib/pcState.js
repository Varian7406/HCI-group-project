/* PC visual state derives from step progress; the server stays authoritative
 * for progression, this only mirrors it on screen. All three procedures share
 * the same opening (PSU off -> four thumbscrews -> panel) and closing
 * (panel back on -> PSU on), so the map is step-id based. */

export const PROC_MAP = {
  pc_ram: { psuOff: "s01", panelOff: "s06", panelOn: "s11", psuOn: "s12" },
  pc_gpu: { psuOff: "s01", panelOff: "s06", panelOn: "s12", psuOn: "s13" },
  pc_fan: { psuOff: "s01", panelOff: "s06", panelOn: "s19", psuOn: "s20" },
};

/* Turn one server state snapshot into every class flag the SVG scene needs. */
export function deriveScene(s) {
  if (!s || !s.procedure) return null;
  const m = PROC_MAP[s.procedure] || PROC_MAP.pc_ram;
  const ids = s.step_ids || [];
  const idx = (id) => ids.indexOf(id);
  const done = s.last_completed_step_id ? idx(s.last_completed_step_id) : -1;
  const cur = idx(s.step_id);
  const d = (id) => done >= idx(id); // step completed
  // a component is "out" from completing its remove step until completing
  // its install step (during the install step itself it is still out)
  const gone = (a, b) => done >= idx(a) && done < idx(b);

  const psuOff = gone(m.psuOff, m.psuOn);
  // A part that is out AND whose install step is the current step shows as a
  // seated ghost (translucent, clickable, in position) instead of an invisible
  // removed element floating away from the overlay. Derived from step progress
  // alone, so every condition gets the same usable hitbox.
  const ghost = (a, b) => gone(a, b) && cur === idx(b);
  // Side panel: closed -> removed -> held (refit step) -> closed again.
  const openPhase = done >= idx(m.panelOff) && cur < idx(m.panelOn);
  const held = cur === idx(m.panelOn);
  // With the case shut only the rear cutout (PSU switch), the panel itself
  // and its thumbscrews are reachable. Panel off or held: everything.
  const reachable = (id) =>
    openPhase || held || id === "psu_switch" ||
    id === "side_panel" || id.startsWith("side_screw");

  const flags = { psuOff, openPhase, held, reachable };

  // The four panel thumbscrews fade away as their own steps complete and
  // ride back with the panel when it is refitted.
  for (let k = 1; k <= 4; k++) {
    flags[`side_screw_${k}`] = d(`s0${k + 1}`) && !d(m.panelOn);
  }

  if (s.procedure === "pc_ram") {
    flags.dimm_clip_top_open = d("s07");
    flags.dimm_clip_bottom_open = d("s08");
    flags.dimm_a2_removed = gone("s09", "s10");
    flags.dimm_a2_ghost = ghost("s09", "s10");
  } else if (s.procedure === "pc_gpu") {
    flags.gpu_power_disconnected = gone("s07", "s11");
    flags.pcie_latch_open = d("s08");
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
