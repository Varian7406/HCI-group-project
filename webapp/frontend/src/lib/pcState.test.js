import { describe, expect, it } from "vitest";
import { deriveScene, PROC_MAP } from "./pcState.js";

/* Build a minimal server-shaped state snapshot for a procedure. */
function st(proc, { stepId, lastDone }) {
  return {
    procedure: proc,
    step_ids: STEP_IDS[proc],
    step_id: stepId,
    last_completed_step_id: lastDone,
  };
}

/* step ids per procedure, matching the JSON files */
const STEP_IDS = {
  pc_ram: ["s01","s02","s03","s04","s05","s06","s07","s08","s09","s10","s11","s12"],
  pc_gpu: ["s01","s02","s03","s04","s05","s06","s07","s08","s09","s10","s11","s12","s13"],
  pc_fan: ["s01","s02","s03","s04","s05","s06","s07","s08","s09","s10","s11","s12",
           "s13","s14","s15","s16","s17","s18","s19","s20"],
};

describe("deriveScene", () => {
  it("starts fully closed and powered", () => {
    const f = deriveScene(st("pc_ram", { stepId: "s01", lastDone: null }));
    expect(f.psuOff).toBe(false);
    expect(f.openPhase).toBe(false);
    expect(f.held).toBe(false);
    // with the case shut only the PSU, the panel and its screws are reachable
    expect(f.reachable("psu_switch")).toBe(true);
    expect(f.reachable("side_panel")).toBe(true);
    expect(f.reachable("side_screw_1")).toBe(true);
    expect(f.reachable("dimm_a2")).toBe(false);
    expect(f.reachable("gpu_card")).toBe(false);
  });

  it("powers down between the psuOff and psuOn steps", () => {
    const m = PROC_MAP.pc_ram;
    const mid = deriveScene(st("pc_ram", { stepId: "s07", lastDone: "s06" }));
    expect(mid.psuOff).toBe(true);
    const after = deriveScene(st("pc_ram", { stepId: "s12", lastDone: "s11" }));
    expect(after.psuOff).toBe(true); // psuOn is s12 itself, not yet done
    const back = deriveScene(st("pc_ram", { stepId: "s12", lastDone: "s12" }));
    // last step done: session is over; power state no longer matters but
    // must not crash
    expect(back).toBeTruthy();
  });

  it("opens the case after the panel step and holds it during refit", () => {
    const open = deriveScene(st("pc_ram", { stepId: "s07", lastDone: "s06" }));
    expect(open.openPhase).toBe(true);
    expect(open.reachable("dimm_a2")).toBe(true);
    const held = deriveScene(st("pc_ram", { stepId: "s11", lastDone: "s10" }));
    expect(held.held).toBe(true);
    expect(held.openPhase).toBe(false);
    const shut = deriveScene(st("pc_ram", { stepId: "s12", lastDone: "s11" }));
    expect(shut.openPhase).toBe(false);
    expect(shut.held).toBe(false);
    expect(shut.reachable("dimm_a2")).toBe(false);
  });

  it("removes each thumbscrew on its own step and refits them with the panel", () => {
    const one = deriveScene(st("pc_ram", { stepId: "s03", lastDone: "s02" }));
    expect(one.side_screw_1).toBe(true);
    expect(one.side_screw_2).toBe(false);
    const all = deriveScene(st("pc_ram", { stepId: "s07", lastDone: "s06" }));
    for (let k = 1; k <= 4; k++) expect(all[`side_screw_${k}`]).toBe(true);
    // during the refit step itself the screws are still out; they ride back
    // with the panel and only count as home once the refit step completes
    const refit = deriveScene(st("pc_ram", { stepId: "s11", lastDone: "s10" }));
    for (let k = 1; k <= 4; k++) expect(refit[`side_screw_${k}`]).toBe(true);
    const home = deriveScene(st("pc_ram", { stepId: "s12", lastDone: "s11" }));
    for (let k = 1; k <= 4; k++) expect(home[`side_screw_${k}`]).toBe(false);
  });

  it("keeps the RAM stick out through its install step", () => {
    // gone(s09, s10): out after s09 completes, still out DURING s10
    const out = deriveScene(st("pc_ram", { stepId: "s10", lastDone: "s09" }));
    expect(out.dimm_a2_removed).toBe(true);
    const back = deriveScene(st("pc_ram", { stepId: "s11", lastDone: "s10" }));
    expect(back.dimm_a2_removed).toBe(false);
  });

  it("shows a seated ghost during install steps (the hitbox bug fix)", () => {
    // during the install step the part is out AND targeted: ghost, not removed
    const g = deriveScene(st("pc_ram", { stepId: "s10", lastDone: "s09" }));
    expect(g.dimm_a2_ghost).toBe(true);
    const gpu = deriveScene(st("pc_gpu", { stepId: "s10", lastDone: "s09" }));
    expect(gpu.gpu_card_ghost).toBe(true);
    expect(gpu.gpu_card_removed).toBe(true); // both flags on; scene picks ghost
    const fan = deriveScene(st("pc_fan", { stepId: "s13", lastDone: "s12" }));
    expect(fan.case_fan_ghost).toBe(true);
    // fan screw reinstall steps ghost individually
    const screw = deriveScene(st("pc_fan", { stepId: "s14", lastDone: "s13" }));
    expect(screw.fan_screw_1_ghost).toBe(true);
    expect(screw.fan_screw_2_ghost).toBe(false);
    // once the install step completes, no ghost
    const seated = deriveScene(st("pc_ram", { stepId: "s11", lastDone: "s10" }));
    expect(seated.dimm_a2_ghost).toBe(false);
    // removal steps never ghost (the stick is still seated while you pull it)
    const removing = deriveScene(st("pc_ram", { stepId: "s09", lastDone: "s08" }));
    expect(removing.dimm_a2_ghost).toBe(false);
    expect(removing.dimm_a2_removed).toBe(false);
  });

  it("opens clips independently", () => {
    const f = deriveScene(st("pc_ram", { stepId: "s08", lastDone: "s07" }));
    expect(f.dimm_clip_top_open).toBe(true);
    expect(f.dimm_clip_bottom_open).toBe(false);
  });

  it("gpu: power disconnected window spans removal and reinstall", () => {
    const out = deriveScene(st("pc_gpu", { stepId: "s09", lastDone: "s07" }));
    expect(out.gpu_power_disconnected).toBe(true);
    // still disconnected DURING the reconnect step (s11); back after it
    const reconnecting = deriveScene(st("pc_gpu", { stepId: "s11", lastDone: "s10" }));
    expect(reconnecting.gpu_power_disconnected).toBe(true);
    const reconnected = deriveScene(st("pc_gpu", { stepId: "s12", lastDone: "s11" }));
    expect(reconnected.gpu_power_disconnected).toBe(false);
    const latch = deriveScene(st("pc_gpu", { stepId: "s09", lastDone: "s08" }));
    expect(latch.pcie_latch_open).toBe(true);
    const cardOut = deriveScene(st("pc_gpu", { stepId: "s10", lastDone: "s09" }));
    expect(cardOut.gpu_card_removed).toBe(true);
  });

  it("fan: corner screws out on s08-s11 and back on s14-s17", () => {
    const out = deriveScene(st("pc_fan", { stepId: "s12", lastDone: "s11" }));
    for (let k = 1; k <= 4; k++) expect(out[`fan_screw_${k}`]).toBe(true);
    const half = deriveScene(st("pc_fan", { stepId: "s15", lastDone: "s14" }));
    expect(half.fan_screw_1).toBe(false);
    expect(half.fan_screw_4).toBe(true);
    const fanOut = deriveScene(st("pc_fan", { stepId: "s13", lastDone: "s12" }));
    expect(fanOut.case_fan_removed).toBe(true);
    const fanBack = deriveScene(st("pc_fan", { stepId: "s14", lastDone: "s13" }));
    expect(fanBack.case_fan_removed).toBe(false);
  });

  it("fan: header stays disconnected until s18 completes", () => {
    const out = deriveScene(st("pc_fan", { stepId: "s17", lastDone: "s16" }));
    expect(out.fan_header_disconnected).toBe(true);
    const back = deriveScene(st("pc_fan", { stepId: "s19", lastDone: "s18" }));
    expect(back.fan_header_disconnected).toBe(false);
  });
});
