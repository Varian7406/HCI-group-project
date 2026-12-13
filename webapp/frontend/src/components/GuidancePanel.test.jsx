import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import React from "react";
import GuidancePanel from "./GuidancePanel.jsx";

afterEach(cleanup);

const manual = [
  { id: "a", instruction: "Press the front power button.", component_id: "power_button", expected_action: "press" },
  { id: "b", instruction: "Flip the PSU switch to O.", component_id: "psu_switch", expected_action: "toggle" },
  { id: "c", instruction: "Unplug the mains cable.", component_id: "mains_cable", expected_action: "disconnect" },
];
const base = {
  step_index: 1, total_steps: 3, instruction: "Flip the PSU switch to O.",
  explanation: "", secondary: { value: 0.2 }, component_labels: {},
};
const props = { feedback: null, hintReady: false, reviewed: null, onHint: vi.fn(), onDischarge: vi.fn() };

describe("GuidancePanel", () => {
  it("condition A shows the whole manual, current step emphasised, with a locator per step", () => {
    render(<GuidancePanel s={{ ...base, condition: "A", manual }} {...props} />);
    const list = screen.getByRole("list", { name: /all steps/i });
    const items = within(list).getAllByRole("listitem");
    expect(items).toHaveLength(3);
    expect(items[1].getAttribute("aria-current")).toBe("step");
    expect(items[0].getAttribute("aria-current")).toBeNull();
    expect(items[0].className).toMatch(/is-done/);
    for (const li of items) expect(within(li).getByRole("img").getAttribute("aria-label")).toMatch(/Locator diagram/);
  });

  it("any-order mode: ticks steps done ahead of the pointer and highlights every open step", () => {
    const s = {
      ...base, condition: "A", manual, step_index: 0,
      options: { screws_in_order: false, unordered_steps: true },
      done_step_ids: ["c"],              // the cable was unplugged first
      available_step_ids: ["a", "b"],
    };
    render(<GuidancePanel s={s} {...props} />);
    const items = within(screen.getByRole("list", { name: /all steps/i })).getAllByRole("listitem");
    expect(items[0].getAttribute("aria-current")).toBe("step");
    expect(items[1].getAttribute("aria-current")).toBe("step");
    expect(items[2].getAttribute("aria-current")).toBeNull();
    expect(items[2].className).toMatch(/is-done/);
    expect(screen.getByText(/can be done in any order/i)).toBeTruthy();
    expect(screen.getAllByText(/do next \(any order\)/i)).toHaveLength(2);
    expect(screen.getByText("1 / 3 done")).toBeTruthy();
  });

  it("scripted order: a single 'you are here' and the pointer counter", () => {
    render(<GuidancePanel s={{ ...base, condition: "A", manual }} {...props} />);
    expect(screen.getAllByText(/you are here/i)).toHaveLength(1);
    expect(screen.queryByText(/any order/i)).toBeNull();
    expect(screen.getByText("2 / 3")).toBeTruthy();
  });

  it("conditions B/C keep the single-step view and never show a manual", () => {
    render(<GuidancePanel s={{ ...base, condition: "B", manual: null }} {...props} />);
    expect(screen.queryByRole("list", { name: /all steps/i })).toBeNull();
    expect(screen.getByText("Flip the PSU switch to O.")).toBeTruthy();
  });

  it("condition C shows the explanation", () => {
    render(<GuidancePanel s={{ ...base, condition: "C", explanation: "Because it cuts mains power." }} {...props} />);
    expect(screen.getByText(/cuts mains power/)).toBeTruthy();
  });
});
