import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, cleanup } from "@testing-library/react";
import React from "react";
import WelcomeSplash from "./WelcomeSplash.jsx";

afterEach(cleanup);

describe("WelcomeSplash", () => {
  it("hides the transcript until View Transcript is pressed, then continues", () => {
    const onContinue = vi.fn();
    render(<WelcomeSplash onContinue={onContinue} />);
    expect(screen.queryByText(/Welcome to our HCI project/i)).toBeNull();   // collapsed by default
    const toggle = screen.getByRole("button", { name: /view transcript/i });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(toggle);
    expect(screen.getByText(/Welcome to our HCI project/i)).toBeTruthy();   // R12: readable without sound
    expect(screen.getByText(/Thank you!/)).toBeTruthy();
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(screen.getByText(/continue to session setup/i));
    expect(onContinue).toHaveBeenCalledOnce();
  });

  it("toggles the listen button without autoplaying", () => {
    render(<WelcomeSplash onContinue={vi.fn()} />);
    const btn = screen.getByText(/listen to briefing/i);
    expect(() => fireEvent.click(btn)).not.toThrow();
  });

  it("disables the briefing audio when speech is muted and says why", () => {
    const onToggle = vi.fn();
    render(<WelcomeSplash onContinue={vi.fn()} speech={false} onToggleSpeech={onToggle} />);
    expect(screen.getByRole("button", { name: /listen to briefing/i }).disabled).toBe(true);
    expect(screen.getByText(/speech is muted/i)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /speech guidance: muted/i }));
    expect(onToggle).toHaveBeenCalledOnce();
  });

  it("offers Researcher Setup at the bottom, below the Controls link", () => {
    const onResearcher = vi.fn();
    render(<WelcomeSplash onContinue={vi.fn()} onResearcher={onResearcher} />);
    const controls = screen.getByRole("button", { name: /^controls$/i });
    const link = screen.getByRole("button", { name: /enter researcher setup/i });
    expect(controls.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(link);
    expect(onResearcher).toHaveBeenCalledOnce();
  });
});
