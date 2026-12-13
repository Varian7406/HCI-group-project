// ============================================================
// STEP HIGHLIGHT (conditions B and C)
// ============================================================
// A bright, thick outline plus a soft glowing fill around the part
// the current step is about.
//
// The old Box3Helper drew a 1-pixel line (WebGL cannot draw thicker
// native lines), tone-mapped it down to a dull blue and hid it behind
// anything in front of it. This version:
//   - uses screen-space "fat" lines, so the thickness is in pixels;
//   - is not tone-mapped, so the colour stays as vivid as specified;
//   - ignores depth, so a part behind glass, the case or another part
//     (the rear PSU switch, the RAM behind the cooler) is still marked;
//   - never takes part in picking.

import * as THREE from 'three';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';

export const HIGHLIGHT_COLOR = 0xffe500;   // vivid yellow: pops on teal, black and blue
export const HIGHLIGHT_LINE_PX = 8;        // outline thickness in CSS pixels
const PADDING = 0.07;                      // model units added around the part

const size = new THREE.Vector3();

export function createHighlight(scene) {

    const group = new THREE.Group();
    group.name = 'step_highlight';
    group.visible = false;

    const unitBox = new THREE.BoxGeometry(1, 1, 1);

    // Glowing tint over the whole part.
    const fillMaterial = new THREE.MeshBasicMaterial({
        color: HIGHLIGHT_COLOR,
        transparent: true,
        opacity: 0.2,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
        side: THREE.DoubleSide
    });
    const fill = new THREE.Mesh(unitBox, fillMaterial);
    fill.renderOrder = 998;

    // Thick outline along the twelve edges.
    const lineMaterial = new LineMaterial({
        color: HIGHLIGHT_COLOR,
        linewidth: HIGHLIGHT_LINE_PX,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        toneMapped: false
    });
    const outline = new LineSegments2(
        new LineSegmentsGeometry().fromEdgesGeometry(new THREE.EdgesGeometry(unitBox)),
        lineMaterial
    );
    outline.renderOrder = 999;
    outline.frustumCulled = false;

    // Never swallow a click aimed at the part underneath.
    fill.raycast = () => { };
    outline.raycast = () => { };

    group.add(fill, outline);
    scene.add(group);

    return {
        object: group,

        // Line thickness is measured in drawing-buffer pixels.
        setResolution(width, height, pixelRatio) {
            lineMaterial.resolution.set(width * pixelRatio, height * pixelRatio);
            lineMaterial.linewidth = HIGHLIGHT_LINE_PX * pixelRatio;
        },

        // Wrap `box` (world space) and pulse; `time` in seconds.
        show(box, time) {
            box.getCenter(group.position);
            box.getSize(size).addScalar(PADDING * 2);
            group.scale.copy(size);

            const pulse = 0.5 + 0.5 * Math.sin(time * 5);
            lineMaterial.opacity = 0.8 + 0.2 * pulse;
            fillMaterial.opacity = 0.12 + 0.18 * pulse;
            group.visible = true;
        },

        hide() {
            group.visible = false;
        },

        dispose() {
            unitBox.dispose();
            outline.geometry.dispose();
            fillMaterial.dispose();
            lineMaterial.dispose();
            scene.remove(group);
        }
    };
}
