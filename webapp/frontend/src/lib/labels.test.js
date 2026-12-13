import { describe, expect, it } from "vitest";
import { labelFor, needsScrewdriver, wrongPartMessage } from "./labels.js";

describe("labels", () => {
  it("gives plain-English names, never internal ids", () => {
    expect(labelFor("pcie_latch")).toBe("PCIe x16 Slot (Graphics Card Latch)");
    expect(labelFor("side_screw_3")).not.toMatch(/side_screw/);
    expect(labelFor("gpu_bracket_screw")).toBe("PCIe Slot Bracket Screw (rear of case)");
    expect(labelFor("unknown_part", { unknown_part: "Server label" })).toBe("Server label");
    expect(labelFor("some_new_id")).toBe("some new id");
  });

  it("knows which parts need the screwdriver", () => {
    for (const id of ["side_screw_1", "side_screw_4", "fan_screw_2", "gpu_bracket_screw"]) expect(needsScrewdriver(id)).toBe(true);
    for (const id of ["side_panel", "gpu_card", "pcie_latch", "power_button", "screwdriver", ""]) expect(needsScrewdriver(id)).toBe(false);
  });

  it("words a wrong click without blame", () => {
    expect(wrongPartMessage("cpu_cooler", "gpu_card"))
      .toBe("That is the CPU Cooler. You need to locate the Graphics Card.");
    expect(wrongPartMessage("side_panel", "side_panel")).toMatch(/cannot be used yet/);
  });
});
