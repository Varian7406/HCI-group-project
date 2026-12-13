/* Tool bar and view controls that float over the 3D pane.
 *
 * These surfaces are deliberately NOT translucent and use no backdrop
 * blur: a blurred panel painted above the WebGL canvas composited as a
 * flat grey rectangle in several browsers (the "tool menu does not
 * appear" bug), so the panel is an opaque card on its own stacking layer
 * with the text in normal flow.
 */
import { useEffect, useState } from "react";

function HandIcon({ active }) {
    const stroke = active ? "#0b1220" : "currentColor";
    return (
        <svg viewBox="0 0 64 64" aria-hidden="true" className="h-6 w-6">
            <path
                d="M19 31V13a4 4 0 0 1 8 0v15-19a4 4 0 0 1 8 0v19-16a4 4 0 0 1 8 0v19-11a4 4 0 0 1 8 0v20c0 12-8 19-20 19h-2c-7 0-12-3-16-9L9 39a4.5 4.5 0 0 1 7-5l7 7"
                fill={active ? "#c98a5b" : "none"}
                stroke={active ? "#7c4a2c" : stroke}
                strokeWidth="2.6"
                strokeLinejoin="round"
            />
        </svg>
    );
}

function ScrewdriverIcon({ active }) {
    const outline = active ? "#0b1220" : "currentColor";
    return (
        <svg viewBox="0 0 64 64" aria-hidden="true" className="h-6 w-6">
            <path d="M42 7l15 15-7 7-15-15z" fill={active ? "#cbd5e1" : "none"} stroke={outline} strokeWidth="2.4" />
            <path d="M35 14l-6 6 15 15 6-6z" fill={active ? "#94a3b8" : "none"} stroke={outline} strokeWidth="2.4" />
            <path d="M44 35L23 56a7 7 0 0 1-10-10l21-21z" fill={active ? "#f59e0b" : "none"} stroke={active ? "#92400e" : outline} strokeWidth="2.4" />
            <path d="M13 46l5 5" stroke={active ? "#fff7ed" : outline} strokeWidth="3" strokeLinecap="round" />
        </svg>
    );
}


function StrapIcon({ active }) {
    const c = active ? "#0b1220" : "currentColor";
    return (
        <svg viewBox="0 0 64 64" aria-hidden="true" className="h-6 w-6">
            <ellipse cx="32" cy="34" rx="20" ry="13" fill="none" stroke={c} strokeWidth="3" />
            <rect x="22" y="22" width="20" height="10" rx="3" fill={active ? "#38bdf8" : "none"} stroke={c} strokeWidth="2.6" />
            <path d="M42 27c10-8 14-2 10 8s-14 16-26 17" fill="none" stroke={c} strokeWidth="2.6" strokeLinecap="round" />
            <circle cx="24" cy="52" r="3" fill={c} />
        </svg>
    );
}

/* tool id -> label, one-line hint, how it behaves */
export const TOOLS = [
    { id: "hands", label: "Hands", hint: "Lift and seat parts", Icon: HandIcon, kind: "equip" },
    { id: "strap", label: "Wrist strap", hint: "Click to discharge static", Icon: StrapIcon, kind: "action" },
    { id: "screwdriver", label: "Screwdriver", hint: "Needed for every screw", Icon: ScrewdriverIcon, kind: "equip" },
];

const PANEL = {
    position: "relative",
    flexShrink: 0,
    margin: "0.5rem 0.75rem 0.75rem",
    alignSelf: "flex-start",
    maxWidth: "calc(100% - 1.5rem)",
    zIndex: 30,
    display: "flex",
    flexWrap: "wrap",
    alignItems: "stretch",
    gap: "0.4rem",
    padding: "0.4rem",
    borderRadius: "1rem",
    background: "var(--tb-bg, #0f1c2e)",
    border: "1px solid var(--tb-border, rgba(255,255,255,0.14))",
    boxShadow: "0 2px 6px rgba(9,20,35,.28), 0 22px 46px -18px rgba(9,20,35,.6)",
};

/* Equippable tools (hands, screwdriver) are radio-like; thermal paste and
 * tweezers were removed: nothing in these procedures needs them.
 * the wrist strap is an ACTION: clicking it discharges static at once. */
export default function ToolPanel({ tool, onSelect, onStrap }) {
    const [grounded, setGrounded] = useState(false);
    useEffect(() => {
        if (!grounded) return undefined;
        const t = setTimeout(() => setGrounded(false), 1600);
        return () => clearTimeout(t);
    }, [grounded]);
    const current = TOOLS.find((t) => t.id === tool);

    return (
        <div style={PANEL} role="toolbar" aria-label="Toolbox" className="toolbox">
            <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", paddingRight: "0.25rem" }}>
                <span style={{ fontSize: "0.66rem", fontWeight: 800, letterSpacing: "0.16em", textTransform: "uppercase", color: "var(--tb-label, #9fb6d4)" }}>
                    Toolbox
                </span>
                <span role="status" className="sr-only">
                    {grounded ? "Discharged: 0%" : current ? `Using: ${current.label}` : ""}
                </span>
            </div>

            {TOOLS.map(({ id, label, hint, Icon, kind }) => {
                const active = kind === "equip" && tool === id;
                return (
                    <button
                        key={id}
                        type="button"
                        data-tool={id}
                        title={hint}
                        onClick={() => {
                            if (kind === "action") { onStrap(); setGrounded(true); } else onSelect(id);
                        }}
                        aria-pressed={kind === "equip" ? active : undefined}
                        aria-label={`${label}. ${hint}`}
                        style={{
                            display: "flex",
                            flexDirection: "column",
                            alignItems: "center",
                            gap: "0.15rem",
                            minWidth: "3.9rem",
                            padding: "0.3rem 0.4rem 0.3rem",
                            borderRadius: "0.75rem",
                            border: active ? "2px solid #7cb2ff" : "1px solid var(--tb-btn-border, rgba(255,255,255,0.16))",
                            background: active ? "#e8f1ff" : "var(--tb-btn, #1a2b43)",
                            color: active ? "#0b1220" : "var(--tb-text, #e6eefb)",
                            fontSize: "0.72rem",
                            fontWeight: 700,
                            cursor: "pointer",
                        }}
                    >
                        <Icon active={active} />
                        <span>{label}</span>
                    </button>
                );
            })}
        </div>
    );
}

/* Camera controls: wheel and pinch still work, but these give an obvious
 * way to zoom and to get back to the opening view.  The labelled pill at the
 * top-left lays the PC on its back (open side up, the way a build is really
 * worked on) and stands it up again. */
export function ViewControls({ apiRef, lying = false, onToggleLying }) {
    const btn = (label, title, onClick, extra = {}) => (
        <button
            type="button"
            onClick={onClick}
            title={title}
            aria-label={title}
            style={{
                width: "2.35rem",
                height: "2.35rem",
                display: "grid",
                placeItems: "center",
                borderRadius: "0.7rem",
                border: "1px solid var(--tb-border, rgba(255,255,255,0.14))",
                background: "var(--tb-bg, #0f1c2e)",
                color: "var(--tb-text, #e8f0fb)",
                fontSize: "1.05rem",
                fontWeight: 700,
                lineHeight: 1,
                cursor: "pointer",
                boxShadow: "0 8px 18px -10px rgba(9,20,35,.7)",
                ...extra,
            }}
        >
            {label}
        </button>
    );

    return (
        <>
        {onToggleLying && (
            <button
                type="button"
                onClick={onToggleLying}
                aria-pressed={lying}
                data-testid="lay-pc"
                title={lying
                    ? "The PC is lying on its back, open side up. Click to stand it upright again."
                    : "Lay the PC on its back with the open side up, for a clearer view into the case."}
                style={{
                    position: "absolute",
                    left: "1rem",
                    top: "1rem",
                    zIndex: 30,
                    display: "flex",
                    alignItems: "center",
                    gap: "0.45rem",
                    height: "2.35rem",
                    padding: "0 0.85rem 0 0.7rem",
                    borderRadius: "0.7rem",
                    border: lying ? "2px solid #7cb2ff" : "1px solid var(--tb-border, rgba(255,255,255,0.14))",
                    background: lying ? "#e8f1ff" : "var(--tb-bg, #0f1c2e)",
                    color: lying ? "#0b1220" : "var(--tb-text, #e8f0fb)",
                    fontSize: "0.82rem",
                    fontWeight: 700,
                    cursor: "pointer",
                    boxShadow: "0 8px 18px -10px rgba(9,20,35,.7)",
                }}
            >
                <svg viewBox="0 0 24 24" aria-hidden="true" style={{ width: "1.25rem", height: "1.25rem" }}>
                    {lying ? (
                        <>
                            <rect x="2.5" y="12" width="19" height="8" rx="1.6" fill="none" stroke="currentColor" strokeWidth="2" />
                            <circle cx="7" cy="16" r="1.6" fill="currentColor" />
                            <path d="M12 16h6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                        </>
                    ) : (
                        <>
                            <rect x="7" y="2.5" width="10" height="19" rx="1.6" fill="none" stroke="currentColor" strokeWidth="2" />
                            <circle cx="12" cy="7" r="1.6" fill="currentColor" />
                            <path d="M10 14h4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                        </>
                    )}
                </svg>
                PC on its back
            </button>
        )}
        <div
            style={{
                position: "absolute",
                right: "1rem",
                top: "1rem",
                zIndex: 30,
                display: "flex",
                flexDirection: "column",
                gap: "0.4rem",
            }}
            role="group"
            aria-label="Camera"
        >
            {btn("+", "Zoom in", () => apiRef.current?.zoomIn())}
            {btn("−", "Zoom out", () => apiRef.current?.zoomOut())}
            {btn(
                <svg viewBox="0 0 24 24" aria-hidden="true" style={{ width: "1.05rem", height: "1.05rem" }}>
                    <path d="M4.5 9.5A7.5 7.5 0 1 1 5 15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                    <path d="M4 4.5v5h5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>,
                "Reset view",
                () => apiRef.current?.resetView()
            )}
        </div>
        </>
    );
}
