/* Component locator: a small chassis sketch with the step's part marked, so
 * the pictured manual shows WHERE in the case to look. Static inline SVG
 * (same coordinate space as the 2D schematic), so there is no asset to load. */
import { BOARD, LOCATIONS, describeLocation } from "../lib/labels.js";
import { labelFor } from "../lib/labels.js";

export default function LocatorDiagram({ id, labels, className = "" }) {
  const b = LOCATIONS[id];
  if (!b) return null;
  const isPanel = id === "side_panel";
  // tiny parts get a minimum marker size so the diagram stays readable
  const pad = 18;
  const mx = b[0] - pad, my = b[1] - pad, mw = b[2] + pad * 2, mh = b[3] + pad * 2;
  const alt = `Locator diagram: the ${labelFor(id, labels)} is at ${describeLocation(id)}.`;
  return (
    <svg viewBox="0 0 800 680" role="img" aria-label={alt} className={"locator " + className}>
      <rect x="10" y="10" width="780" height="660" rx="22" fill="#f1f6fc" stroke="#9db8d6" strokeWidth="10" />
      <rect x={BOARD[0]} y={BOARD[1]} width={BOARD[2]} height={BOARD[3]} rx="14" fill="#dbeafe" stroke="#93c5fd" strokeWidth="6" />
      {Object.entries(LOCATIONS).map(([k, r]) =>
        k === id || k === "side_panel" ? null : (
          <rect key={k} x={r[0]} y={r[1]} width={r[2]} height={r[3]} rx="6" fill="#c3d4e8" opacity="0.8" />
        ))}
      {isPanel ? (
        <rect x="10" y="10" width="780" height="660" rx="22" fill="#2f6fed" fillOpacity="0.14" stroke="#1c4ed8" strokeWidth="22" />
      ) : (
        <>
          <rect x={b[0]} y={b[1]} width={b[2]} height={b[3]} rx="6" fill="#1c4ed8" />
          <rect x={mx} y={my} width={mw} height={mh} rx="16" fill="none" stroke="#e11d48" strokeWidth="14" />
        </>
      )}
    </svg>
  );
}
