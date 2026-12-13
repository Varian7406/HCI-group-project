/* API client. The server (and behind it project11.controller) is
 * authoritative for all experiment state; this file only carries messages. */

export async function startSession(fields) {
  const res = await fetch("/api/session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(fields),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || res.statusText);
  }
  return res.json();
}

export async function getState(sid) {
  const res = await fetch(`/api/session/${sid}/state`);
  if (!res.ok) throw new Error(res.statusText);
  return res.json();
}

async function post(sid, path, body) {
  const res = await fetch(`/api/session/${sid}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || res.statusText);
  }
  return res.json();
}

export const sendAction = (sid, payload) => post(sid, "/action", payload);
export const sendDischarge = (sid, via = "space") => post(sid, "/discharge", { via });
export const sendEvent = (sid, event_type, component_id = "", outcome = "") =>
  post(sid, "/event", { event_type, component_id, outcome });
export const sendPause = (sid) => post(sid, "/pause");
export const sendResume = (sid) => post(sid, "/resume");
export const sendReview = (sid) => post(sid, "/review");
export const sendHint = (sid) => post(sid, "/hint");
export const sendAbort = (sid) => post(sid, "/abort");

export async function getSummary(sid) {
  const res = await fetch(`/api/session/${sid}/summary`);
  if (!res.ok) throw new Error(res.statusText);
  return res.json();
}
