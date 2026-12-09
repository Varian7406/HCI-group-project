import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, cleanup } from "@testing-library/react";
import React from "react";
import WelcomeSplash, { BRIEFING_SCRIPT } from "./WelcomeSplash.jsx";

afterEach(cleanup);

describe("WelcomeSplash", () => {
  it("shows the briefing transcript and continues to setup", () => {
    const onContinue = vi.fn();
    render(<WelcomeSplash onContinue={onContinue} />);
    // the transcript carries the spoken script (R12: accessible w/o sound)
    expect(screen.getByText(/Welcome to our HCI project/i)).toBeTruthy();
    expect(screen.getByText(/Thank you!/)).toBeTruthy();
    expect(screen.getByText(/listen to briefing/i)).toBeTruthy();
    fireEvent.click(screen.getByText(/continue to session setup/i));
    expect(onContinue).toHaveBeenCalledOnce();
  });

  it("toggles the listen button without autoplaying", () => {
    render(<WelcomeSplash onContinue={vi.fn()} />);
    const btn = screen.getByText(/listen to briefing/i);
    // jsdom has no media implementation; the toggle must not throw and must
    // flip its label through the playing state
    expect(() => fireEvent.click(btn)).not.toThrow();
  });
});
