import { describe, expect, it } from "vitest";
import { deriveScene, deriveComponentState, PROC_MAP, seatTargets, stepSets } from "./pcState.js";
import pcRam from "../../../../assets/procedures/pc_ram.json";
import pcGpu from "../../../../assets/procedures/pc_gpu.json";
import pcFan from "../../../../assets/procedures/pc_fan.json";

/* Build a minimal server-shaped state snapshot for a procedure. */
function st(proc, { stepId, lastDone }) {
  return {
    procedure: proc,
    step_ids: STEP_IDS[proc],
    step_id: stepId,
    last_completed_step_id: lastDone,
  };
}

/* step ids per procedure: read from the shipped JSON, so these tests can
 * never drift from the real procedures again */
const STEP_IDS = {
  pc_ram: pcRam.steps.map((x) => x.id),
  pc_gpu: pcGpu.steps.map((x) => x.id),
  pc_fan: pcFan.steps.map((x) => x.id),
};

/* A snapshot the way the server sends it when steps may be done out of
 * order: an explicit done set and the set of steps available right now. */
function stOrder(proc, { stepId, done, available }) {
  return {
    procedure: proc,
    step_ids: STEP_IDS[proc],
    step_id: stepId,
    last_completed_step_id: null,
    done_step_ids: done,
    available_step_ids: available || [stepId],
  };
}
const upTo = (proc, id) => STEP_IDS[proc].slice(0, STEP_IDS[proc].indexOf(id) + 1);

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
    // the bracket bolt has its own refit step after the card: ghost only then
    expect(gpu.gpu_bracket_screw_ghost).toBe(false);
    expect(gpu.gpu_bracket_screw_removed).toBe(true);
    const bolt = deriveScene(st("pc_gpu", { stepId: "s10b", lastDone: "s10" }));
    expect(bolt.gpu_bracket_screw_ghost).toBe(true);
    const bolted = deriveScene(st("pc_gpu", { stepId: "s11", lastDone: "s10b" }));
    expect(bolted.gpu_bracket_screw_removed).toBe(false);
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

describe("deriveScene: GPU rear bracket screw and latch", () => {
  it("the bracket screw comes out on s07b and goes back in as its own step (s10b)", () => {
    const before = deriveScene(st("pc_gpu", { stepId: "s07b", lastDone: "s07" }));
    expect(before.gpu_bracket_screw_removed).toBe(false);
    const out = deriveScene(st("pc_gpu", { stepId: "s08", lastDone: "s07b" }));
    expect(out.gpu_bracket_screw_removed).toBe(true);
    // still out while the new card is seated, back once s10b is done
    const seating = deriveScene(st("pc_gpu", { stepId: "s10", lastDone: "s09" }));
    expect(seating.gpu_bracket_screw_removed).toBe(true);
    const seated = deriveScene(st("pc_gpu", { stepId: "s10b", lastDone: "s10" }));
    expect(seated.gpu_bracket_screw_removed).toBe(true);
    const home = deriveScene(st("pc_gpu", { stepId: "s11", lastDone: "s10b" }));
    expect(home.gpu_bracket_screw_removed).toBe(false);
  });

  it("the latch opens on s08 and closes when the card is seated", () => {
    expect(deriveScene(st("pc_gpu", { stepId: "s08", lastDone: "s07b" })).pcie_latch_open).toBe(false);
    expect(deriveScene(st("pc_gpu", { stepId: "s09", lastDone: "s08" })).pcie_latch_open).toBe(true);
    expect(deriveScene(st("pc_gpu", { stepId: "s10", lastDone: "s09" })).pcie_latch_open).toBe(true);
    expect(deriveScene(st("pc_gpu", { stepId: "s11", lastDone: "s10" })).pcie_latch_open).toBe(false);
  });

  it("the other procedures never remove it", () => {
    expect(deriveScene(st("pc_ram", { stepId: "s09", lastDone: "s08" })).gpu_bracket_screw_removed).toBeUndefined();
    expect(deriveScene(st("pc_fan", { stepId: "s12", lastDone: "s11" })).gpu_bracket_screw_removed).toBeUndefined();
  });
});

describe("deriveScene: steps done out of order (server done set)", () => {
  it("falls back to the pointer when the server sends no sets", () => {
    const { done, avail } = stepSets(st("pc_ram", { stepId: "s03", lastDone: "s02" }));
    expect(done.has("s02")).toBe(true);
    expect(done.has("s03")).toBe(false);
    expect([...avail]).toEqual(["s03"]);
  });

  it("what is out follows the done set, not the pointer", () => {
    // fan screws taken out 1, then 3 (ahead of the pointer): 2 and 4 still in
    const f = deriveScene(stOrder("pc_fan", {
      stepId: "s09",
      done: [...upTo("pc_fan", "s08"), "s10"],
      available: ["s09", "s11"],
    }));
    expect(f.fan_screw_1).toBe(true);
    expect(f.fan_screw_2).toBe(false);
    expect(f.fan_screw_3).toBe(true);
    expect(f.fan_screw_4).toBe(false);
  });

  it("every refit-ready screw gets a seat ghost when the order is free", () => {
    const f = deriveScene(stOrder("pc_fan", {
      stepId: "s14",
      done: upTo("pc_fan", "s13"),
      available: ["s14", "s15", "s16", "s17"],
    }));
    for (let k = 1; k <= 4; k++) expect(f[`fan_screw_${k}_ghost`]).toBe(true);
    // in the scripted order only the current one does
    const strict = deriveScene(stOrder("pc_fan", {
      stepId: "s14", done: upTo("pc_fan", "s13"), available: ["s14"],
    }));
    expect(strict.fan_screw_1_ghost).toBe(true);
    expect(strict.fan_screw_2_ghost).toBe(false);
  });

  it("PSU off and the unplugged lead can happen in either order", () => {
    // the lead was pulled first (p02_cable done ahead of s01)
    const f = deriveScene(stOrder("pc_ram", {
      stepId: "s01",
      done: ["p01_power", "p02_cable"],
      available: ["s01"],
    }));
    expect(f.cableOut).toBe(true);
    expect(f.psuOff).toBe(false);
    expect(f.powered).toBe(false);
  });

  it("GPU: the bracket screw can be out before the power lead is unplugged", () => {
    const f = deriveScene(stOrder("pc_gpu", {
      stepId: "s07",
      done: [...upTo("pc_gpu", "s06"), "s07b"],
      available: ["s07"],
    }));
    expect(f.gpu_bracket_screw_removed).toBe(true);
    expect(f.gpu_power_disconnected).toBe(false);
  });

  it("closing steps: PSU back on before the lead is plugged in", () => {
    const f = deriveScene(stOrder("pc_gpu", {
      stepId: "p13_cable",
      done: [...upTo("pc_gpu", "s12"), "s13"],
      available: ["p13_cable"],
    }));
    expect(f.psuOff).toBe(false);   // PSU is on again
    expect(f.cableOut).toBe(true);  // lead still out
  });
});

const PROCS = { pc_ram: pcRam, pc_gpu: pcGpu, pc_fan: pcFan };

/* a server-shaped snapshot: steps, ids, the done set and what is available */
function snap(proc, done, available) {
  const steps = PROCS[proc].steps.map((x) => ({
    id: x.id, component_id: x.component_id, expected_action: x.expected_action,
  }));
  const ids = steps.map((x) => x.id);
  return {
    procedure: proc, steps, step_ids: ids,
    step_id: available ? available[0] : ids.find((i) => !done.includes(i)),
    done_step_ids: done, available_step_ids: available,
  };
}
// The componentState tests build snapshots from their own procedure fixtures
// (PROCS above), so their "done up to step X" helper is spelled differently
// from the one at the top of this file.
const upToProc = (proc, id) => {
  const ids = PROCS[proc].steps.map((x) => x.id);
  return ids.slice(0, ids.indexOf(id) + 1);
};

describe("deriveComponentState", () => {
  it("starts with nothing out and the machine running", () => {
    const r = deriveComponentState(snap("pc_gpu", []));
    expect(r.removed.size).toBe(0);
    expect(r.powered).toBe(true);
    expect(r.psuOff).toBe(false);
  });

  it("the front button is a soft switch that flips with each press", () => {
    expect(deriveComponentState(snap("pc_ram", ["p01_power"])).buttonOff).toBe(true);
    const all = PROCS.pc_ram.steps.map((x) => x.id);
    expect(deriveComponentState(snap("pc_ram", all)).buttonOff).toBe(false);
  });

  it("GPU: the rear bracket screw is out from s07b until it is refitted as its own step (s10b)", () => {
    expect(deriveComponentState(snap("pc_gpu", upToProc("pc_gpu", "s07"))).removed.has("gpu_bracket_screw")).toBe(false);
    expect(deriveComponentState(snap("pc_gpu", upToProc("pc_gpu", "s07b"))).removed.has("gpu_bracket_screw")).toBe(true);
    // card pulled: still out
    const pulled = deriveComponentState(snap("pc_gpu", upToProc("pc_gpu", "s09")));
    expect(pulled.removed.has("gpu_card")).toBe(true);
    expect(pulled.removed.has("gpu_bracket_screw")).toBe(true);
    // new card seated (s10): the card is back but the bolt is still out
    const seated = deriveComponentState(snap("pc_gpu", upToProc("pc_gpu", "s10")));
    expect(seated.removed.has("gpu_card")).toBe(false);
    expect(seated.removed.has("gpu_bracket_screw")).toBe(true);
    // bolt refitted (s10b): it is back too
    const bolted = deriveComponentState(snap("pc_gpu", upToProc("pc_gpu", "s10b")));
    expect(bolted.removed.has("gpu_bracket_screw")).toBe(false);
  });

  it("GPU: the refit step offers a seat ghost for the bolt, but only once the card is in", () => {
    const afterCard = snap("pc_gpu", upToProc("pc_gpu", "s10"), ["s10b"]);
    expect(seatTargets(afterCard).has("gpu_bracket_screw")).toBe(true);
    expect(seatTargets(snap("pc_gpu", upToProc("pc_gpu", "s09"), ["s10"])).has("gpu_bracket_screw")).toBe(false);
  });

  it("GPU: the latch stays released until the card is seated", () => {
    expect(deriveComponentState(snap("pc_gpu", upToProc("pc_gpu", "s08"))).released.has("pcie_latch")).toBe(true);
    expect(deriveComponentState(snap("pc_gpu", upToProc("pc_gpu", "s09"))).released.has("pcie_latch")).toBe(true);
    expect(deriveComponentState(snap("pc_gpu", upToProc("pc_gpu", "s10"))).released.has("pcie_latch")).toBe(false);
  });

  it("steps done ahead of the pointer count (any-order steps)", () => {
    // the bracket screw is out although the power lead (s07) is still plugged in
    const r = deriveComponentState(snap("pc_gpu", [...upToProc("pc_gpu", "s06"), "s07b"], ["s07"]));
    expect(r.removed.has("gpu_bracket_screw")).toBe(true);
    expect(r.removed.has("gpu_power")).toBe(false);
    // the mains lead pulled before the PSU is switched off: the PC is dead either way
    const m = deriveComponentState(snap("pc_ram", ["p01_power", "p02_cable"], ["s01"]));
    expect(m.removed.has("mains_cable")).toBe(true);
    expect(m.psuOff).toBe(false);
    expect(m.powered).toBe(false);
  });

  it("the fastener cycle is authoritative for the panel screws", () => {
    const s = snap("pc_ram", upTo("pc_ram", "s02"));
    s.fastener_cycle = {
      panel: "side_panel",
      fasteners: ["side_screw_1", "side_screw_2", "side_screw_3", "side_screw_4"],
      out: ["side_screw_3"], panel_reinstalled: false,
    };
    const r = deriveComponentState(s);
    expect(r.removed.has("side_screw_3")).toBe(true);
    expect(r.removed.has("side_screw_1")).toBe(false);
  });
});

describe("seatTargets", () => {
  it("is the install/connect steps that can be done right now", () => {
    const ids = PROCS.pc_fan.steps.map((x) => x.id);
    const strict = seatTargets(snap("pc_fan", ids.slice(0, ids.indexOf("s13") + 1), ["s14"]));
    expect([...strict]).toEqual(["fan_screw_1"]);
    const free = seatTargets(snap("pc_fan", ids.slice(0, ids.indexOf("s13") + 1), ["s14", "s15", "s16", "s17"]));
    expect([...free].sort()).toEqual(["fan_screw_1", "fan_screw_2", "fan_screw_3", "fan_screw_4"]);
  });

  it("ignores removal and toggle steps", () => {
    expect(seatTargets(snap("pc_ram", [], ["p01_power"])).size).toBe(0);
    expect(seatTargets(snap("pc_gpu", upTo("pc_gpu", "s06"), ["s07", "s07b"])).size).toBe(0);
  });
});
