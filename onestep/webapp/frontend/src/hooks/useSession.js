/* Owns everything session-shaped: attach/restore, polling, the action_seq
 * counter, stale-response guarding, keyboard handling and feedback. The
 * server is authoritative; this hook never decides what is correct.  *
 * The session hook: polls the server, sends clicks, handles keys. If you
 * are looking for experiment logic, it is in Python; this file is the
 * telephone.
*/
import { useCallback, useEffect, useRef, useState } from "react";
import * as api from "../api.js";
import { beep, speak, cancelSpeech } from "../lib/audio.js";
import { wrongPartMessage } from "../lib/labels.js";

const POLL_MS = 250;

/* Owns everything session-shaped: attach/restore, polling, the action_seq
 * counter, stale-response guarding, keyboard handling and feedback. The
 * server is authoritative; this hook never decides what is correct. */
export function useSession() {
  const [session, setSession] = useState(null); // {id, condition}
  const [state, setState] = useState(null); // latest server snapshot
  const [feedback, setFeedback] = useState(null); // {kind, text}
  const [hintReady, setHintReady] = useState(false);
  // Review result: {text, number, stepId} for the step before the current one,
  // {first: true} on the very first step; null when nothing is being reviewed.
  const [reviewed, setReviewed] = useState(null);
  const [ended, setEnded] = useState(null); // "completed" | "aborted"
  const [sound, setSound] = useState(null); // caption for the latest sound
  const [setupError, setSetupError] = useState(null);
  const [restoreNotice, setRestoreNotice] = useState(null);

  const sidRef = useRef(null);
  const condRef = useRef(null);
  const stateRef = useRef(null);
  const actionSeq = useRef(0);
  const lastSeq = useRef(-1);
  const lastStepIndex = useRef(-1);
  const hazardActive = useRef(false);
  const lastIncidents = useRef(0);
  const hazardWindowMs = useRef(6000);
  const soundTimer = useRef(null);
  // The fields the session was started with, so Restart can begin again with
  // exactly the same participant, condition, procedure and order options.
  const startFields = useRef(null);

  /* Every sound also exists as a caption (accessibility feedback item):
   * beep for the ears, a short-lived caption line for everyone else. */
  const cue = useCallback((kind, text) => {
    beep(kind);
    setSound({ kind, text });
    clearTimeout(soundTimer.current);
    soundTimer.current = setTimeout(() => setSound(null), 3500);
  }, []);

  /* ---- render one snapshot (from poll or from an action response) ---- */
  const render = useCallback((s) => {
    if (!s || s.seq < lastSeq.current) return; // stale: never overwrite newer state
    lastSeq.current = s.seq;

    if (s.hazard) {
      if (!hazardActive.current) {
        cue("hazard", "Alarm — static hazard! Ground yourself now (Space or the wrist strap).");
        hazardWindowMs.current = s.hazard.remaining_ms || 6000;
      }
      hazardActive.current = true;
    } else {
      hazardActive.current = false;
    }

    // A full charge left unanswered is an ESD incident: it never stops the
    // session, but the participant is told (sound + caption) that it was logged.
    const incidents = (s.secondary && s.secondary.incidents) || 0;
    if (incidents > lastIncidents.current) {
      cue("error", "Buzz — ESD incident logged. The meter restarted and the task carries on. Ground yourself (Space) before it fills.");
    }
    lastIncidents.current = incidents;

    if (s.completed || s.aborted) {
      setEnded(s.completed ? "completed" : "aborted");
      try { sessionStorage.removeItem("p11_sid"); } catch (e) { /* private mode */ }
    }
    stateRef.current = s;
    setState(s);
  }, []);

  /* new-step side effects (chime, voice, reset feedback) */
  useEffect(() => {
    if (!state || ended) return;
    if (state.step_index !== lastStepIndex.current) {
      if (lastStepIndex.current >= 0) cue("ok", "Chime — step complete.");
      speak(state.condition, state.instruction);
      lastStepIndex.current = state.step_index;
      setFeedback(null);
      setHintReady(false);
      setReviewed(null);        // a review is about THAT step; it ends with it
    }
  }, [state, ended]);

  /* ---- polling ---- */
  const poll = useCallback(async () => {
    if (!sidRef.current) return;
    try {
      const res = await fetch(`/api/session/${sidRef.current}/state`);
      if (res.ok) render(await res.json());
    } catch (e) { /* transient; next poll retries. State GETs are safe. */ }
  }, [render]);

  useEffect(() => {
    if (!session || ended) return;
    const t = setInterval(poll, POLL_MS);
    return () => clearInterval(t);
  }, [session, ended, poll]);

  /* pause the moment the tab hides: a hidden tab makes timing data meaningless */
  useEffect(() => {
    const onVis = () => {
      if (document.hidden && sidRef.current && !ended) {
        api.sendPause(sidRef.current).then((d) => render(d.state)).catch(() => { });
      }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [render, ended]);

  /* ---- attach / restore ---- */
  const attach = useCallback((sid, s) => {
    sidRef.current = sid;
    condRef.current = s.condition;
    try { sessionStorage.setItem("p11_sid", sid); } catch (e) { /* private mode */ }
    // Resume from the server's high-water mark: a re-attach after a refresh
    // must not restart at 0 (stale numbers are refused with 409).
    actionSeq.current = Number(s.action_seq) || 0;
    lastSeq.current = -1;
    lastStepIndex.current = -1;
    hazardActive.current = false;
    lastIncidents.current = (s.secondary && s.secondary.incidents) || 0; // no cue for old ones
    setSession({ id: sid, condition: s.condition });
    setEnded(null);
    setReviewed(null);
    setFeedback(null);
    setHintReady(false);
    render(s);
  }, [render]);

  /* A refresh must NOT silently create a new session: re-attach instead.
   * If the stored session id no longer resolves (server restarted, session
   * finished), say so plainly instead of failing silently. */
  useEffect(() => {
    (async () => {
      let sid = null;
      try { sid = sessionStorage.getItem("p11_sid"); } catch (e) { return; }
      if (!sid) return;
      try {
        const s = await api.getState(sid);
        if (s.completed || s.aborted) {
          sessionStorage.removeItem("p11_sid");
          return;
        }
        attach(sid, s);
      } catch (e) {
        setRestoreNotice(
          "Your previous session could not be restored (the server may have restarted). " +
          "Start a new session below; the old one is unaffected on disk.",
        );
      }
    })();
  }, [attach]);

  const start = useCallback(async (fields) => {
    setSetupError(null);
    startFields.current = fields;
    try {
      const data = await api.startSession(fields);
      attach(data.session_id, data.state);
    } catch (e) {
      setSetupError(e.message || "Could not start session.");
    }
  }, [attach]);

  /* ---- actions ---- */
  const submitAction = useCallback(async (componentId, el, coords) => {
    if (!sidRef.current) return;
    // Paused = frozen: nothing may be clicked (the server refuses too).
    if (stateRef.current && stateRef.current.paused) return;
    let x = 0.5, y = 0.5;
    if (coords) {
      // 3D scene: normalized coordinates straight from the pointer event
      x = coords.x;
      y = coords.y;
    } else if (el && el.getBBox) {
      const b = el.getBBox();
      x = (b.x + b.width / 2) / 800;
      y = (b.y + b.height / 2) / 680;
    }
    // Case-fastener clicks (ported mechanic): a click on a fastener that is
    // NOT the current step's target is a free interaction, never a step
    // action.  Which way it should go comes from the cycle state: after the
    // panel is back on the screws go IN; before that (panel-off step, where
    // procedures make them free interactions) they come OUT.
    const st = stateRef.current;
    const cyc = st && st.fastener_cycle;
    const isFastener = !!(cyc && (cyc.fasteners || []).includes(componentId));
    const fastener_action = isFastener
      ? (cyc.panel_reinstalled ? "install" : "remove")
      : "";
    try {
      const data = await api.sendAction(sidRef.current, {
        component_id: componentId,
        action_seq: ++actionSeq.current,
        x_source: Math.round(x * 1000) / 1000,
        y_source: Math.round(y * 1000) / 1000,
        fastener_action,
      });
      const out = data.outcome;
      if (out === "accepted") {
        setFeedback({
          kind: "ok",
          text: fastener_action === "install" ? "Screw secured." : "Correct.",
        });
      } else if (out === "rejected") {
        cue("error", "Buzz — that is not part of this step.");
        setFeedback({
          kind: "error",
          // Non-punitive: say what was touched and what to look for.
          text: wrongPartMessage(
            componentId,
            ((st && st.steps) || [])[st ? st.step_index : 0]?.component_id,
            st && st.component_labels,
          ),
        });
        if (data.state && data.state.hint_ready) setHintReady(true);
      } else {
        setFeedback(null);
      }
      render(data.state);
    } catch (e) {
      // Never blind-retry a state-changing POST: show it and resync from state.
      setFeedback({ kind: "error", text: "Connection problem — state reloaded, action not repeated." });
      poll();
    }
  }, [poll, render]);

  const discharge = useCallback(async (via = "space") => {
    if (!sidRef.current) return;
    if (stateRef.current && stateRef.current.paused) return;
    try {
      const d = await api.sendDischarge(sidRef.current, via === "wrist_strap" ? "wrist_strap" : "space");
      render(d.state);
      if (d.outcome === "accepted") cue("ok", "Chime — grounded.");
      return d.outcome;
    } catch (e) { /* presentation only */ }
  }, [render]);

  const pause = useCallback(async () => {
    if (!sidRef.current) return;
    try { const d = await api.sendPause(sidRef.current); render(d.state); } catch (e) { }
  }, [render]);

  const resume = useCallback(async () => {
    if (!sidRef.current) return;
    try { const d = await api.sendResume(sidRef.current); render(d.state); } catch (e) { }
  }, [render]);

  /* Review: show the previous step's instruction in a callout (never moves
   * the step or the PC).  On the first step there is nothing before it, and
   * the callout says so instead of silently doing nothing. */
  const review = useCallback(async () => {
    if (!sidRef.current) return;
    if (stateRef.current && stateRef.current.paused) return;
    try {
      const d = await api.sendReview(sidRef.current);
      if (d.reviewed_instruction) {
        const ids = (stateRef.current && stateRef.current.step_ids) || [];
        setReviewed({
          text: d.reviewed_instruction,
          stepId: d.reviewed_step_id,
          number: ids.indexOf(d.reviewed_step_id) + 1,
        });
        speak(condRef.current, d.reviewed_instruction);
      } else {
        setReviewed({ first: true });
      }
    } catch (e) { /* optional help */ }
  }, []);
  const closeReview = useCallback(() => setReviewed(null), []);

  const hint = useCallback(async () => {
    if (!sidRef.current) return;
    try {
      const d = await api.sendHint(sidRef.current);
      const h = d.hint;
      setHintReady(false);
      setFeedback({ kind: "recover", text: "Remember: " + h.instruction });
      speak(condRef.current, h.instruction);
    } catch (e) { /* hint is optional help; never block the task */ }
  }, []);

  /* Message line for things only the interface knows (missing tool, tool
   * equipped); `kind` is ok | error | recover, like the server feedback. */
  const notify = useCallback((kind, text) => setFeedback({ kind, text }), []);

  /* Interface events (tool picked, view switched) go into the study log. */
  const logEvent = useCallback((type, componentId = "", outcome = "") => {
    if (!sidRef.current) return;
    api.sendEvent(sidRef.current, type, componentId, outcome).catch(() => { });
  }, []);

  const abort = useCallback(async () => {
    if (!sidRef.current) return;
    try { await api.sendAbort(sidRef.current); } catch (e) { }
    try { sessionStorage.removeItem("p11_sid"); } catch (e) { }
    cancelSpeech();
    window.location.reload();
  }, []);

  /* Start the same procedure again from step 1 with the same settings.  The
   * current attempt is ended as a normal abort (its rows stay in the log and
   * the summaries), the new one is a fresh session with its own id. */
  const restart = useCallback(async () => {
    const old = sidRef.current;
    const fields = startFields.current;
    const cur = stateRef.current;
    if (!old || !fields) return;
    sidRef.current = null;          // stop polling the old session
    cancelSpeech();
    try { await api.sendAbort(old); } catch (e) { /* already ended */ }
    // never "auto": keep the condition and procedure this attempt actually had
    await start({
      ...fields,
      condition: (cur && cur.condition) || fields.condition,
      procedure_id: (cur && cur.procedure) || fields.procedure_id,
    });
  }, [start]);

  /* Back to the welcome screen for the next participant. */
  const finish = useCallback(() => {
    cancelSpeech();
    try { sessionStorage.removeItem("p11_sid"); } catch (e) { }
    window.location.reload();
  }, []);

  /* ---- global keys ---- */
  useEffect(() => {
    const onKey = (e) => {
      if (!sidRef.current || ended) return;
      if (e.code === "Space") {
        // Scoped: with a button, input, select, textarea, or a scene component
        // focused, Space keeps its normal meaning there.
        const t = e.target;
        const tag = t && t.tagName;
        if (tag === "BUTTON" || tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
        if (t && t.closest && t.closest(".comp")) return;
        e.preventDefault();
        discharge();
      } else if ((e.key === "p" || e.key === "P") && !e.ctrlKey && !e.metaKey && !e.altKey) {
        // P toggles pause / resume. Typing in a field keeps its letters.
        const tag = e.target && e.target.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
        if (e.repeat) return;
        e.preventDefault();
        if (stateRef.current && stateRef.current.paused) resume(); else pause();
      } else if (e.key === "Escape" && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) {
        // Esc pauses / resumes exactly like P - EXCEPT when it is closing
        // something: the accessibility drawer dismisses itself on Esc, and a
        // <select> uses Esc to close its list.
        const tag = e.target && e.target.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
        if (document.querySelector(".a11y-drawer")) return;
        if (e.repeat || e.defaultPrevented) return;
        e.preventDefault();
        if (stateRef.current && stateRef.current.paused) resume(); else pause();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [discharge, pause, resume, ended]);

  return {
    session, state, feedback, hintReady, reviewed, ended, setupError,
    restoreNotice, sound, notify, logEvent, cue,
    sessionId: session && session.id,
    hazardWindowMs: hazardWindowMs.current,
    start, submitAction, discharge, pause, resume, review, closeReview, hint, abort,
    restart, finish,
  };
}
