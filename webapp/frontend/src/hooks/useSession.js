/* Owns everything session-shaped: attach/restore, polling, the action_seq
 * counter, stale-response guarding, keyboard handling and feedback. The
 * server is authoritative; this hook never decides what is correct. */
import { useCallback, useEffect, useRef, useState } from "react";
import * as api from "../api.js";
import { beep, speak, cancelSpeech } from "../lib/audio.js";

const POLL_MS = 250;

/* Owns everything session-shaped: attach/restore, polling, the action_seq
 * counter, stale-response guarding, keyboard handling and feedback. The
 * server is authoritative; this hook never decides what is correct. */
export function useSession() {
  const [session, setSession] = useState(null); // {id, condition}
  const [state, setState] = useState(null); // latest server snapshot
  const [feedback, setFeedback] = useState(null); // {kind, text}
  const [hintReady, setHintReady] = useState(false);
  const [overlay, setOverlay] = useState(null); // highlighted component id
  const [reviewed, setReviewed] = useState(null);
  const [ended, setEnded] = useState(null); // "completed" | "aborted"
  const [setupError, setSetupError] = useState(null);
  const [restoreNotice, setRestoreNotice] = useState(null);

  const sidRef = useRef(null);
  const condRef = useRef(null);
  const actionSeq = useRef(0);
  const lastSeq = useRef(-1);
  const lastStepIndex = useRef(-1);
  const flashTimer = useRef(null);

  /* ---- render one snapshot (from poll or from an action response) ---- */
  const render = useCallback((s) => {
    if (!s || s.seq < lastSeq.current) return; // stale: never overwrite newer state
    lastSeq.current = s.seq;

    if (s.completed || s.aborted) {
      setEnded(s.completed ? "completed" : "aborted");
      try { sessionStorage.removeItem("p11_sid"); } catch (e) { /* private mode */ }
    }
    setState(s);
  }, []);

  /* new-step side effects (chime, voice, reset feedback) */
  useEffect(() => {
    if (!state || ended) return;
    if (state.step_index !== lastStepIndex.current) {
      if (lastStepIndex.current >= 0) beep("ok");
      speak(state.condition, state.instruction, state.target_label);
      lastStepIndex.current = state.step_index;
      setFeedback(null);
      setHintReady(false);
      setOverlay(state.target_component || null);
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
        api.sendPause(sidRef.current).then((d) => render(d.state)).catch(() => {});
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
    actionSeq.current = 0;
    lastSeq.current = -1;
    lastStepIndex.current = -1;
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
    try {
      const data = await api.startSession(fields);
      attach(data.session_id, data.state);
    } catch (e) {
      setSetupError(e.message || "Could not start session.");
    }
  }, [attach]);

  /* ---- actions ---- */
  const submitAction = useCallback(async (componentId, el) => {
    if (!sidRef.current) return;
    let x = 0.5, y = 0.5;
    if (el && el.getBBox) {
      const b = el.getBBox();
      x = (b.x + b.width / 2) / 800;
      y = (b.y + b.height / 2) / 680;
    }
    try {
      const data = await api.sendAction(sidRef.current, {
        component_id: componentId,
        action_seq: ++actionSeq.current,
        x_source: Math.round(x * 1000) / 1000,
        y_source: Math.round(y * 1000) / 1000,
      });
      const out = data.outcome;
      if (out === "accepted") {
        setFeedback({ kind: "ok", text: "Correct." });
      } else if (out === "rejected") {
        beep("error");
        setFeedback({
          kind: "error",
          text: "Not this part. The step asks: " + (data.state ? data.state.instruction : "check the instruction."),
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

  const pause = useCallback(async () => {
    if (!sidRef.current) return;
    try { const d = await api.sendPause(sidRef.current); render(d.state); } catch (e) {}
  }, [render]);

  const resume = useCallback(async () => {
    if (!sidRef.current) return;
    try { const d = await api.sendResume(sidRef.current); render(d.state); } catch (e) {}
  }, [render]);

  const review = useCallback(async () => {
    if (!sidRef.current) return;
    try {
      const d = await api.sendReview(sidRef.current);
      if (d.reviewed_instruction) setReviewed(d.reviewed_instruction);
    } catch (e) { /* optional help */ }
  }, []);

  const hint = useCallback(async () => {
    if (!sidRef.current) return;
    try {
      const d = await api.sendHint(sidRef.current);
      const h = d.hint;
      setHintReady(false);
      setFeedback({ kind: "recover", text: "Remember: " + h.instruction });
      speak(condRef.current, h.instruction, h.target_label);
      if (h.target_component) {
        setOverlay(h.target_component);
        clearTimeout(flashTimer.current);
        flashTimer.current = setTimeout(poll, 2500); // resync overlay
      }
    } catch (e) { /* hint is optional help; never block the task */ }
  }, [poll]);

  const abort = useCallback(async () => {
    if (!sidRef.current) return;
    try { await api.sendAbort(sidRef.current); } catch (e) {}
    try { sessionStorage.removeItem("p11_sid"); } catch (e) {}
    cancelSpeech();
    window.location.reload();
  }, []);

  const finish = useCallback(() => {
    cancelSpeech();
    window.location.reload();
  }, []);

  /* ---- global keys ---- */
  useEffect(() => {
    const onKey = (e) => {
      if (!sidRef.current || ended) return;
      if (e.key === "Escape") {
        pause();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [pause, ended]);

  const replayVoice = useCallback(() => {
    if (state) speak(state.condition, state.instruction, state.target_label);
  }, [state]);

  return {
    session, state, feedback, hintReady, overlay, reviewed, ended, setupError,
    restoreNotice,
    start, submitAction, pause, resume, review, hint, replayVoice, abort, finish,
  };
}
