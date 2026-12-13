import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import React from "react";
import PcScene from "./PcScene.jsx";

const STEP_IDS = ["s01","s02","s03","s04","s05","s06","s07","s08","s09","s10","s11","s12"];

function st(partial = {}) {
  return {
    procedure: "pc_ram",
    step_ids: STEP_IDS,
    step_id: "s01",
    last_completed_step_id: null,
    ...partial,
  };
}

afterEach(cleanup);

describe("PcScene", () => {
  it("renders the interactive components", () => {
    render(<PcScene s={st()} overlayTarget={null} onAction={vi.fn()} />);
    for (const id of ["psu_switch", "side_panel", "dimm_a2", "cpu_cooler"]) {
      expect(document.querySelector(`g[data-component='${id}']`)).toBeTruthy();
    }
  });

  it("blocks interior components while the case is shut but not the rear cutout", () => {
    render(<PcScene s={st()} overlayTarget={null} onAction={vi.fn()} />);
    const style = (id) =>
      document.querySelector(`g[data-component='${id}']`).style.pointerEvents;
    expect(style("psu_switch")).toBe(""); // reachable through the cutout
    expect(style("side_panel")).toBe("");
    expect(style("dimm_a2")).toBe("none");
    expect(style("cpu_cooler")).toBe("none");
  });

  it("unblocks everything once the panel is off", () => {
    render(
      <PcScene
        s={st({ step_id: "s07", last_completed_step_id: "s06" })}
        overlayTarget={null}
        onAction={vi.fn()}
      />,
    );
    expect(
      document.querySelector("g[data-component='dimm_a2']").style.pointerEvents,
    ).toBe("");
  });

  it("marks the PSU off and the panel removed at the right steps", () => {
    render(
      <PcScene
        s={st({ step_id: "s07", last_completed_step_id: "s06" })}
        overlayTarget={null}
        onAction={vi.fn()}
      />,
    );
    expect(document.querySelector("#pc").classList.contains("psu-off")).toBe(true);
    expect(document.querySelector("#case-panel").classList.contains("is-removed")).toBe(true);
    for (let k = 1; k <= 4; k++) {
      expect(
        document.querySelector(`g[data-component='side_screw_${k}']`).classList.contains("is-removed"),
      ).toBe(true);
    }
  });

  it("forwards clicks with the component id", () => {
    const onAction = vi.fn();
    render(<PcScene s={st()} overlayTarget={null} onAction={onAction} />);
    document.querySelector("g[data-component='psu_switch']").dispatchEvent(
      new MouseEvent("click", { bubbles: true }),
    );
    expect(onAction).toHaveBeenCalledWith("psu_switch", expect.any(SVGGElement));
  });
});
