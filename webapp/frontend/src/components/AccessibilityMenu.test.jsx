import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import React from "react";
import AccessibilityMenu from "./AccessibilityMenu.jsx";
import useA11y from "../hooks/useA11y.js";

function Harness() {
  const a11y = useA11y();
  const [open, setOpen] = React.useState(true);
  return <AccessibilityMenu open={open} onClose={() => setOpen(false)} a11y={a11y} />;
}

beforeEach(() => { localStorage.clear(); document.documentElement.className = ""; document.documentElement.style.fontSize = ""; });
afterEach(cleanup);

describe("Accessibility menu", () => {
  it("scales text to 100 / 125 / 150 % of the 17px base", () => {
    render(<Harness />);
    fireEvent.click(screen.getByLabelText(/^Large/));
    expect(document.documentElement.style.fontSize).toBe("21.25px");
    fireEvent.click(screen.getByLabelText(/Extra-Large/));
    expect(document.documentElement.style.fontSize).toBe("25.5px");
    fireEvent.click(screen.getByLabelText(/^Normal/));
    expect(document.documentElement.style.fontSize).toBe("17px");
  });

  it("toggles high contrast, reduced motion and colour-blind classes on <html>", () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("switch", { name: /high contrast/i }));
    expect(document.documentElement.classList.contains("hc")).toBe(true);
    fireEvent.click(screen.getByRole("switch", { name: /reduce motion/i }));
    expect(document.documentElement.classList.contains("reduce-motion")).toBe(true);
    const cb = screen.getByLabelText(/colour-blindness mode/i);
    expect([...cb.querySelectorAll("option")].slice(0, 3).map((o) => o.textContent))
      .toEqual(["None", "Red–green", "Blue–yellow"]);
    fireEvent.change(cb, { target: { value: "rg" } });
    expect(document.documentElement.classList.contains("cb-rg")).toBe(true);
    fireEvent.change(cb, { target: { value: "by" } });
    expect(document.documentElement.classList.contains("cb-rg")).toBe(false);
    expect(document.documentElement.classList.contains("cb-by")).toBe(true);
    fireEvent.change(cb, { target: { value: "" } });
    expect(document.documentElement.classList.contains("cb-by")).toBe(false);
  });

  it("has a subtitles switch and closes with Escape", () => {
    render(<Harness />);
    const subs = screen.getByRole("switch", { name: /subtitles/i });
    expect(subs.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(subs);
    expect(subs.getAttribute("aria-checked")).toBe("false");
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("persists the choices", () => {
    const { result } = renderHook(() => useA11y());
    act(() => { result.current.setFontPct(150); result.current.setHighContrast(true); });
    expect(localStorage.getItem("p11_font_scale")).toBe("150");
    expect(localStorage.getItem("p11_high_contrast")).toBe("1");
    const again = renderHook(() => useA11y());
    expect(again.result.current.fontPct).toBe(150);
    expect(again.result.current.highContrast).toBe(true);
  });
});
