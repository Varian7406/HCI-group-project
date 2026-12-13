import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/react";
import React from "react";
import fs from "node:fs";
import path from "node:path";
import PcScene from "./PcScene.jsx";
import { LOCATIONS } from "../lib/labels.js";
import { LABELS } from "../lib/labels.js";

afterEach(cleanup);
const dir = path.resolve(__dirname, "../../../../assets/procedures");

describe("2D schematic uses the same component ids as the procedures (and the 3D model)", () => {
  for (const pid of ["pc_ram", "pc_gpu", "pc_fan"]) {
    it(`${pid}: every component has an SVG element, a label and a locator`, () => {
      const proc = JSON.parse(fs.readFileSync(path.join(dir, `${pid}.json`), "utf8"));
      const ids = proc.components.map((c) => c.id);
      const stepIds = proc.steps.map((s) => s.id);
      render(<PcScene s={{ procedure: pid, step_ids: stepIds, step_id: stepIds[0], last_completed_step_id: null, condition: "B" }}
        onAction={vi.fn()} />);
      for (const id of ids) {
        expect(document.querySelector(`g[data-component='${id}']`), `svg ${id}`).toBeTruthy();
        expect(LABELS[id], `label ${id}`).toBeTruthy();
        expect(LOCATIONS[id], `locator ${id}`).toBeTruthy();
      }
    });
  }

  it("a click dispatches the component id through onAction", () => {
    const onAction = vi.fn();
    render(<PcScene s={{ procedure: "pc_ram", step_ids: ["s01"], step_id: "s01", last_completed_step_id: null, condition: "B" }}
      onAction={onAction} />);
    fireEvent.click(document.querySelector("g[data-component='psu_switch']"));
    expect(onAction).toHaveBeenCalledWith("psu_switch", expect.anything());
  });

  const base = { procedure: "pc_ram", step_ids: ["s01"], step_id: "s01", last_completed_step_id: null };

  it("condition A never draws the target overlay, even if the state names targets", () => {
    render(<PcScene s={{ ...base, condition: "A", target_component: "psu_switch", target_components: ["psu_switch"] }}
      onAction={vi.fn()} />);
    expect(document.querySelector("#pc").classList.contains("cond-A")).toBe(true);
    expect(document.querySelectorAll(".overlay-box").length).toBe(0);
  });

  it("B/C mark every target (all the screws of an any-order group) and never take the click", () => {
    const targets = ["side_screw_1", "side_screw_2", "side_screw_3", "side_screw_4"];
    // jsdom has no layout: give every SVG element a box so the overlay can be placed
    SVGElement.prototype.getBBox = () => ({ x: 0, y: 0, width: 10, height: 10 });
    render(<PcScene s={{ ...base, condition: "B", target_component: targets[0], target_components: targets }}
      onAction={vi.fn()} />);
    const boxes = [...document.querySelectorAll(".overlay-box")];
    expect(boxes.length).toBe(4);
    for (const b of boxes) expect(b.getAttribute("pointer-events")).toBe("none");
  });

  it("gives every part a plain-English accessible name", () => {
    render(<PcScene s={{ procedure: "pc_gpu", step_ids: ["s01"], step_id: "s01", last_completed_step_id: null, condition: "B" }}
      onAction={vi.fn()} />);
    expect(document.querySelector("g[data-component='pcie_latch']").getAttribute("aria-label"))
      .toBe("PCIe x16 Slot (Graphics Card Latch)");
  });
});
