/* The SVG PC scene. deriveScene() (lib/pcState.js) turns each server
 * snapshot into class flags; this component renders them and forwards
 * clicks/keys to the session hook. The overlay highlight and the seated
 * ghost both mark the current target, so the hitbox always sits where
 * the highlight points. */
import { useEffect, useRef, useState } from "react";
import { deriveScene } from "../lib/pcState.js";

/* Interactive component group. Innermost wins: clicks stop here, so the
 * thumbscrews inside the side panel do not also fire the panel's action. */
function Comp({ id, label, active = true, onAction, className = "", children, domId }) {
  return (
    <g
      className={`comp ${className}`}
      id={domId || id}
      data-component={id}
      tabIndex={active ? 0 : -1}
      role="button"
      aria-label={label}
      style={active ? undefined : { pointerEvents: "none" }}
      onClick={(e) => { e.stopPropagation(); onAction(id, e.currentTarget); }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          e.stopPropagation();
          onAction(id, e.currentTarget);
        }
      }}
    >
      {children}
    </g>
  );
}

const FAN_BLADE = "M 300 190 Q 322 158 310 132 Q 294 134 292 162 Z";
const rotations = [0, 40, 80, 120, 160, 200, 240, 280, 320];

export default function PcScene({ s, overlayTarget, onAction }) {
  const svgRef = useRef(null);
  const [box, setBox] = useState(null);
  const f = deriveScene(s);
  if (!f) return null;

  /* Conditions B/C: highlight the target. A never does. */
  useEffect(() => {
    if (!overlayTarget || !svgRef.current) { setBox(null); return; }
    const el = svgRef.current.querySelector(`[data-component="${overlayTarget}"]`);
    if (!el || !el.getBBox) { setBox(null); return; }
    const b = el.getBBox();
    setBox({ x: b.x - 6, y: b.y - 6, w: b.width + 12, h: b.height + 12 });
  }, [overlayTarget, s && s.step_index, s && s.last_completed_step_id]);

  const act = (id) => f.reachable(id);

  return (
    <svg id="pc" ref={svgRef} viewBox="0 0 800 680" preserveAspectRatio="xMidYMid meet"
      aria-label="Simulated PC, top-down view"
      className={`${f.psuOff ? "psu-off" : ""} ${f.powered ? "" : "power-off"}`.trim()}>
      <defs>
        <linearGradient id="g-chassis" x1="0" y1="0" x2="0.4" y2="1">
          <stop offset="0" stopColor="#ffffff" /><stop offset="0.5" stopColor="#eaf2fc" />
          <stop offset="1" stopColor="#d3e5f8" />
        </linearGradient>
        <linearGradient id="g-panel" x1="0" y1="0" x2="0.3" y2="1">
          <stop offset="0" stopColor="#f7fafd" /><stop offset="0.55" stopColor="#e4eef9" />
          <stop offset="1" stopColor="#cfe2f5" />
        </linearGradient>
        <linearGradient id="g-pcb" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#dbeafe" /><stop offset="1" stopColor="#bfdbfe" />
        </linearGradient>
        <linearGradient id="g-alu" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#f1f5f9" /><stop offset="0.35" stopColor="#cbd5e1" />
          <stop offset="0.65" stopColor="#e2e8f0" /><stop offset="1" stopColor="#b6c4d4" />
        </linearGradient>
        <linearGradient id="g-gpu" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#e8eef6" /><stop offset="0.5" stopColor="#cdd9e8" />
          <stop offset="1" stopColor="#b3c4d8" />
        </linearGradient>
        <radialGradient id="g-hub" cx="45%" cy="40%" r="60%">
          <stop offset="0" stopColor="#94a3b8" /><stop offset="1" stopColor="#475569" />
        </radialGradient>
        <radialGradient id="g-coin" cx="40%" cy="35%" r="65%">
          <stop offset="0" stopColor="#f8fafc" /><stop offset="0.55" stopColor="#cbd5e1" />
          <stop offset="1" stopColor="#94a3b8" />
        </radialGradient>
        <pattern id="p-vent" width="8" height="8" patternUnits="userSpaceOnUse">
          <circle cx="4" cy="4" r="1.6" fill="#b9cde4" />
        </pattern>
        <pattern id="p-traces" width="40" height="40" patternUnits="userSpaceOnUse">
          <path d="M 0 10 H 12 L 20 18 H 40 M 10 0 V 8 L 16 14 M 0 32 H 26 L 34 24 H 40"
            fill="none" stroke="#a5c8ec" strokeWidth="0.8" />
          <circle cx="20" cy="18" r="1.2" fill="#8fbae4" />
          <circle cx="16" cy="14" r="1.2" fill="#8fbae4" />
        </pattern>
        <filter id="f-shadow" x="-10%" y="-10%" width="125%" height="125%">
          <feDropShadow dx="0" dy="4" stdDeviation="4" floodColor="#1e3a5f" floodOpacity="0.35" />
        </filter>
      </defs>

      {/* ================= chassis interior ================= */}
      <rect x="10" y="10" width="780" height="660" rx="14" fill="url(#g-chassis)"
        stroke="#9db8d6" strokeWidth="3" />
      <rect x="20" y="20" width="760" height="640" rx="10" fill="none"
        stroke="#c3d7ee" strokeWidth="1.5" />

      {/* cable-management grommets (right edge) */}
      <g>
        <rect x="742" y="110" width="24" height="72" rx="8" fill="#7d97b5" stroke="#5f7d9e" strokeWidth="2" />
        <line x1="754" y1="118" x2="754" y2="174" stroke="#5f7d9e" strokeWidth="2" />
        <rect x="742" y="220" width="24" height="72" rx="8" fill="#7d97b5" stroke="#5f7d9e" strokeWidth="2" />
        <rect x="742" y="455" width="24" height="72" rx="8" fill="#7d97b5" stroke="#5f7d9e" strokeWidth="2" />
        <line x1="754" y1="463" x2="754" y2="519" stroke="#5f7d9e" strokeWidth="2" />
      </g>

      {/* motherboard PCB */}
      <rect x="92" y="38" width="638" height="604" rx="8" fill="url(#g-pcb)"
        stroke="#93c5fd" strokeWidth="2.5" filter="url(#f-shadow)" />
      <rect x="92" y="38" width="638" height="604" rx="8" fill="url(#p-traces)" opacity="0.75" />
      <text x="698" y="624" fill="#64748b" fontSize="11" fontWeight="bold"
        fontFamily="monospace" textAnchor="end" letterSpacing="1.5">AX-890 ATX WORKSTATION</text>

      {/* standoff mounting holes */}
      <g fill="#94a3b8" stroke="#64748b" strokeWidth="1">
        <circle cx="110" cy="56" r="5" /><circle cx="415" cy="56" r="5" /><circle cx="710" cy="56" r="5" />
        <circle cx="110" cy="340" r="5" /><circle cx="710" cy="340" r="5" />
        <circle cx="110" cy="622" r="5" /><circle cx="415" cy="622" r="5" /><circle cx="710" cy="622" r="5" />
      </g>

      {/* VRM heatsinks */}
      <g filter="url(#f-shadow)">
        <rect x="128" y="102" width="52" height="168" rx="4" fill="url(#g-alu)" stroke="#94a3b8" strokeWidth="1.5" />
        <line x1="132" y1="118" x2="176" y2="118" stroke="#9db3c8" strokeWidth="2.5" />
        <line x1="132" y1="146" x2="176" y2="146" stroke="#9db3c8" strokeWidth="2.5" />
        <line x1="132" y1="174" x2="176" y2="174" stroke="#9db3c8" strokeWidth="2.5" />
        <line x1="132" y1="202" x2="176" y2="202" stroke="#9db3c8" strokeWidth="2.5" />
        <line x1="132" y1="230" x2="176" y2="230" stroke="#9db3c8" strokeWidth="2.5" />
        <rect x="208" y="54" width="122" height="36" rx="4" fill="url(#g-alu)" stroke="#94a3b8" strokeWidth="1.5" />
        <line x1="224" y1="58" x2="224" y2="86" stroke="#9db3c8" strokeWidth="2.5" />
        <line x1="248" y1="58" x2="248" y2="86" stroke="#9db3c8" strokeWidth="2.5" />
        <line x1="272" y1="58" x2="272" y2="86" stroke="#9db3c8" strokeWidth="2.5" />
        <line x1="296" y1="58" x2="296" y2="86" stroke="#9db3c8" strokeWidth="2.5" />
      </g>

      {/* rear I/O shield */}
      <g>
        <rect x="30" y="52" width="52" height="196" rx="4" fill="#e2e8f0" stroke="#94a3b8" strokeWidth="1.5" />
        <rect x="36" y="62" width="40" height="24" rx="2" fill="#cbd5e1" stroke="#94a3b8" />
        <rect x="36" y="94" width="40" height="24" rx="2" fill="#93c5fd" stroke="#60a5fa" />
        <rect x="36" y="126" width="40" height="24" rx="2" fill="#fecaca" stroke="#f87171" />
        <circle cx="46" cy="202" r="5" fill="#86efac" stroke="#4ade80" />
        <circle cx="64" cy="202" r="5" fill="#f9a8d4" stroke="#f472b6" />
        <text x="56" y="242" fill="#64748b" fontSize="7" fontFamily="monospace" textAnchor="middle">REAR I/O</text>
      </g>

      {/* ================= PSU shroud + rocker ================= */}
      <Comp id="psu_switch" label="PSU power switch" active={act("psu_switch")}
        onAction={onAction} className={f.psuOff ? "is-off" : ""} filter="url(#f-shadow)">
        <rect x="22" y="468" width="60" height="162" rx="6" fill="#eef4fb" stroke="#94a3b8" strokeWidth="2" />
        <rect x="32" y="518" width="40" height="64" rx="4" fill="#f8fafc" stroke="#94a3b8" strokeWidth="1.5" />
        <rect className="rocker" x="35" y="551" width="34" height="28" rx="3" fill="#22c55e" stroke="#4ade80" strokeWidth="1" />
        <text className="rocker-label-on" x="52" y="569" fill="#ffffff" fontSize="10" fontWeight="bold" textAnchor="middle" fontFamily="monospace">ON</text>
        <text className="rocker-label-off" x="52" y="539" fill="#94a3b8" fontSize="10" fontWeight="bold" textAnchor="middle">O</text>
        <rect x="36" y="594" width="32" height="24" rx="2" fill="#e2e8f0" stroke="#94a3b8" />
        <line x1="44" y1="601" x2="44" y2="611" stroke="#94a3b8" strokeWidth="2" />
        <line x1="52" y1="598" x2="52" y2="608" stroke="#94a3b8" strokeWidth="2" />
        <line x1="60" y1="601" x2="60" y2="611" stroke="#94a3b8" strokeWidth="2" />
        <text x="52" y="627" fill="#64748b" fontSize="7" fontWeight="bold" textAnchor="middle" fontFamily="monospace">850W PSU</text>
      </Comp>

      {/* ============ mains cable: plug in the PSU socket ============ */}
      <Comp id="mains_cable" label="Mains power cable" active={act("mains_cable")}
        onAction={onAction} className={f.cableOut ? "is-unplugged" : ""}>
        <path d="M 4 606 C 0 620 2 648 0 664" fill="none" stroke="#475569" strokeWidth="6"
          strokeLinecap="round" />
        <rect x="4" y="595" width="34" height="24" rx="3" fill="#334155" stroke="#1e293b" strokeWidth="1.5" />
        <rect x="30" y="598" width="8" height="18" rx="1.5" fill="#cbd5e1" stroke="#94a3b8" strokeWidth="1" />
        <line x1="10" y1="601" x2="10" y2="613" stroke="#94a3b8" strokeWidth="1.2" />
        <line x1="16" y1="601" x2="16" y2="613" stroke="#94a3b8" strokeWidth="1.2" />
        <line x1="22" y1="601" x2="22" y2="613" stroke="#94a3b8" strokeWidth="1.2" />
        <text x="20" y="590" fill="#64748b" fontSize="6.5" fontWeight="bold" textAnchor="middle" fontFamily="monospace">MAINS</text>
      </Comp>

      {/* ESD ground pad: scenery anchor for the Space discharge task */}
      <g id="esd-pad" aria-hidden="true">
        <rect x="26" y="472" width="56" height="34" rx="4" fill="url(#g-alu)" stroke="#94a3b8" strokeWidth="1.5" />
        <circle cx="54" cy="487" r="9" fill="#cbd5e1" stroke="#64748b" strokeWidth="2" />
        <circle cx="54" cy="487" r="3.5" fill="#64748b" />
        <text x="54" y="502" fill="#475569" fontSize="6.5" fontWeight="bold" textAnchor="middle" fontFamily="monospace">ESD GND</text>
      </g>

      {/* CPU socket frame */}
      <rect x="218" y="108" width="164" height="164" rx="8" fill="#e8f1fa" stroke="#94a3b8" strokeWidth="2" />
      <rect x="226" y="116" width="148" height="148" rx="4" fill="#dbeafe" stroke="#bfdbfe" />

      {/* ================= CPU cooler (distractor) ================= */}
      <Comp id="cpu_cooler" label="CPU cooler" active={act("cpu_cooler")}
        onAction={onAction} filter="url(#f-shadow)">
        <circle cx="300" cy="190" r="68" fill="#f1f5f9" stroke="#94a3b8" strokeWidth="2.5" />
        <circle cx="300" cy="190" r="61" fill="#e2e8f0" stroke="#cbd5e1" strokeWidth="1.5" />
        <g id="cooler-blades" className="fan-spin">
          {rotations.map((r) => (
            <path key={r} d={FAN_BLADE} fill="#cbd5e1" stroke="#94a3b8" strokeWidth="0.9"
              transform={`rotate(${r} 300 190)`} />
          ))}
        </g>
        <circle cx="268" cy="158" r="3" fill="#f59e0b" stroke="#fbbf24" strokeWidth="0.6" />
        <circle cx="332" cy="158" r="3" fill="#f59e0b" stroke="#fbbf24" strokeWidth="0.6" />
        <circle cx="268" cy="222" r="3" fill="#f59e0b" stroke="#fbbf24" strokeWidth="0.6" />
        <circle cx="332" cy="222" r="3" fill="#f59e0b" stroke="#fbbf24" strokeWidth="0.6" />
        <circle cx="300" cy="190" r="22" fill="url(#g-hub)" stroke="#64748b" strokeWidth="1.5" />
        <text x="300" y="193" fill="#f1f5f9" fontSize="7.5" fontWeight="bold" fontFamily="monospace" textAnchor="middle">CPU</text>
      </Comp>

      {/* CPU_FAN header + wire to cooler */}
      <g>
        <path className="wire" d="M 319 92 C 316 110 310 130 302 150" fill="none" stroke="#94a3b8" strokeWidth="2.5" />
        <rect x="338" y="69" width="38" height="20" rx="2" fill="#f8fafc" stroke="#94a3b8" strokeWidth="1.5" />
        <rect x="346" y="76" width="3" height="6" fill="#fbbf24" />
        <rect x="353" y="76" width="3" height="6" fill="#fbbf24" />
        <rect x="360" y="76" width="3" height="6" fill="#fbbf24" />
        <rect x="367" y="76" width="3" height="6" fill="#fbbf24" />
        <text x="357" y="62" fill="#64748b" fontSize="7.5" fontWeight="bold" fontFamily="monospace" textAnchor="middle">CPU_FAN</text>
      </g>

      {/* ================= DDR5 bank: TWO slots, TWO sticks ================= */}
      <text x="500" y="68" fill="#64748b" fontSize="8" fontWeight="bold" fontFamily="monospace" textAnchor="middle">DDR5 DIMM A2 · B2</text>
      <g>
        <rect x="460" y="82" width="18" height="216" rx="2.5" fill="#e8f1fa" stroke="#60a5fa" strokeWidth="1.5" />
        <rect x="490" y="82" width="18" height="216" rx="2.5" fill="#e8f1fa" stroke="#94a3b8" strokeWidth="1.2" />
      </g>

      {/* clips for slot A2 */}
      <Comp id="dimm_clip_top" label="Top retention clip" active={act("dimm_clip_top")}
        onAction={onAction} className={f.dimm_clip_top_open ? "is-open" : ""}>
        <rect className="hitzone" x="448" y="71" width="42" height="40" />
        <rect className="clip" x="456" y="79" width="26" height="24" rx="3" fill="url(#g-alu)" stroke="#cbd5e1" strokeWidth="1.5" />
        <polygon className="clip-arrow" points="464,92 474,92 469,98" fill="#3b82f6" />
      </Comp>
      <Comp id="dimm_clip_bottom" label="Bottom retention clip" active={act("dimm_clip_bottom")}
        onAction={onAction} className={f.dimm_clip_bottom_open ? "is-open" : ""}>
        <rect className="hitzone" x="448" y="269" width="42" height="40" />
        <rect className="clip" x="456" y="277" width="26" height="24" rx="3" fill="url(#g-alu)" stroke="#cbd5e1" strokeWidth="1.5" />
        <polygon className="clip-arrow" points="464,288 474,288 469,282" fill="#3b82f6" />
      </Comp>

      {/* stick in slot A2 */}
      <Comp id="dimm_a2" label="RAM module in slot A2" active={act("dimm_a2")}
        onAction={onAction}
        className={f.dimm_a2_ghost ? "is-ghost" : (f.dimm_a2_removed ? "is-removed" : "")}>
        <g id="ram-stick-a2">
          <rect x="459" y="105" width="20" height="170" rx="2" fill="#3b82f6" stroke="#1d4ed8" strokeWidth="1.5" />
          <rect x="461" y="110" width="16" height="160" fill="#60a5fa" opacity="0.5" />
          <line x1="463" y1="112" x2="463" y2="268" stroke="#fbbf24" strokeWidth="1.2" strokeDasharray="2 2" />
          <line x1="475" y1="112" x2="475" y2="268" stroke="#fbbf24" strokeWidth="1.2" strokeDasharray="2 2" />
          <text x="469" y="176" fill="#eff6ff" fontSize="7.5" fontWeight="bold" fontFamily="monospace" textAnchor="middle" transform="rotate(-90 469 176)">DIMM_A2</text>
        </g>
      </Comp>

      {/* second stick in slot B2 (scenery, always installed) */}
      <g id="ram-stick-b2">
        <rect x="489" y="105" width="20" height="170" rx="2" fill="#3b82f6" stroke="#1d4ed8" strokeWidth="1.5" />
        <rect x="491" y="110" width="16" height="160" fill="#60a5fa" opacity="0.5" />
        <line x1="493" y1="112" x2="493" y2="268" stroke="#fbbf24" strokeWidth="1.2" strokeDasharray="2 2" />
        <line x1="505" y1="112" x2="505" y2="268" stroke="#fbbf24" strokeWidth="1.2" strokeDasharray="2 2" />
        <text x="499" y="176" fill="#eff6ff" fontSize="7.5" fontWeight="bold" fontFamily="monospace" textAnchor="middle" transform="rotate(-90 499 176)">DIMM_B2</text>
      </g>

      {/* ================= ATX 24-pin header + braided cable ================= */}
      <g>
        <path className="wire" d="M 742 132 C 700 132 660 150 614 176" fill="none" stroke="#93c5fd" strokeWidth="3.5" />
        <path className="wire" d="M 742 140 C 702 141 662 158 615 184" fill="none" stroke="#1e3a5f" strokeWidth="3.5" />
        <path className="wire" d="M 742 148 C 704 150 664 166 616 192" fill="none" stroke="#93c5fd" strokeWidth="3.5" />
        <path className="wire" d="M 742 156 C 706 159 666 174 617 200" fill="none" stroke="#1e3a5f" strokeWidth="3.5" />
        <rect x="572" y="108" width="38" height="164" rx="3" fill="#f8fafc" stroke="#94a3b8" strokeWidth="1.5" />
        {[115, 127, 139, 151, 163, 175].map((y) => (
          <g key={y}>
            <rect x="579" y={y} width="9" height="8" rx="1" fill="#e2e8f0" stroke="#94a3b8" strokeWidth="0.7" />
            <rect x="593" y={y} width="9" height="8" rx="1" fill="#e2e8f0" stroke="#94a3b8" strokeWidth="0.7" />
          </g>
        ))}
        <text x="591" y="98" fill="#64748b" fontSize="8" fontWeight="bold" fontFamily="monospace" textAnchor="middle">ATX_24P</text>
      </g>

      {/* ================= SYS_FAN header + front fan wires ================= */}
      <Comp id="fan_header" label="System fan header" active={act("fan_header")}
        onAction={onAction} className={f.fan_header_disconnected ? "is-disconnected" : ""}>
        <path id="fan-wire" d="M 690 92 C 668 88 652 80 640 76" fill="none" stroke="#94a3b8" strokeWidth="2.5" />
        <rect x="600" y="64" width="38" height="20" rx="2" fill="#f8fafc" stroke="#94a3b8" strokeWidth="1.5" />
        <rect x="608" y="71" width="3" height="6" fill="#fbbf24" />
        <rect x="615" y="71" width="3" height="6" fill="#fbbf24" />
        <rect x="622" y="71" width="3" height="6" fill="#fbbf24" />
        <text x="619" y="57" fill="#64748b" fontSize="7.5" fontWeight="bold" fontFamily="monospace" textAnchor="middle">SYS_FAN</text>
      </Comp>

      {/* SATA ports */}
      <g>
        <rect x="646" y="150" width="54" height="20" rx="2" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="1.2" />
        <rect x="646" y="178" width="54" height="20" rx="2" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="1.2" />
        <rect x="646" y="206" width="54" height="20" rx="2" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="1.2" />
        <text x="673" y="144" fill="#64748b" fontSize="7" fontFamily="monospace" textAnchor="middle">SATA 6Gb/s</text>
      </g>

      {/* ============== front power button (soft power) ============== */}
      <Comp id="power_button" label="Front power button" active={act("power_button")}
        onAction={onAction} className={f.powered ? "" : "is-off"}>
        <rect x="700" y="22" width="62" height="28" rx="14" fill="#e2e8f0" stroke="#94a3b8" strokeWidth="1.5" />
        <circle className="pwr-ring" cx="716" cy="36" r="10" fill="#dbeafe" stroke="#3b82f6" strokeWidth="2" />
        <circle cx="716" cy="36" r="4" fill="#1e293b" />
        <text x="734" y="40" fill="#334155" fontSize="8" fontWeight="bold" textAnchor="start"
          fontFamily="monospace">PWR</text>
      </Comp>

      {/* ================= front case fan ================= */}
      <Comp id="case_fan" label="Front case fan" active={act("case_fan")}
        onAction={onAction}
        className={f.case_fan_ghost ? "is-ghost" : (f.case_fan_removed ? "is-removed" : "")}>
        <rect x="690" y="56" width="72" height="72" rx="5" fill="#eef4fb" stroke="#94a3b8" strokeWidth="2" />
        <circle cx="726" cy="92" r="30" fill="#e2e8f0" stroke="#94a3b8" strokeWidth="2.5" />
        <g id="casefan-blades" className="fan-spin">
          {[0, 72, 144, 216, 288].map((r) => (
            <path key={r} d="M 726 92 Q 744 74 738 56 Q 724 60 720 78 Z" fill="#cbd5e1" stroke="#94a3b8" strokeWidth="0.8"
              transform={`rotate(${r} 726 92)`} />
          ))}
        </g>
        <circle cx="726" cy="92" r="9" fill="url(#g-hub)" stroke="#64748b" />
        <text x="726" y="146" fill="#64748b" fontSize="8" fontWeight="bold" fontFamily="monospace" textAnchor="middle">FRONT FAN</text>
      </Comp>

      {/* fan corner screws (one step each) */}
      {[
        ["fan_screw_1", "Fan screw, top-left", 696, 62],
        ["fan_screw_2", "Fan screw, top-right", 756, 62],
        ["fan_screw_3", "Fan screw, bottom-left", 696, 122],
        ["fan_screw_4", "Fan screw, bottom-right", 756, 122],
      ].map(([id, label, cx, cy]) => (
        <Comp key={id} id={id} label={label} active={act(id)} onAction={onAction}
          className={f[`${id}_ghost`] ? "is-ghost" : (f[id] ? "is-removed" : "")}>
          <circle className="hitzone" cx={cx} cy={cy} r="13" />
          <circle className="fscrew" cx={cx} cy={cy} r="5.5" fill="#dbe6f2" stroke="#7d97b5" strokeWidth="1.5" />
        </Comp>
      ))}

      {/* ================= M.2 armor (distractor) ================= */}
      <Comp id="m2_shield" label="M.2 thermal armor" active={act("m2_shield")}
        onAction={onAction} filter="url(#f-shadow)">
        <rect x="228" y="299" width="184" height="44" rx="4" fill="url(#g-alu)" stroke="#94a3b8" strokeWidth="1.5" />
        <line x1="266" y1="308" x2="384" y2="308" stroke="#9db3c8" strokeWidth="2.5" />
        <line x1="266" y1="334" x2="384" y2="334" stroke="#9db3c8" strokeWidth="2.5" />
        <text x="326" y="328" fill="#475569" fontSize="8.5" fontWeight="bold" fontFamily="monospace" textAnchor="middle" letterSpacing="0.8">M.2 NVMe ARMOR</text>
      </Comp>

      {/* PCH chipset heatsink */}
      <g filter="url(#f-shadow)">
        <rect x="592" y="512" width="112" height="92" rx="6" fill="url(#g-alu)" stroke="#94a3b8" strokeWidth="1.5" />
        <text x="648" y="562" fill="#64748b" fontSize="9" fontWeight="bold" fontFamily="monospace" textAnchor="middle">PCH</text>
      </g>

      {/* audio capacitors */}
      <g>
        <rect x="108" y="520" width="44" height="84" rx="3" fill="#e8f1fa" stroke="#bfdbfe" />
        <circle cx="130" cy="536" r="5.5" fill="#fcd34d" stroke="#f59e0b" />
        <circle cx="130" cy="554" r="5.5" fill="#fcd34d" stroke="#f59e0b" />
        <circle cx="130" cy="572" r="5.5" fill="#fcd34d" stroke="#f59e0b" />
        <text x="130" y="515" fill="#64748b" fontSize="6.5" fontFamily="monospace" textAnchor="middle">AUDIO</text>
      </g>

      {/* secondary PCIe slots + front-panel headers */}
      <rect x="180" y="530" width="320" height="16" rx="2" fill="#dbeafe" stroke="#93c5fd" strokeWidth="1.5" />
      <rect x="180" y="565" width="140" height="14" rx="2" fill="#dbeafe" stroke="#93c5fd" strokeWidth="1.5" />
      <rect x="210" y="604" width="160" height="16" rx="2" fill="#e8f1fa" stroke="#cbd5e1" />
      <text x="290" y="615" fill="#64748b" fontSize="7" fontFamily="monospace" textAnchor="middle">USB3 · HD_AUDIO · F_PANEL</text>

      {/* ================= PCIe x16 slot + latch ================= */}
      <g>
        <rect x="178" y="378" width="364" height="28" rx="3" fill="url(#g-alu)" stroke="#94a3b8" strokeWidth="1.8" />
        <rect x="184" y="384" width="352" height="16" rx="1.5" fill="#cbd5e1" />
        <text x="380" y="374" fill="#3b82f6" fontSize="7.5" fontWeight="bold" fontFamily="monospace" textAnchor="middle">PCIe 5.0 x16 ARMOR</text>
      </g>
      <Comp id="pcie_latch" label="PCIe slot retention latch" active={act("pcie_latch")}
        onAction={onAction} className={f.pcie_latch_open ? "is-open" : ""}>
        <rect className="hitzone" x="537" y="367" width="44" height="50" />
        <rect className="tab" x="545" y="375" width="28" height="34" rx="4" fill="url(#g-alu)" stroke="#cbd5e1" strokeWidth="1.8" />
        <polygon points="551,392 566,384 566,400" fill="#3b82f6" />
      </Comp>

      {/* ================= GPU ================= */}
      <Comp id="gpu_card" label="Graphics card" active={act("gpu_card")}
        onAction={onAction}
        className={f.gpu_card_ghost ? "is-ghost" : (f.gpu_card_removed ? "is-removed" : "")}
        filter="url(#f-shadow)">
        <rect x="136" y="414" width="446" height="88" rx="6" fill="url(#g-gpu)" stroke="#94a3b8" strokeWidth="2" />
        <path d="M 144 422 H 574 M 144 494 H 574" stroke="#b6c4d4" strokeWidth="1.5" />
        <rect x="148" y="424" width="60" height="68" rx="3" fill="url(#p-vent)" stroke="#cbd5e1" />
        <circle cx="270" cy="458" r="34" fill="#eef4fb" stroke="#94a3b8" strokeWidth="1.8" />
        <g className="fan-spin-slow">
          {[0, 45, 90, 135, 180, 225, 270, 315].map((r) => (
            <path key={r} d="M 270 458 Q 284 440 276 426 Q 266 428 265 442 Z" fill="#cbd5e1" stroke="#94a3b8" strokeWidth="0.8"
              transform={`rotate(${r} 270 458)`} />
          ))}
        </g>
        <circle cx="270" cy="458" r="11" fill="url(#g-hub)" stroke="#64748b" />
        <circle cx="430" cy="458" r="34" fill="#eef4fb" stroke="#94a3b8" strokeWidth="1.8" />
        <g className="fan-spin-slow">
          {[0, 45, 90, 135, 180, 225, 270, 315].map((r) => (
            <path key={r} d="M 430 458 Q 444 440 436 426 Q 426 428 425 442 Z" fill="#cbd5e1" stroke="#94a3b8" strokeWidth="0.8"
              transform={`rotate(${r} 430 458)`} />
          ))}
        </g>
        <circle cx="430" cy="458" r="11" fill="url(#g-hub)" stroke="#64748b" />
        <rect x="316" y="446" width="68" height="24" rx="3" fill="#f8fafc" stroke="#cbd5e1" />
        <text x="350" y="461" fill="#64748b" fontSize="9" fontWeight="bold" fontFamily="monospace" textAnchor="middle">DUAL GPU</text>
      </Comp>

      {/* PCI bracket screw (distractor, scenery) */}
      <g>
        <rect x="78" y="414" width="44" height="38" rx="3" fill="url(#g-alu)" stroke="#94a3b8" strokeWidth="1.5" />
        <circle cx="100" cy="432" r="9.5" fill="#cbd5e1" stroke="#e2e8f0" strokeWidth="1.2" />
        <path d="M 96 432 H 104 M 100 428 V 436" stroke="#64748b" strokeWidth="1.5" />
        <text x="100" y="462" fill="#64748b" fontSize="7" fontWeight="bold" fontFamily="monospace" textAnchor="middle">BRACKET</text>
      </g>

      {/* ================= GPU 8-pin power + braided wires ================= */}
      <Comp id="gpu_power" label="GPU 8-pin power connector" active={act("gpu_power")}
        onAction={onAction} className={f.gpu_power_disconnected ? "is-disconnected" : ""}>
        <g id="gpu-wires">
          <path className="wire" d="M 595 442 C 645 442 665 474 744 476" fill="none" stroke="#f59e0b" strokeWidth="3.5" />
          <path className="wire" d="M 595 449 C 645 449 665 482 744 484" fill="none" stroke="#1e3a5f" strokeWidth="3.5" />
          <path className="wire" d="M 595 456 C 645 456 665 490 744 492" fill="none" stroke="#f59e0b" strokeWidth="3.5" />
          <path className="wire" d="M 595 463 C 645 463 665 498 744 500" fill="none" stroke="#1e3a5f" strokeWidth="3.5" />
        </g>
        <rect x="540" y="434" width="56" height="42" rx="4" fill="#f8fafc" stroke="#f59e0b" strokeWidth="2" />
        <rect x="546" y="440" width="44" height="10" rx="1.5" fill="#e2e8f0" />
        <text x="568" y="460" fill="#b45309" fontSize="8" fontFamily="monospace" textAnchor="middle" fontWeight="bold">8-PIN</text>
        <text x="568" y="470" fill="#64748b" fontSize="6.5" fontFamily="monospace" textAnchor="middle">PCIe PWR</text>
      </Comp>

      {/* CMOS battery (distractor) */}
      <Comp id="cmos_battery" label="CMOS battery" active={act("cmos_battery")}
        onAction={onAction} filter="url(#f-shadow)">
        <circle cx="640" cy="380" r="24" fill="#f8fafc" stroke="#94a3b8" strokeWidth="2" />
        <circle cx="640" cy="380" r="19" fill="url(#g-coin)" stroke="#e2e8f0" />
        <text x="640" y="378" fill="#64748b" fontSize="7" fontWeight="bold" fontFamily="monospace" textAnchor="middle">CR2032</text>
        <text x="640" y="388" fill="#94a3b8" fontSize="5.5" fontFamily="monospace" textAnchor="middle">3V LITHIUM</text>
      </Comp>

      {/* ================= closed side panel (starting state) =================
           Covers the interior; the gap at x24..84, y468..594 is the rear
           cutout that leaves the PSU rocker and ESD ground reachable with
           the case shut. */}
      <Comp id="side_panel" domId="case-panel" label="Side panel" active={act("side_panel")} onAction={onAction}
        className={`${f.openPhase ? "is-removed" : ""} ${f.held ? "is-held" : ""}`}>
        <rect className="panel-piece" x="10" y="10" width="780" height="458" rx="14" />
        <rect className="panel-piece" x="10" y="594" width="780" height="76" rx="14" />
        <rect className="panel-piece" x="84" y="468" width="706" height="126" />
        <rect className="panel-piece" x="10" y="468" width="14" height="126" />
        <line x1="12" y1="507" x2="788" y2="507" stroke="#ffffff" strokeWidth="1.5" opacity="0.8" />
        <rect x="700" y="300" width="60" height="120" rx="6" fill="#d7e5f4" stroke="#b6cfe8" opacity="0.9" />
        <text x="470" y="330" textAnchor="middle" fontSize="30" fontWeight="bold"
          fill="#8fa9c9" fontFamily="Arial" letterSpacing="7">AURORA TX-1</text>
        <text x="470" y="356" textAnchor="middle" fontSize="12"
          fill="#a9bdd6" fontFamily="Arial" letterSpacing="4">PERFORMANCE SERIES</text>
        {/* 4 thumbscrews: each its own step */}
        {[
          ["side_screw_1", "Panel thumbscrew, top-left", 44, 44],
          ["side_screw_2", "Panel thumbscrew, top-right", 756, 44],
          ["side_screw_3", "Panel thumbscrew, bottom-right", 756, 636],
          ["side_screw_4", "Panel thumbscrew, bottom-left", 44, 636],
        ].map(([id, label, cx, cy]) => (
          <Comp key={id} id={id} label={label} active={act(id)} onAction={onAction}
            className={f[id] ? "is-removed" : ""}>
            <circle className="hitzone" cx={cx} cy={cy} r="15" />
            <circle className="screw" cx={cx} cy={cy} r="11" fill="#dbe6f2" stroke="#7d97b5" strokeWidth="2.5" />
            <circle className="screw" cx={cx} cy={cy} r="6" fill="#b6c8dc" />
            <line className="screw" x1={cx - 4} y1={cy - 4} x2={cx + 4} y2={cy + 4} stroke="#64748b" strokeWidth="2.5" />
          </Comp>
        ))}
        <text x="44" y="70" textAnchor="start" fontSize="8" fontWeight="bold"
          fill="#7d97b5" fontFamily="Arial">PANEL SCREWS ×4</text>
      </Comp>

      {/* Step overlay highlight (B/C) */}
      <rect id="overlay"
        className={box ? "overlay-pulse" : "hidden"}
        fill="#ffe500" fillOpacity="0.22" stroke="#ffb800" strokeWidth="10" rx="8"
        style={{ filter: "drop-shadow(0 0 6px #ffe500)" }}
        x={box ? box.x : 0} y={box ? box.y : 0}
        width={box ? box.w : 0} height={box ? box.h : 0} />
    </svg>
  );
}
