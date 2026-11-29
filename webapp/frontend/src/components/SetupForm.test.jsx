import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, cleanup } from "@testing-library/react";
import React from "react";
import SetupForm from "./SetupForm.jsx";

afterEach(cleanup);

describe("SetupForm", () => {
  it("starts a session with the chosen fields", () => {
    const onStart = vi.fn();
    render(<SetupForm onStart={onStart} error={null} />);
    fireEvent.change(
      screen.getByPlaceholderText("e.g. P07 — leave empty for guest mode"),
      { target: { value: "P09" } },
    );
    const selects = screen.getAllByRole("combobox");
    fireEvent.change(selects[0], { target: { value: "C" } });
    fireEvent.change(selects[1], { target: { value: "pc_gpu" } });
    fireEvent.click(screen.getByText("Start session"));
    expect(onStart).toHaveBeenCalledWith({
      participant_code: "P09",
      condition: "C",
      procedure_id: "pc_gpu",
      is_practice: true,
    });
  });

  it("starts as guest when no code is entered", () => {
    const onStart = vi.fn();
    render(<SetupForm onStart={onStart} error={null} />);
    expect(screen.getByText(/run as/i)).toBeTruthy();
    fireEvent.click(screen.getByText("Start session"));
    expect(onStart).toHaveBeenCalledWith({
      participant_code: "GUEST",
      condition: "A",
      procedure_id: "pc_ram",
      is_practice: true,
    });
  });

  it("shows the setup error when given", () => {
    render(<SetupForm onStart={vi.fn()} error="Could not start session." />);
    expect(screen.getByText("Could not start session.")).toBeTruthy();
  });
});
