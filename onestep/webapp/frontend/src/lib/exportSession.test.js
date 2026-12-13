import { describe, expect, it } from "vitest";
import { CSV_COLUMNS, buildReadableCsv, buildFullJson, exportName, formatDuration, hazardText } from "./exportSession.js";

const sum = {
  participant_code: "P03", condition: "B", procedure_id: "pc_ram",
  finished_at: "2026-12-11T10:00:00+00:00", total_elapsed_seconds: 83.456,
  mistakes_total: 2, hazard: { responded: true, outcome: "responded_in_time", latency_ms: 1200 },
  options: { screws_in_order: false, unordered_steps: true },
  secondary: { esd_incidents: 1 },
  steps: [
    { step_index: 0, step_id: "p01_power", component_id: "power_button", expected_action: "press", duration_ms: 2500, mistakes: 0 },
    { step_index: 1, step_id: "s01", component_id: "psu_switch", expected_action: "toggle", duration_ms: null, mistakes: 2 },
  ],
  events: [],
};

describe("export", () => {
  it("writes the required columns first, then one tidy row per step", () => {
    const lines = buildReadableCsv(sum).trim().split("\r\n");
    const head = lines[0].split(",");
    expect(head.slice(0, 7)).toEqual([
      "timestamp", "participant_code", "condition", "procedure_id",
      "total_elapsed_seconds", "mistakes_total", "hazard_responded",
    ]);
    expect(head).toEqual(CSV_COLUMNS);
    expect(lines).toHaveLength(3);
    expect(lines[1]).toBe("2026-12-11T10:00:00+00:00,P03,B,pc_ram,83.456,2,true,0,p01_power,power_button,press,2.500,0,false,true,1");
    expect(lines[2].endsWith(",1,s01,psu_switch,toggle,,2,false,true,1")).toBe(true);
  });

  it("the original columns keep their positions; options and incidents are appended", () => {
    expect(CSV_COLUMNS.slice(0, 13)).toEqual([
      "timestamp", "participant_code", "condition", "procedure_id",
      "total_elapsed_seconds", "mistakes_total", "hazard_responded",
      "step_index", "step_id", "component_id", "expected_action",
      "step_duration_seconds", "step_mistakes",
    ]);
    expect(CSV_COLUMNS.slice(13)).toEqual(["screws_in_order", "unordered_steps", "esd_incidents"]);
    // a summary from before these fields existed still exports
    const old = buildReadableCsv({ ...sum, options: undefined, secondary: undefined }).trim().split("\r\n");
    expect(old[1].endsWith(",0,false,false,0")).toBe(true);
  });

  it("quotes cells that contain commas or quotes", () => {
    const csv = buildReadableCsv({ ...sum, participant_code: 'a,"b"', steps: [] });
    expect(csv).toContain('"a,""b"""');
  });

  it("exports the full JSON and a safe file name", () => {
    expect(JSON.parse(buildFullJson(sum)).participant_code).toBe("P03");
    expect(exportName({ ...sum, participant_code: "../x y" }, "csv")).toBe("p11_xy_B_pc_ram_20261211100000.csv");
  });

  it("formats time and the hazard outcome", () => {
    expect(formatDuration(83.456)).toBe("1:23");
    expect(hazardText(sum.hazard)).toBe("Responded in time (1.2 s)");
    expect(hazardText({ outcome: "missed" })).toMatch(/Missed/);
    expect(hazardText({ outcome: "not_triggered" })).toBe("Not triggered");
  });
});
