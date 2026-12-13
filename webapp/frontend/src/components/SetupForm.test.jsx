import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, cleanup } from "@testing-library/react";
import React from "react";
import SetupForm, { maskParticipantCode, normaliseParticipantCode } from "./SetupForm.jsx";

afterEach(cleanup);

const typeCode = (value) =>
  fireEvent.change(screen.getByLabelText(/participant code/i), { target: { value } });

describe("participant code mask", () => {
  it("only ever produces the shape PXX", () => {
    expect(maskParticipantCode("")).toBe("");
    expect(maskParticipantCode("p")).toBe("P");
    expect(maskParticipantCode("7")).toBe("P7");
    expect(maskParticipantCode("p07")).toBe("P07");
    expect(maskParticipantCode("P123")).toBe("P12");
    expect(maskParticipantCode("abc")).toBe("");
    expect(maskParticipantCode("  p 0 9 ")).toBe("P09");
    expect(maskParticipantCode("Q07")).toBe("P07");
    expect(maskParticipantCode(null)).toBe("");
  });

  it("pads a single digit and refuses unfinished codes", () => {
    expect(normaliseParticipantCode("P7")).toBe("P07");
    expect(normaliseParticipantCode("P07")).toBe("P07");
    expect(normaliseParticipantCode("P99")).toBe("P99");
    expect(normaliseParticipantCode("P")).toBeNull();
    expect(normaliseParticipantCode("")).toBeNull();
    expect(normaliseParticipantCode("P123")).toBeNull();
  });
});

describe("SetupForm: participant mode (default)", () => {
  it("has an OPEN participant code field (not a P01-P10 list), condition and procedure", () => {
    render(<SetupForm onStart={vi.fn()} error={null} />);
    const code = screen.getByLabelText(/participant code/i);
    expect(code.tagName).toBe("INPUT");
    expect(code.getAttribute("placeholder")).toBe("PXX");
    const cond = screen.getByLabelText(/^condition/i);
    expect([...cond.querySelectorAll("option")].map((o) => o.textContent)).toEqual([
      "A – Pictured manual", "B – Step overlay", "C – Overlay + explanation",
      "Assign automatically (balanced)",
    ]);
    const proc = screen.getByLabelText(/procedure/i);
    expect([...proc.querySelectorAll("option")].map((o) => o.textContent))
      .toEqual(["RAM", "GPU", "Case Fan", "Balanced Random"]);
    expect(screen.queryByText(/assigned automatically\./i)).toBeNull();
  });

  it("accepts any number, but only as P + two digits (P11, P42, P99 ...)", () => {
    const onStart = vi.fn();
    render(<SetupForm onStart={onStart} error={null} />);
    typeCode("p42");
    expect(screen.getByLabelText(/participant code/i).value).toBe("P42");
    typeCode("P137");
    expect(screen.getByLabelText(/participant code/i).value).toBe("P13");
    typeCode("x");
    expect(screen.getByLabelText(/participant code/i).value).toBe("");
    typeCode("P99");
    fireEvent.click(screen.getByText("Start Participant Run"));
    expect(onStart.mock.calls[0][0].participant_code).toBe("P99");
  });

  it("lets the participant pick the condition", () => {
    const onStart = vi.fn();
    render(<SetupForm onStart={onStart} error={null} />);
    typeCode("P09");
    fireEvent.change(screen.getByLabelText(/^condition/i), { target: { value: "C" } });
    fireEvent.change(screen.getByLabelText(/procedure/i), { target: { value: "pc_gpu" } });
    expect(screen.queryByText(/running as guest/i)).toBeNull();
    fireEvent.click(screen.getByText("Start Participant Run"));
    expect(onStart).toHaveBeenCalledWith({
      participant_code: "P09", condition: "C", procedure_id: "pc_gpu", is_practice: false,
      screws_in_order: false, unordered_steps: false,
    });
  });

  it("can still ask for balanced automatic assignment", () => {
    const onStart = vi.fn();
    render(<SetupForm onStart={onStart} error={null} />);
    fireEvent.change(screen.getByLabelText(/^condition/i), { target: { value: "auto" } });
    fireEvent.click(screen.getByText("Start Participant Run"));
    expect(onStart.mock.calls[0][0].condition).toBe("auto");
  });

  it("pads a single digit (P7 -> P07) on start", () => {
    const onStart = vi.fn();
    render(<SetupForm onStart={onStart} error={null} />);
    typeCode("7");
    fireEvent.click(screen.getByText("Start Participant Run"));
    expect(onStart.mock.calls[0][0].participant_code).toBe("P07");
  });

  it("refuses a half-typed code and says why, without starting", () => {
    const onStart = vi.fn();
    render(<SetupForm onStart={onStart} error={null} />);
    typeCode("P");
    fireEvent.click(screen.getByText("Start Participant Run"));
    expect(onStart).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toMatch(/P and two digits/i);
    typeCode("P0");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("runs as Guest / Practice when no code is entered", () => {
    const onStart = vi.fn();
    render(<SetupForm onStart={onStart} error={null} />);
    expect(screen.getByText("Running as Guest / Practice")).toBeTruthy();
    fireEvent.click(screen.getByText("Start Participant Run"));
    expect(onStart).toHaveBeenCalledWith({
      participant_code: "GUEST", condition: "A", procedure_id: "balanced_random", is_practice: true,
      screws_in_order: false, unordered_steps: false,
    });
  });

  it("shows the setup error when given", () => {
    render(<SetupForm onStart={vi.fn()} error="Could not start session." />);
    expect(screen.getByText("Could not start session.")).toBeTruthy();
  });
});

describe("SetupForm: order options", () => {
  it("screws-in-order is available for every condition and defaults to any order", () => {
    render(<SetupForm onStart={vi.fn()} error={null} />);
    const screws = screen.getByRole("switch", { name: /remove screws in order/i });
    expect(screws.getAttribute("aria-checked")).toBe("false");
    for (const c of ["A", "B", "C", "auto"]) {
      fireEvent.change(screen.getByLabelText(/^condition/i), { target: { value: c } });
      expect(screws.disabled).toBe(false);
    }
  });

  it("unordered steps is offered for condition A only", () => {
    render(<SetupForm onStart={vi.fn()} error={null} />);
    const steps = screen.getByRole("switch", { name: /allow steps in any order/i });
    expect(steps.disabled).toBe(false); // A is the default
    for (const c of ["B", "C", "auto"]) {
      fireEvent.change(screen.getByLabelText(/^condition/i), { target: { value: c } });
      expect(steps.disabled).toBe(true);
      expect(steps.getAttribute("aria-checked")).toBe("false");
    }
    expect(screen.getByText(/only available with condition A/i)).toBeTruthy();
  });

  it("sends both options, and never sends unordered steps for B or C", () => {
    const onStart = vi.fn();
    render(<SetupForm onStart={onStart} error={null} />);
    fireEvent.click(screen.getByRole("switch", { name: /remove screws in order/i }));
    fireEvent.click(screen.getByRole("switch", { name: /allow steps in any order/i }));
    fireEvent.click(screen.getByText("Start Participant Run"));
    expect(onStart.mock.calls[0][0]).toMatchObject({
      condition: "A", screws_in_order: true, unordered_steps: true,
    });

    // switch the condition away from A: the stored toggle must not leak through
    onStart.mockClear();
    fireEvent.change(screen.getByLabelText(/^condition/i), { target: { value: "B" } });
    fireEvent.click(screen.getByText("Start Participant Run"));
    expect(onStart.mock.calls[0][0]).toMatchObject({
      condition: "B", screws_in_order: true, unordered_steps: false,
    });
  });
});

describe("SetupForm: researcher mode", () => {
  it("has explicit condition A/B/C, practice toggle and a way back", () => {
    const onBack = vi.fn();
    render(<SetupForm mode="researcher" onStart={vi.fn()} onBack={onBack} error={null} />);
    const cond = screen.getByLabelText(/^condition/i);
    expect([...cond.querySelectorAll("option")].map((o) => o.textContent)).toEqual([
      "A – Pictured manual", "B – Step overlay", "C – Overlay + explanation",
    ]);
    expect(screen.getByRole("switch", { name: /practice mode/i }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("switch", { name: /remove screws in order/i })).toBeTruthy();
    expect(screen.getByRole("switch", { name: /allow steps in any order/i })).toBeTruthy();
    fireEvent.click(screen.getByText(/return to participant view/i));
    expect(onBack).toHaveBeenCalledOnce();
  });

  it("starts a session with the chosen fields", () => {
    const onStart = vi.fn();
    render(<SetupForm mode="researcher" onStart={onStart} error={null} />);
    fireEvent.change(screen.getByPlaceholderText("e.g. P07 — leave empty for guest mode"), { target: { value: "P09" } });
    fireEvent.change(screen.getByLabelText(/^condition/i), { target: { value: "C" } });
    fireEvent.change(screen.getByLabelText(/procedure/i), { target: { value: "pc_gpu" } });
    fireEvent.click(screen.getByRole("switch", { name: /practice mode/i }));
    fireEvent.click(screen.getByText("Start session"));
    expect(onStart).toHaveBeenCalledWith({
      participant_code: "P09", condition: "C", procedure_id: "pc_gpu", is_practice: false,
      screws_in_order: false, unordered_steps: false,
    });
  });

  it("sends the order options (unordered steps only with A)", () => {
    const onStart = vi.fn();
    render(<SetupForm mode="researcher" onStart={onStart} error={null} />);
    fireEvent.click(screen.getByRole("switch", { name: /remove screws in order/i }));
    fireEvent.click(screen.getByRole("switch", { name: /allow steps in any order/i }));
    fireEvent.click(screen.getByText("Start session"));
    expect(onStart.mock.calls[0][0]).toMatchObject({
      condition: "A", screws_in_order: true, unordered_steps: true,
    });
  });

  it("starts as guest when no code is entered", () => {
    const onStart = vi.fn();
    render(<SetupForm mode="researcher" onStart={onStart} error={null} />);
    fireEvent.click(screen.getByText("Start session"));
    expect(onStart).toHaveBeenCalledWith({
      participant_code: "GUEST", condition: "A", procedure_id: "pc_ram", is_practice: true,
      screws_in_order: false, unordered_steps: false,
    });
  });
});
