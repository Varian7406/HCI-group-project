/* Tool bar and view controls that float over the 3D pane.
 *
 * These surfaces are deliberately NOT translucent and use no backdrop
 * blur: a blurred panel painted above the WebGL canvas composited as a
 * flat grey rectangle in several browsers (the "tool menu does not
 * appear" bug), so the panel is an opaque card on its own stacking layer
 * with the text in normal flow.
 */
import { useState } from "react";

function HandIcon({ active }) {
    const stroke = active ? "#0b1220" : "#dbe6f5";
    return (
        <svg viewBox="0 0 64 64" aria-hidden="true" className="h-8 w-8">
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
    const outline = active ? "#0b1220" : "#dbe6f5";
    return (
        <svg viewBox="0 0 64 64" aria-hidden="true" className="h-8 w-8">
            <path d="M42 7l15 15-7 7-15-15z" fill={active ? "#cbd5e1" : "none"} stroke={outline} strokeWidth="2.4" />
            <path d="M35 14l-6 6 15 15 6-6z" fill={active ? "#94a3b8" : "none"} stroke={outline} strokeWidth="2.4" />
            <path d="M44 35L23 56a7 7 0 0 1-10-10l21-21z" fill={active ? "#f59e0b" : "none"} stroke={active ? "#92400e" : outline} strokeWidth="2.4" />
            <path d="M13 46l5 5" stroke={active ? "#fff7ed" : outline} strokeWidth="3" strokeLinecap="round" />
        </svg>
    );
}

const PANEL = {
    position: "absolute",
    left: "1rem",
    bottom: "1rem",
    zIndex: 30,
    display: "flex",
    alignItems: "stretch",
    gap: "0.5rem",
    padding: "0.6rem",
    borderRadius: "1rem",
    background: "#0f1c2e",
    border: "1px solid rgba(255,255,255,0.14)",
    boxShadow: "0 2px 6px rgba(9,20,35,.28), 0 22px 46px -18px rgba(9,20,35,.6)",
};

export default function ToolPanel() {
    const [selected, setSelected] = useState("hands");
    const tools = [
        { id: "hands", label: "Hands", hint: "Lift and seat parts", Icon: HandIcon },
        { id: "screwdriver", label: "Screwdriver", hint: "Undo fasteners", Icon: ScrewdriverIcon },
    ];
    const current = tools.find((t) => t.id === selected);

    return (
        <div style={PANEL} role="toolbar" aria-label="Tools">
            <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", paddingRight: "0.35rem" }}>
                <span style={{ fontSize: "0.66rem", fontWeight: 800, letterSpacing: "0.16em", textTransform: "uppercase", color: "#8fa8c8" }}>
                    Tools
                </span>
                <span style={{ fontSize: "0.72rem", color: "#c8d8ee", marginTop: "0.15rem", whiteSpace: "nowrap" }}>
                    {current ? current.hint : ""}
                </span>
            </div>

            {tools.map(({ id, label, Icon }) => {
                const active = selected === id;
                return (
                    <button
                        key={id}
                        type="button"
                        onClick={() => setSelected(id)}
                        aria-pressed={active}
                        style={{
                            display: "flex",
                            flexDirection: "column",
                            alignItems: "center",
                            gap: "0.2rem",
                            minWidth: "5.4rem",
                            padding: "0.5rem 0.7rem 0.45rem",
                            borderRadius: "0.75rem",
                            border: active ? "2px solid #7cb2ff" : "1px solid rgba(255,255,255,0.16)",
                            background: active ? "#e8f1ff" : "#1a2b43",
                            color: active ? "#0b1220" : "#e6eefb",
                            fontSize: "0.82rem",
                            fontWeight: 700,
                            cursor: "pointer",
                            transition: "background .15s ease, border-color .15s ease",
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
 * way to zoom and to get back to the opening view. */
export function ViewControls({ apiRef }) {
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
                border: "1px solid rgba(255,255,255,0.14)",
                background: "#0f1c2e",
                color: "#e8f0fb",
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
    );
}
