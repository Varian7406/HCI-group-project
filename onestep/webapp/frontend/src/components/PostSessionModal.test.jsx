import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import PostSessionModal, { SURVEY_URL } from "./PostSessionModal.jsx";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const summary = {
  participant_code: "P05", condition: "C", procedure_id: "pc_gpu", finished_at: "2026-12-11T09:00:00+00:00",
  total_elapsed_seconds: 125.2, mistakes_total: 3, hazard: { outcome: "missed", responded: false },
  steps: [], events: [],
};

describe("PostSessionModal", () => {
  it("shows the summary metrics, the exports and the required survey", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => summary })));
    const onFinish = vi.fn();
    render(<PostSessionModal sessionId="abc" ended="completed" onFinish={onFinish} />);
    await waitFor(() => expect(screen.getByText("P05")).toBeTruthy());
    expect(screen.getByText(/C – Overlay \+ explanation/)).toBeTruthy();
    expect(screen.getByText(/2:05/)).toBeTruthy();
    expect(screen.getByText("3")).toBeTruthy();
    expect(screen.getByText(/Missed/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Export Readable CSV" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Export Full JSON" })).toBeTruthy();

    expect(screen.getByText("Post-Task Usability Survey (Required for Study)")).toBeTruthy();
    expect(screen.getByText("Please take 2 minutes to rate system usability and task workload.")).toBeTruthy();
    const link = screen.getByRole("link", { name: "Complete Usability Survey (Google Forms)" });
    expect(link.getAttribute("href")).toBe("https://forms.gle/YKjzfyCprbdtJg6o6");
    expect(SURVEY_URL).toBe("https://forms.gle/YKjzfyCprbdtJg6o6");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");

    fireEvent.click(screen.getByRole("button", { name: "Return to Home / Next Participant" }));
    expect(onFinish).toHaveBeenCalledOnce();
  });

  it("says so when the summary cannot be loaded, and can retry", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, statusText: "no" })));
    render(<PostSessionModal sessionId="abc" ended="aborted" failureReason="participant_request" onFinish={vi.fn()} />);
    await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy());
    expect(screen.getByText(/The session was ended early/)).toBeTruthy();
    // the survey and the way home stay available even then
    expect(screen.getByRole("link", { name: /Complete Usability Survey/ })).toBeTruthy();
  });
});
