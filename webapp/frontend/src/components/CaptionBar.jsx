/* Synchronized on-screen captions: shows what is being spoken for exactly as
 * long as it is being spoken (the speech engine's start/end events drive it),
 * plus the caption line for non-speech sounds. */
import { useEffect, useState } from "react";
import { onCaption } from "../lib/audio.js";

export default function CaptionBar({ enabled, extra }) {
  const [text, setText] = useState(null);
  useEffect(() => onCaption(setText), []);
  const shown = enabled ? text || (extra && extra.text) : null;
  if (!shown) return null;
  return (
    <div role="status" aria-live="polite" className="caption-bar">
      <span className="sr-only">Caption: </span>{shown}
    </div>
  );
}
