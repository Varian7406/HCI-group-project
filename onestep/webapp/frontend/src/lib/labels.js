/* Plain-English names for every component id.  Used for hover labels, the
 * non-punitive wrong-click message and the manual, so participants never
 * see an internal id such as "side_screw_3". The server's own label (from
 * the procedure file) is the fallback for any id not listed here. */

export const LABELS = {
  power_button: "Front power button",
  psu_switch: "Power Supply Switch (rear rocker, I = on / O = off)",
  mains_cable: "Mains Power Cable (rear socket)",
  side_panel: "Glass Side Panel",
  side_screw_1: "Panel Thumbscrew (top-left)",
  side_screw_2: "Panel Thumbscrew (top-right)",
  side_screw_3: "Panel Thumbscrew (bottom-right)",
  side_screw_4: "Panel Thumbscrew (bottom-left)",
  dimm_clip_top: "RAM Slot Clip (top)",
  dimm_clip_bottom: "RAM Slot Clip (bottom)",
  dimm_a2: "RAM Module (slot A2)",
  cpu_cooler: "CPU Cooler",
  gpu_card: "Graphics Card",
  gpu_power: "Graphics Card Power Cable (8-pin)",
  pcie_latch: "PCIe x16 Slot (Graphics Card Latch)",
  gpu_bracket_screw: "PCIe Slot Bracket Screw (rear of case)",
  fan_header: "Fan Cable Connector (motherboard header)",
  case_fan: "Rear Exhaust Fan",
  fan_screw_1: "Fan Screw (top-left)",
  fan_screw_2: "Fan Screw (top-right)",
  fan_screw_3: "Fan Screw (bottom-left)",
  fan_screw_4: "Fan Screw (bottom-right)",
  m2_shield: "M.2 Storage Heatsink",
  cmos_battery: "CMOS Battery (coin cell)",
};

export function labelFor(id, serverLabels) {
  if (!id) return "";
  if (LABELS[id]) return LABELS[id];
  if (serverLabels && serverLabels[id]) return serverLabels[id];
  return id.replace(/_/g, " ");
}

/* Fasteners that need the screwdriver before they can be touched: the
 * numbered thumbscrews and fan screws, and the lone PCIe bracket screw. */
export const needsScrewdriver = (id) => /(^|_)screw(_\d+)?$/.test(id || "");

export const COND_NAME = {
  A: "A – Pictured manual",
  B: "B – Step overlay",
  C: "C – Overlay + explanation",
};

export const PROCEDURE_NAME = {
  pc_ram: "RAM replacement",
  pc_gpu: "Graphics card replacement",
  pc_fan: "Case fan replacement",
};

/* The non-punitive message for a click on the wrong part. */
export function wrongPartMessage(clickedId, targetId, serverLabels) {
  if (clickedId === targetId) {
    return "That is the right part, but it cannot be used yet. Re-read the instruction for what has to happen first.";
  }
  return `That is the ${labelFor(clickedId, serverLabels)}. You need to locate the ${labelFor(targetId, serverLabels)}.`;
}


/* ------------------------------------------------------------------
 * Where each part sits in the chassis (2D schematic coordinates)
 * ------------------------------------------------------------------
 * Same story as the labels: presentation constants for the pictured
 * manual's locator diagrams, in the 800x680 coordinate space of the 2D
 * schematic.  Measured from the rendered schematic so the diagrams match
 * what the participant sees. */
export const LOCATIONS = {
  psu_switch: [22, 468, 60, 162],
  mains_cable: [0, 584, 38, 80],
  cpu_cooler: [232, 122, 136, 136],
  dimm_clip_top: [448, 71, 42, 40],
  dimm_clip_bottom: [448, 269, 42, 40],
  dimm_a2: [459, 105, 20, 170],
  fan_header: [92, 308, 70, 38],
  power_button: [332, 16, 78, 30],
  case_fan: [22, 262, 72, 72],
  fan_screw_1: [15, 255, 26, 26],
  fan_screw_2: [75, 255, 26, 26],
  fan_screw_3: [15, 315, 26, 26],
  fan_screw_4: [75, 315, 26, 26],
  m2_shield: [228, 299, 184, 44],
  pcie_latch: [537, 367, 44, 50],
  gpu_bracket_screw: [84, 416, 32, 32],
  gpu_card: [136, 414, 446, 88],
  gpu_power: [540, 434, 204, 66],
  cmos_battery: [616, 356, 48, 48],
  side_panel: [10, 10, 780, 660],
  side_screw_1: [29, 29, 30, 30],
  side_screw_2: [741, 29, 30, 30],
  side_screw_3: [741, 621, 30, 30],
  side_screw_4: [29, 621, 30, 30],
};

export const BOARD = [92, 38, 638, 604];

/* "upper right of the case" for the diagram's text alternative. */
export function describeLocation(id) {
  const b = LOCATIONS[id];
  if (!b) return "";
  const cx = b[0] + b[2] / 2;
  const cy = b[1] + b[3] / 2;
  if (id === "side_panel") return "the whole open side of the case";
  const v = cy < 680 / 3 ? "upper" : cy > (680 * 2) / 3 ? "lower" : "middle";
  const h = cx < 800 / 3 ? "left" : cx > (800 * 2) / 3 ? "right" : "centre";
  if (v === "middle" && h === "centre") return "the centre of the case";
  if (v === "middle") return `the ${h} side of the case`;
  if (h === "centre") return `the ${v} centre of the case`;
  return `the ${v} ${h} of the case`;
}
