// ============================================================
// THE PC MODEL
// ============================================================
// An ATX tower modelled at real proportions: 1 unit = 100 mm.
//
//   +x = front of the case      -x = back (I/O, PSU switch)
//   +y = top                    +z = glass side panel
//
// The group names are the component IDs used by the Python
// procedures, so they must not be renamed.

import * as THREE from 'three';
import { mat, textTexture, honeycombAlpha } from './materials.js';
import {
    add, box, rbox, cyl, torus, tube, extrude, circleHole,
    decal, instances, clickThrough
} from './shapes.js';
import { mergeStatic } from './merge.js';

// Underside of the feet: the desk surface sits here.
export const PC_BASE_Y = -2.55;

export function buildPC(scene) {

    const components = {};
    const movingParts = new Map();

    const modelRoot = new THREE.Group();
    scene.add(modelRoot);

    function group(id, position = [0, 0, 0]) {
        const object = new THREE.Group();
        object.name = id;
        object.userData.componentId = id;
        object.position.set(...position);
        modelRoot.add(object);
        components[id] = object;
        return object;
    }

    // Small cross-head screw facing an axis.
    function screw(parent, position, axis = 'z', radius = 0.032, material = mat.nickel) {
        cyl(parent, radius, 0.025, position, material, axis, 16);
        const [x, y, z] = position;
        if (axis === 'z') {
            box(parent, [radius * 1.1, 0.008, 0.006], [x, y, z + 0.014], mat.chip);
            box(parent, [0.008, radius * 1.1, 0.006], [x, y, z + 0.014], mat.chip);
        }
    }

    // ------------------------------------------------------------
    // FANS
    // ------------------------------------------------------------

    // One swept, pitched blade.
    function bladeGeometry(radius) {

        const geometry = new THREE.PlaneGeometry(1, 1, 14, 8);
        const position = geometry.attributes.position;
        const inner = radius * 0.34;
        const outer = radius * 0.86;

        for (let i = 0; i < position.count; i++) {
            const u = position.getX(i) + 0.5;      // hub -> tip
            const v = position.getY(i) + 0.5;      // across the blade
            const r = inner + (outer - inner) * u;
            const chord = 0.56 + 0.3 * Math.sin(u * Math.PI * 0.75);
            const angle = u * u * 0.6 + (v - 0.5) * chord;
            const lift = (v - 0.5) * radius * 0.2
                + Math.sin(v * Math.PI) * radius * 0.035;
            position.setXYZ(i, Math.cos(angle) * r, Math.sin(angle) * r, lift);
        }

        geometry.computeVertexNormals();

        return geometry;
    }

    // A fan is built facing +z, then turned to face `facing`.
    function makeFan(id, position, radius, rotation = [0, 0, 0], {
        depth = 0.25,
        blades = 9
    } = {}) {

        const fan = group(id, position);
        fan.rotation.set(...rotation);

        const half = radius;
        const c = radius * 0.14;

        // Square frame with chamfered corners and a round throat.
        extrude(
            fan,
            [
                [-half + c, -half], [half - c, -half], [half, -half + c],
                [half, half - c], [half - c, half], [-half + c, half],
                [-half, half - c], [-half, -half + c]
            ],
            depth,
            mat.shroud,
            [0, 0, 0],
            { holes: [circleHole(0, 0, radius * 0.91)], bevel: Math.min(0.016, depth * 0.1) }
        );

        const front = depth / 2;

        // Illuminated ring around the throat.
        torus(fan, radius * 0.935, radius * 0.026, [0, 0, front], mat.fanRing);
        torus(fan, radius * 0.935, radius * 0.018, [0, 0, -front], mat.fanRing);

        // Rear motor struts.
        for (let i = 0; i < 4; i++) {
            const a = i * Math.PI / 2 + 0.35;
            box(
                fan,
                [radius * 0.68, radius * 0.07, depth * 0.1],
                [Math.cos(a) * radius * 0.6, Math.sin(a) * radius * 0.6, -front + depth * 0.1],
                mat.shroud,
                [0, 0, a]
            );
        }

        cyl(fan, radius * 0.34, depth * 0.18, [0, 0, -front + depth * 0.12], mat.shroud, 'z');

        // Rubber anti-vibration pads and screws.
        for (const sx of [-1, 1]) {
            for (const sy of [-1, 1]) {
                const x = sx * radius * 0.82;
                const y = sy * radius * 0.82;
                cyl(fan, radius * 0.11, 0.012, [x, y, front], mat.rubber, 'z', 20);
                screw(fan, [x, y, front + 0.01], 'z', radius * 0.055);
            }
        }

        const rotor = new THREE.Group();
        fan.add(rotor);

        const blade = bladeGeometry(radius);

        for (let i = 0; i < blades; i++) {
            const mesh = add(fan, blade, mat.fan, [0, 0, depth * 0.08],
                [0, 0, i * Math.PI * 2 / blades]);
            rotor.add(mesh);
        }

        const hub = cyl(fan, radius * 0.36, depth * 0.62, [0, 0, depth * 0.1], mat.fan, 'z', 40);
        const cap = add(fan, new THREE.CircleGeometry(radius * 0.17, 32), mat.gold,
            [0, 0, depth * 0.41 + 0.003]);
        const capRing = torus(fan, radius * 0.29, radius * 0.012,
            [0, 0, depth * 0.41 + 0.002], mat.silver);

        rotor.add(hub, cap, capRing);

        // Speeds differ a little so the fans do not look synchronised.
        movingParts.set(rotor, 6 + (movingParts.size * 1.37) % 5);

        return fan;
    }

    // ------------------------------------------------------------
    // SLEEVED CABLES
    // ------------------------------------------------------------

    // A ribbon of individually sleeved wires along a path, with a
    // connector at each end and cable combs between them.
    function makeCable(id, points, {
        lanes = 6,
        rows = 2,
        across = [0, 0, 1],
        up = [1, 0, 0],
        plugs = true
    } = {}) {

        const cable = group(id);
        const gap = 0.042;
        const a = new THREE.Vector3(...across);
        const u = new THREE.Vector3(...up);

        const offset = (point, i, j) => new THREE.Vector3(...point)
            .addScaledVector(a, (i - (lanes - 1) / 2) * gap)
            .addScaledVector(u, (j - (rows - 1) / 2) * gap)
            .toArray();

        for (let i = 0; i < lanes; i++) {
            for (let j = 0; j < rows; j++) {
                tube(
                    cable,
                    points.map((p) => offset(p, i, j)),
                    0.019,
                    i === 1 ? mat.sleeveAccent : mat.sleeve,
                    48
                );
            }
        }

        const curve = new THREE.CatmullRomCurve3(
            points.map((p) => new THREE.Vector3(...p)), false, 'catmullrom', 0.4
        );

        const basis = (t) => {
            const tangent = curve.getTangentAt(t);
            const x = a.clone().addScaledVector(tangent, -a.dot(tangent)).normalize();
            const y = new THREE.Vector3().crossVectors(tangent, x);
            return new THREE.Matrix4().makeBasis(x, y, tangent);
        };

        const block = (t, size, material) => {
            const mesh = rbox(cable, size, curve.getPointAt(t).toArray(), material, 0.012);
            mesh.quaternion.setFromRotationMatrix(basis(t));
        };

        const width = lanes * gap + 0.03;
        const thickness = rows * gap + 0.03;

        // Comb.
        block(0.5, [width + 0.02, thickness + 0.015, 0.035], mat.plastic);

        if (plugs) {
            block(0.015, [width + 0.035, thickness + 0.04, 0.13], mat.plastic);
            block(0.985, [width + 0.035, thickness + 0.04, 0.13], mat.plastic);
        }

        return cable;
    }

    // ------------------------------------------------------------
    // CASE
    // ------------------------------------------------------------

    const pcCase = group('case');

    // Motherboard-side steel panel.
    rbox(pcCase, [4.6, 4.8, 0.09], [0, 0, -1.11], mat.case, 0.03);

    // Pressed ribs and cable pass-through grommets on the tray.
    for (const [x, y, h] of [[0.55, 0.95, 0.75], [0.55, -0.25, 0.65]]) {
        rbox(pcCase, [0.24, h, 0.04], [x, y, -1.05], mat.rubber, 0.08);
        for (let i = 0; i < 5; i++) {
            box(pcCase, [0.2, 0.012, 0.012], [x, y - h * 0.34 + i * h * 0.17, -1.025], mat.plastic);
        }
    }
    rbox(pcCase, [0.5, 0.14, 0.04], [-1.55, 2.12, -1.05], mat.rubber, 0.06);

    for (let i = 0; i < 4; i++) {
        rbox(pcCase, [0.05, 1.7, 0.02], [0.95 + i * 0.2, 0.55, -1.055], mat.case, 0.01);
    }

    // Top: a frame around a mesh opening above the fans.
    rbox(pcCase, [4.6, 0.1, 0.34], [0, 2.4, -0.98], mat.case, 0.045);
    rbox(pcCase, [4.6, 0.1, 0.18], [0, 2.4, 1.06], mat.case, 0.045);
    rbox(pcCase, [0.95, 0.1, 1.92], [-1.825, 2.4, 0.08], mat.case, 0.045);
    rbox(pcCase, [0.95, 0.1, 1.92], [1.825, 2.4, 0.08], mat.case, 0.045);

    const topMesh = box(pcCase, [2.72, 0.012, 1.8], [0, 2.43, 0.07], mat.mesh);

    // Floor.
    rbox(pcCase, [4.6, 0.09, 2.3], [0, -2.355, 0], mat.case, 0.04);

    // Back panel, built around the openings.
    const backX = -2.27;
    box(pcCase, [0.06, 0.38, 2.24], [backX, 2.18, 0], mat.case);        // above I/O and fan
    box(pcCase, [0.06, 1.52, 0.2], [backX, 1.23, -1.02], mat.case);
    box(pcCase, [0.06, 1.52, 0.1], [backX, 1.23, -0.37], mat.case);
    box(pcCase, [0.06, 1.52, 0.34], [backX, 1.23, 0.95], mat.case);
    box(pcCase, [0.06, 1.7, 0.2], [backX, -0.38, -1.02], mat.case);
    box(pcCase, [0.06, 1.7, 1.42], [backX, -0.38, 0.41], mat.case);
    box(pcCase, [0.06, 0.12, 2.24], [backX, 0.47, 0], mat.case);
    box(pcCase, [0.06, 0.14, 2.24], [backX, -1.28, 0], mat.case);
    box(pcCase, [0.06, 0.96, 0.4], [backX, -1.83, -0.95], mat.case);    // beside PSU
    box(pcCase, [0.06, 0.96, 0.4], [backX, -1.83, 0.95], mat.case);

    // Fan exhaust grille.
    const grille = mat.mesh.clone();
    grille.alphaMap = honeycombAlpha(5, 12);
    clickThrough(box(pcCase, [0.012, 1.52, 1.1], [backX, 1.23, 0.23], grille));

    // Expansion slot covers with thumbscrews.
    for (let i = 0; i < 7; i++) {
        const y = 0.3 - i * 0.22;
        rbox(pcCase, [0.025, 0.17, 0.54], [backX - 0.025, y, -0.62], mat.metal, 0.01);
        for (let s = 0; s < 4; s++) {
            box(pcCase, [0.012, 0.03, 0.08], [backX - 0.04, y, -0.8 + s * 0.12], mat.rubber);
        }
        cyl(pcCase, 0.04, 0.06, [backX - 0.05, y, -0.3], mat.silver, 'x', 14);
    }

    // Front: brushed pillars around a smoked glass intake panel.
    rbox(pcCase, [0.14, 4.8, 0.2], [2.25, 0, -1.06], mat.case, 0.06);
    rbox(pcCase, [0.14, 4.8, 0.14], [2.25, 0, 1.08], mat.case, 0.06);
    rbox(pcCase, [0.14, 0.34, 2.3], [2.25, 2.23, 0], mat.case, 0.06);
    rbox(pcCase, [0.14, 0.34, 2.3], [2.25, -2.23, 0], mat.case, 0.06);

    const frontGlass = box(pcCase, [0.035, 4.14, 1.94], [2.28, 0, 0.03], mat.glass);

    // Back corner post next to the side glass.
    rbox(pcCase, [0.1, 4.8, 0.09], [-2.25, 0, 1.1], mat.case, 0.04);

    // Front and top panels never block clicks on parts behind them.
    clickThrough(topMesh, frontGlass);

    // PSU shroud.
    rbox(pcCase, [3.9, 0.06, 2.05], [-0.28, -1.27, -0.03], mat.case, 0.025);
    box(pcCase, [3.9, 1.0, 0.05], [-0.28, -1.8, 0.98], mat.case);
    box(pcCase, [0.05, 1.04, 2.05], [1.66, -1.79, -0.03], mat.case);

    decal(
        pcCase,
        textTexture(['P11  WORKSTATION'], { color: '#b8c0cc', font: 'bold 46px Arial' }),
        1.5, 0.38, [0.35, -1.76, 1.009]
    );

    // Angled vent slots on the shroud face.
    for (let i = 0; i < 12; i++) {
        box(pcCase, [0.04, 0.5, 0.012], [-1.85 + i * 0.1, -1.8, 1.008], mat.rubber, [0, 0, -0.5]);
    }

    // Light strips along the shroud and the front edge.
    box(pcCase, [3.7, 0.022, 0.025], [-0.3, -1.3, 1.01], mat.ledStrip);
    box(pcCase, [0.025, 3.5, 0.025], [2.16, 0.45, -0.99], mat.ledStrip);

    // Cable grommet in the shroud for the graphics power lead.
    rbox(pcCase, [0.55, 0.04, 0.2], [0.55, -1.235, 0.78], mat.rubber, 0.015);

    // Top I/O strip behind the ports and button.
    rbox(pcCase, [0.78, 0.035, 1.5], [1.82, 2.46, 0.15], mat.plastic, 0.015);

    // ------------------------------------------------------------
    // FEET
    // ------------------------------------------------------------

    const feet = group('case_feet');

    for (const x of [-1.75, 1.75]) {
        for (const z of [-0.75, 0.75]) {
            cyl(feet, 0.2, 0.09, [x, -2.445, z], mat.silver, 'y', 32);
            cyl(feet, 0.175, 0.06, [x, -2.52, z], mat.rubber, 'y', 32);
        }
    }

    // ------------------------------------------------------------
    // MOTHERBOARD
    // ------------------------------------------------------------

    const motherboard = group('motherboard');

    const BX = -0.91;       // board centre
    const BY = 0.43;
    const BZ = -0.84;       // board centre, front face at -0.81

    box(motherboard, [2.44, 3.05, 0.012], [BX, BY, -0.818], mat.board);
    box(motherboard, [2.44, 3.05, 0.045], [BX, BY, -0.848], mat.chip);

    // Mounting screws with plated rings.
    for (const x of [-2.04, -0.95, 0.2]) {
        for (const y of [-1.0, 0.3, 1.86]) {
            torus(motherboard, 0.045, 0.01, [x, y, -0.81], mat.silver);
            screw(motherboard, [x, y, -0.8], 'z', 0.028);
        }
    }

    // CPU socket frame.
    rbox(motherboard, [0.72, 0.78, 0.04], [-0.98, 1.05, -0.79], mat.silver, 0.015);

    // Chokes around the socket.
    for (let i = 0; i < 7; i++) {
        rbox(motherboard, [0.12, 0.12, 0.1], [-1.5, 0.55 + i * 0.165, -0.76], mat.capacitor, 0.015);
    }
    for (let i = 0; i < 5; i++) {
        rbox(motherboard, [0.12, 0.12, 0.1], [-1.3 + i * 0.165, 1.6, -0.76], mat.capacitor, 0.015);
    }

    // DIMM slots with latches.
    for (let i = 0; i < 4; i++) {
        const x = -0.27 + i * 0.13;
        rbox(motherboard, [0.07, 1.42, 0.07], [x, 1.02, -0.775],
            i % 2 ? mat.plastic : mat.shroud, 0.012);
        for (const y of [0.27, 1.77]) {
            rbox(motherboard, [0.08, 0.1, 0.13], [x, y, -0.75], mat.plastic, 0.02);
        }
    }

    // 24-pin socket.
    rbox(motherboard, [0.13, 0.55, 0.15], [0.22, 0.62, -0.74], mat.plastic, 0.012);
    // CPU power socket.
    rbox(motherboard, [0.34, 0.12, 0.15], [-1.78, 1.86, -0.74], mat.plastic, 0.012);

    // SATA ports on the board edge.
    for (let i = 0; i < 4; i++) {
        rbox(motherboard, [0.2, 0.11, 0.11], [0.21, -0.42 - i * 0.14, -0.755], mat.plastic, 0.01);
        box(motherboard, [0.012, 0.08, 0.04], [0.312, -0.42 - i * 0.14, -0.75], mat.rubber);
    }

    // Coin cell in its holder.
    cyl(motherboard, 0.13, 0.03, [-0.72, -0.66, -0.79], mat.plastic, 'z', 32);
    cyl(motherboard, 0.1, 0.025, [-0.72, -0.66, -0.768], mat.silver, 'z', 32);

    // Pin headers along the bottom edge.
    const pins = [];
    for (const hx of [-1.55, -1.15, -0.65, -0.2, 0.05]) {
        rbox(motherboard, [0.22, 0.07, 0.04], [hx, -1.0, -0.79], mat.plastic, 0.008);
        for (let p = 0; p < 5; p++) {
            for (const dy of [-0.016, 0.016]) {
                pins.push([[hx - 0.08 + p * 0.04, -1.0 + dy, -0.745]]);
            }
        }
    }
    instances(motherboard, new THREE.BoxGeometry(0.01, 0.01, 0.07), mat.gold, pins);

    // Surface-mount parts, scattered on a fixed pattern.
    const smd = [];
    const smdLight = [];
    for (let i = 0; i < 240; i++) {
        const x = -2.05 + ((i * 0.6180339) % 1) * 2.25;
        const y = -0.98 + ((i * 0.7548776) % 1) * 2.85;
        (i % 3 ? smd : smdLight).push([[x, y, -0.801], [0, 0, i % 2 ? Math.PI / 2 : 0]]);
    }
    instances(motherboard, new THREE.BoxGeometry(0.05, 0.024, 0.018), mat.chip, smd);
    instances(motherboard, new THREE.BoxGeometry(0.036, 0.02, 0.016), mat.gold, smdLight);

    // Controller chips.
    for (const [x, y, s] of [[-1.75, -0.15, 0.24], [-1.85, -0.78, 0.18], [-1.35, -0.72, 0.14]]) {
        box(motherboard, [s, s, 0.035], [x, y, -0.79], mat.chip);
        const legs = [];
        for (let k = 0; k < 6; k++) {
            const o = -s / 2 + 0.02 + k * (s - 0.04) / 5;
            legs.push([[x + o, y + s / 2 + 0.012, -0.803]], [[x + o, y - s / 2 - 0.012, -0.803]]);
        }
        instances(motherboard, new THREE.BoxGeometry(0.012, 0.026, 0.006), mat.silver, legs);
    }

    // Status LEDs.
    for (let i = 0; i < 4; i++) {
        box(motherboard, [0.03, 0.045, 0.02], [0.26, -0.99 + i * 0.075, -0.8], mat.rgb);
    }

    // Capacitors: aluminium cans with marked tops.
    const capacitors = group('motherboard_capacitors');

    const cans = [];
    for (let i = 0; i < 5; i++) cans.push([-1.98, -0.45 - i * 0.12, 0.045]);
    for (let i = 0; i < 4; i++) cans.push([-1.83, -0.5 - i * 0.12, 0.04]);
    for (let i = 0; i < 7; i++) cans.push([-1.38, 0.53 + i * 0.15, 0.042]);

    for (const [x, y, r] of cans) {
        cyl(capacitors, r, 0.13, [x, y, -0.745], mat.capacitor, 'z', 20);
        cyl(capacitors, r * 0.86, 0.008, [x, y, -0.676], mat.aluminium, 'z', 20);
    }

    // ------------------------------------------------------------
    // CPU AND TOWER COOLER
    // ------------------------------------------------------------

    const cpu = group('cpu');

    box(cpu, [0.45, 0.5, 0.03], [-0.98, 1.05, -0.765], mat.board);
    rbox(cpu, [0.34, 0.38, 0.04], [-0.98, 1.05, -0.735], mat.nickel, 0.012);

    const cooler = group('cpu_cooler');

    // Copper-and-nickel contact block.
    rbox(cooler, [0.5, 0.5, 0.12], [-0.98, 1.05, -0.65], mat.nickel, 0.025);
    rbox(cooler, [0.56, 0.3, 0.06], [-0.98, 1.05, -0.58], mat.aluminium, 0.02);

    // Thin aluminium fins.
    const fins = [];
    for (let i = 0; i < 34; i++) fins.push([[-0.99, 0.5 + i * 0.033, -0.01]]);
    instances(cooler, new THREE.BoxGeometry(0.5, 0.009, 1.0), mat.aluminium, fins);

    // Top plate.
    rbox(cooler, [0.54, 0.05, 1.04], [-0.99, 1.65, -0.01], mat.shroud, 0.02);
    decal(cooler, textTexture(['P11 AIR'], { width: 256, height: 96, font: 'bold 44px Arial' }),
        0.46, 0.17, [-0.99, 1.677, 0], [-Math.PI / 2, 0, Math.PI / 2]);

    // Heat pipes: up from the base and through the fin stack.
    for (const x of [-1.14, -0.84]) {
        for (const z of [-0.28, -0.04, 0.2]) {
            tube(cooler, [
                [-0.98, 1.05, -0.66], [x, 0.82, -0.58], [x, 0.58, -0.42],
                [x, 0.5, z - 0.08], [x, 0.58, z], [x, 1.1, z], [x, 1.7, z]
            ], 0.027, mat.copper, 48);
            add(cooler, new THREE.SphereGeometry(0.03, 14, 10), mat.nickel, [x, 1.705, z]);
        }
    }

    makeFan('cpu_fan', [-0.6, 1.07, -0.01], 0.56, [0, Math.PI / 2, 0], { depth: 0.22 });

    // ------------------------------------------------------------
    // RAM
    // ------------------------------------------------------------

    const ram = group('ram');

    for (let i = 0; i < 4; i++) {

        const x = -0.27 + i * 0.13;
        const stick = new THREE.Group();
        stick.userData.componentId = 'ram';
        // Stick drawn in its own plane: u = height off the board,
        // v = length of the module.
        stick.position.set(x, 1.02, -0.74);
        ram.add(stick);

        box(stick, [0.016, 1.33, 0.1], [0, 0, 0.05], mat.chip);

        // Gold contacts.
        const contacts = [];
        for (let k = 0; k < 40; k++) {
            contacts.push([[0, -0.62 + k * 0.0318, 0.012]]);
        }
        instances(stick, new THREE.BoxGeometry(0.022, 0.018, 0.045), mat.gold, contacts);

        // Angular heat spreader on both faces.
        extrude(
            stick,
            [
                [0.06, -0.66], [0.3, -0.66], [0.36, -0.52], [0.36, -0.2],
                [0.32, -0.12], [0.32, 0.12], [0.36, 0.2], [0.36, 0.52],
                [0.3, 0.66], [0.06, 0.66]
            ],
            0.064,
            mat.metal,
            [0, 0, 0],
            { rotation: [0, -Math.PI / 2, 0] }
        );

        // Side inlay: visible on the stick facing the glass edge.
        for (const side of [-1, 1]) {
            extrude(
                stick,
                [[0.11, -0.52], [0.24, -0.45], [0.27, 0.4], [0.2, 0.52], [0.13, 0.46]],
                0.006,
                mat.dark,
                [side * 0.034, 0, 0],
                { rotation: [0, -Math.PI / 2, 0], bevel: 0 }
            );
        }

        // Light bar along the top edge.
        rbox(stick, [0.07, 1.14, 0.1], [0, 0, 0.405], mat.ramBar, 0.025);
        rbox(stick, [0.074, 0.14, 0.11], [0, -0.58, 0.395], mat.metal, 0.015);
        rbox(stick, [0.074, 0.14, 0.11], [0, 0.58, 0.395], mat.metal, 0.015);

        decal(stick, textTexture(['DDR5  32GB'], { width: 512, height: 80, font: 'bold 52px Arial' }),
            0.66, 0.1, [0.039, -0.02, 0.18], [Math.PI / 2, Math.PI / 2, 0]);
    }

    // ------------------------------------------------------------
    // HEATSINKS
    // ------------------------------------------------------------

    // Rear I/O cover plus VRM heatsinks.
    const vrm = group('vrm_heatsink');

    extrude(vrm, [[-2.14, 0.5], [-1.68, 0.62], [-1.6, 0.74], [-1.6, 1.7], [-1.72, 1.82], [-2.14, 1.82]],
        0.34, mat.shroud, [0, 0, -0.64], { bevel: 0.035 });

    for (let i = 0; i < 8; i++) {
        rbox(vrm, [0.025, 0.95, 0.05], [-1.67 - i * 0.055, 1.18, -0.455], mat.metal, 0.008);
    }

    for (let i = 0; i < 10; i++) {
        rbox(vrm, [0.055, 0.17, 0.3], [-1.38 + i * 0.095, 1.81, -0.66], mat.shroud, 0.012);
    }
    rbox(vrm, [0.95, 0.17, 0.08], [-0.95, 1.81, -0.77], mat.shroud, 0.02);

    decal(vrm, textTexture(['P11'], { width: 256, height: 128, font: 'italic bold 90px Arial' }),
        0.34, 0.17, [-1.93, 0.76, -0.458], [0, 0, Math.PI / 2]);

    const chipset = group('chipset_heatsink');

    extrude(chipset,
        [[-0.55, -0.92], [0.0, -0.92], [0.08, -0.82], [0.08, -0.55], [-0.43, -0.55], [-0.55, -0.67]],
        0.13, mat.shroud, [0, 0, -0.745], { bevel: 0.025 });
    for (let i = 0; i < 4; i++) {
        box(chipset, [0.34, 0.014, 0.008], [-0.22, -0.82 + i * 0.065, -0.676], mat.silver);
    }
    box(chipset, [0.05, 0.28, 0.01], [-0.49, -0.76, -0.676], mat.ledStrip);

    // ------------------------------------------------------------
    // EXPANSION SLOTS AND STORAGE
    // ------------------------------------------------------------

    const pcieSlots = group('pcie_slots');

    for (const [y, w, armoured] of [[-0.35, 1.7, true], [-0.66, 0.65, false], [-0.9, 1.7, false]]) {
        const x = -1.15 - (1.7 - w) / 2;
        rbox(pcieSlots, [w, 0.075, 0.1], [x, y, -0.76], armoured ? mat.silver : mat.plastic, 0.012);
        box(pcieSlots, [w - 0.12, 0.018, 0.008], [x, y, -0.707], mat.rubber);
        rbox(pcieSlots, [0.12, 0.1, 0.13], [x + w / 2 + 0.07, y, -0.745], mat.plastic, 0.02);
    }

    const nvme = group('nvme_ssd');

    rbox(nvme, [0.92, 0.22, 0.025], [-0.98, 0.2, -0.79], mat.chip, 0.006);
    rbox(nvme, [0.82, 0.24, 0.07], [-1.0, 0.2, -0.745], mat.metal, 0.025);
    decal(nvme, textTexture(['NVMe  M.2'], { width: 512, height: 112, font: 'bold 62px Arial' }),
        0.62, 0.136, [-1.0, 0.2, -0.707]);
    screw(nvme, [-0.55, 0.2, -0.74], 'z', 0.035);

    // 2.5-inch drive mounted on top of the shroud.
    const ssd = group('storage_ssd');

    rbox(ssd, [0.82, 0.08, 0.7], [1.03, -1.19, 0.3], mat.aluminium, 0.025);
    decal(ssd, textTexture([['SOLID STATE', 'bold 56px Arial'], ['1 TB  SATA', '40px Arial']],
        { width: 512, height: 384, background: '#15171b' }),
        0.64, 0.52, [1.03, -1.147, 0.3], [-Math.PI / 2, 0, 0], { opaque: true });
    for (const x of [0.67, 1.39]) {
        for (const z of [0.02, 0.58]) cyl(ssd, 0.022, 0.012, [x, -1.146, z], mat.nickel, 'y', 12);
    }

    // ------------------------------------------------------------
    // GRAPHICS CARD
    // ------------------------------------------------------------

    const gpu = group('gpu');

    const GY = -0.36;

    // Circuit board and PCIe edge fingers.
    box(gpu, [2.95, 0.03, 1.2], [-0.66, GY + 0.1, -0.15], mat.chip);
    const fingers = [];
    for (let i = 0; i < 34; i++) fingers.push([[-1.9 + i * 0.043, GY + 0.1, -0.765]]);
    instances(gpu, new THREE.BoxGeometry(0.026, 0.036, 0.1), mat.gold, fingers);

    // Backplate on top, with cut-outs and fasteners.
    extrude(gpu,
        [[-2.14, -0.62], [0.82, -0.62], [0.9, -0.5], [0.9, 0.5], [0.76, 0.62], [-2.14, 0.62]],
        0.045, mat.metal, [0, GY + 0.15, -0.1],
        { rotation: [Math.PI / 2, 0, 0] });

    for (let i = 0; i < 9; i++) {
        box(gpu, [0.05, 0.006, 0.62], [0.12 + i * 0.075, GY + 0.176, -0.05], mat.rubber, [0, 0.55, 0]);
    }
    for (const x of [-2.0, -1.2, -0.7, 0.72]) {
        for (const z of [-0.55, 0.38]) cyl(gpu, 0.028, 0.012, [x, GY + 0.176, z], mat.nickel, 'y', 12);
    }
    decal(gpu, textTexture(['P11 GRAPHICS'], { font: 'italic bold 58px Arial' }),
        1.15, 0.29, [-1.2, GY + 0.178, -0.05], [-Math.PI / 2, 0, 0]);

    // Heatsink fins visible between backplate and shroud.
    const gpuFins = [];
    for (let i = 0; i < 70; i++) gpuFins.push([[-2.08 + i * 0.0422, GY - 0.015, -0.08]]);
    instances(gpu, new THREE.BoxGeometry(0.012, 0.19, 1.1), mat.aluminium, gpuFins);

    for (let i = 0; i < 4; i++) {
        tube(gpu, [
            [-2.0, GY - 0.02 - (i % 2) * 0.05, 0.28 + i * 0.07],
            [-0.7, GY - 0.02 - (i % 2) * 0.05, 0.3 + i * 0.07],
            [0.6, GY + 0.0, 0.28 + i * 0.07],
            [0.88, GY + 0.04, 0.12 + i * 0.07]
        ], 0.026, mat.copper, 32);
    }

    // Fan shroud: a plate with three openings on the underside.
    const holes = [-1.64, -0.66, 0.32].map((x) => circleHole(x, 0, 0.45));
    extrude(gpu,
        [[-2.14, -0.5], [-2.02, -0.65], [0.76, -0.65], [0.92, -0.45],
            [0.92, 0.45], [0.76, 0.65], [-2.02, 0.65], [-2.14, 0.5]],
        0.08, mat.gpu, [0, GY - 0.15, -0.1],
        { holes, rotation: [Math.PI / 2, 0, 0], bevel: 0.018 });

    // Side face seen through the glass.
    extrude(gpu,
        [[-2.14, -0.19], [0.8, -0.19], [0.92, -0.08], [0.92, 0.04], [0.72, 0.1],
            [-0.5, 0.1], [-0.6, 0.03], [-1.9, 0.03], [-2.0, 0.1], [-2.14, 0.1]],
        0.07, mat.gpu, [0, GY, 0.52], { bevel: 0.016 });

    box(gpu, [1.2, 0.022, 0.012], [-1.25, GY - 0.035, 0.562], mat.ledStrip);
    decal(gpu, textTexture(['P11 RTX'], { width: 512, height: 112, font: 'italic bold 78px Arial' }),
        0.56, 0.122, [-1.25, GY - 0.115, 0.558]);
    for (const x of [-2.04, 0.8]) screw(gpu, [x, GY - 0.12, 0.558], 'z', 0.03);

    // Metal slot bracket at the back of the case.
    box(gpu, [0.035, 0.5, 1.15], [-2.17, GY - 0.02, -0.18], mat.nickel);
    for (let i = 0; i < 3; i++) {
        box(gpu, [0.02, 0.07, 0.2], [-2.195, GY - 0.08, -0.6 + i * 0.27], mat.rubber);
    }

    // Power socket on the side edge.
    rbox(gpu, [0.4, 0.13, 0.14], [0.45, GY + 0.07, 0.52], mat.plastic, 0.012);

    // Support strut under the free end of the card.
    box(gpu, [0.07, 0.08, 1.55], [0.82, GY - 0.24, -0.35], mat.silver);

    // The three fans, facing down.
    [-1.64, -0.66, 0.32].forEach((x, i) => {
        makeFan(`gpu_fan_${i + 1}`, [x, GY - 0.15, -0.1], 0.46, [Math.PI / 2, 0, 0],
            { depth: 0.1, blades: 11 });
    });

    // ------------------------------------------------------------
    // POWER SUPPLY
    // ------------------------------------------------------------

    const psu = group('psu');

    rbox(psu, [1.6, 0.86, 1.5], [-1.45, -1.83, 0], mat.dark, 0.04);
    decal(psu, textTexture(
        [['P11 POWER  750W', 'bold 52px Arial'], ['80 PLUS GOLD  |  100-240V', '32px Arial']],
        { width: 640, height: 256, background: '#a9873c', color: '#141414' }),
        1.1, 0.44, [-1.4, -1.83, 0.753], null, { opaque: true });

    // Rear face, flush with the case back.
    box(psu, [0.05, 0.9, 1.5], [-2.265, -1.83, 0], mat.metal);
    clickThrough(box(psu, [0.012, 0.74, 0.7], [-2.296, -1.83, -0.34], grille));

    makeFan('psu_fan', [-1.35, -1.375, 0], 0.5, [-Math.PI / 2, 0, 0], { depth: 0.07, blades: 7 });

    for (let i = 1; i <= 4; i++) {
        torus(psu, i * 0.115, 0.008, [-1.35, -1.325, 0], mat.silver, [Math.PI / 2, 0, 0]);
    }

    // Modular sockets on the inner face.
    for (let i = 0; i < 3; i++) {
        for (let j = 0; j < 2; j++) {
            rbox(psu, [0.05, 0.14, 0.3], [-0.63, -1.67 - j * 0.3, -0.45 + i * 0.45], mat.plastic, 0.01);
        }
    }

    // Rocker switch. The holder turns the lever so that it faces
    // out of the back and rocks about its own horizontal axis.
    const psuSwitch = group('psu_switch');

    const rocker = new THREE.Group();
    rocker.userData.componentId = 'psu_switch';
    rocker.position.set(-2.315, -1.83, 0.55);
    rocker.rotation.y = -Math.PI / 2;
    psuSwitch.add(rocker);

    extrude(rocker, [[-0.13, -0.17], [0.13, -0.17], [0.13, 0.17], [-0.13, 0.17]],
        0.04, mat.silver, [0, 0, 0],
        { holes: [rectHole(0.16, 0.24)] });

    const psuLever = rbox(rocker, [0.15, 0.23, 0.09], [0, 0, 0.015], mat.gold, 0.025);
    psuLever.rotation.x = 0.25;

    decal(psuLever, textTexture([['I', 'bold 80px Arial'], ['O', 'bold 80px Arial']],
        { width: 128, height: 220, color: '#161616' }),
        0.1, 0.18, [0, 0, 0.047]);

    psuSwitch.userData.toggleLever = psuLever;

    function rectHole(w, h) {
        return new THREE.Path([
            new THREE.Vector2(-w / 2, -h / 2), new THREE.Vector2(-w / 2, h / 2),
            new THREE.Vector2(w / 2, h / 2), new THREE.Vector2(w / 2, -h / 2)
        ]);
    }

    // Mains lead: moulded IEC plug and a cable down to the desk.
    const powerCable = group('power_cable');

    // The plug is what gets outlined and what marks the empty
    // socket; the long lead would make both boxes far too big.
    const plug = new THREE.Group();
    plug.userData.componentId = 'power_cable';
    powerCable.add(plug);
    powerCable.userData.focus = plug;

    rbox(plug, [0.09, 0.27, 0.35], [-2.33, -1.83, 0.15], mat.dark, 0.02);
    rbox(plug, [0.28, 0.25, 0.33], [-2.5, -1.83, 0.15], mat.rubber, 0.07);
    for (let i = 0; i < 3; i++) {
        torus(plug, 0.085 - i * 0.008, 0.016, [-2.66 - i * 0.055, -1.83, 0.15],
            mat.rubber, [0, Math.PI / 2, 0]);
    }
    tube(powerCable, [
        [-2.6, -1.83, 0.15], [-3.05, -1.9, 0.14], [-3.4, -2.3, 0.05],
        [-3.7, -2.485, -0.25], [-3.65, -2.485, -1.3], [-4.2, -2.485, -2.4],
        [-4.55, -2.4, -3.1], [-4.78, -1.85, -3.5], [-4.88, -1.84, -3.75],
        [-4.88, -2.05, -3.8]
    ], 0.065, mat.rubber, 128);

    // Wall-side plug, seated in the power strip.
    cyl(powerCable, 0.17, 0.2, [-4.88, -2.1, -3.8], mat.rubber);

    // ------------------------------------------------------------
    // CASE FANS
    // ------------------------------------------------------------

    const toFront = [0, Math.PI / 2, 0];

    makeFan('front_fan_1', [2.04, 1.42, 0], 0.6, toFront);
    makeFan('front_fan_2', [2.04, 0.18, 0], 0.6, toFront);
    makeFan('front_fan_3', [2.04, -1.06, 0], 0.6, toFront);
    makeFan('rear_fan', [-2.1, 1.22, 0.24], 0.6, toFront);
    makeFan('top_fan_1', [-0.62, 2.22, 0.14], 0.6, [Math.PI / 2, 0, 0]);
    makeFan('top_fan_2', [0.67, 2.22, 0.14], 0.6, [Math.PI / 2, 0, 0]);

    // ------------------------------------------------------------
    // INTERNAL CABLES
    // ------------------------------------------------------------

    makeCable('cable_24pin', [
        [0.28, 0.62, -0.7], [0.4, 0.62, -0.55], [0.55, 0.65, -0.6],
        [0.57, 0.8, -0.85], [0.56, 0.9, -1.03]
    ], { lanes: 12, across: [0, 1, 0], up: [0, 0, 1] });

    makeCable('cable_cpu', [
        [-1.78, 1.9, -0.68], [-1.76, 1.98, -0.55], [-1.68, 2.11, -0.62],
        [-1.58, 2.13, -0.86], [-1.55, 2.12, -1.03]
    ], { lanes: 4, across: [1, 0, 0], up: [0, 1, 0] });

    makeCable('cable_gpu', [
        [0.45, GY + 0.07, 0.62], [0.48, GY + 0.04, 0.82], [0.62, GY - 0.22, 0.88],
        [0.62, -0.95, 0.83], [0.55, -1.2, 0.78]
    ], { lanes: 6, across: [1, 0, 0], up: [0, 0, 1] });

    // ------------------------------------------------------------
    // PORTS AND POWER BUTTON
    // ------------------------------------------------------------

    const frontIO = group('front_io');

    for (let i = 0; i < 2; i++) {
        const z = -0.35 + i * 0.28;
        rbox(frontIO, [0.14, 0.03, 0.2], [1.82, 2.485, z], mat.silver, 0.008);
        box(frontIO, [0.07, 0.012, 0.15], [1.82, 2.498, z], mat.usb);
    }
    rbox(frontIO, [0.09, 0.03, 0.15], [1.82, 2.485, 0.2], mat.silver, 0.014);
    box(frontIO, [0.025, 0.012, 0.1], [1.82, 2.498, 0.2], mat.rubber);
    torus(frontIO, 0.05, 0.016, [1.82, 2.488, 0.43], mat.gold, [Math.PI / 2, 0, 0]);
    cyl(frontIO, 0.035, 0.012, [1.82, 2.483, 0.43], mat.rubber);

    const rearIO = group('rear_io');

    box(rearIO, [0.02, 1.46, 0.4], [-2.255, 1.22, -0.645], mat.metal);

    const port = (y, h, w, inner = mat.rubber) => {
        rbox(rearIO, [0.1, h, w], [-2.29, y, -0.645], mat.silver, 0.01);
        box(rearIO, [0.012, h * 0.55, w * 0.75], [-2.343, y, -0.645], inner);
    };

    port(1.82, 0.09, 0.2);
    port(1.67, 0.07, 0.28, mat.usb);
    port(1.55, 0.07, 0.28, mat.usb);
    port(1.34, 0.18, 0.28);
    port(1.14, 0.07, 0.28);
    port(1.02, 0.07, 0.28);
    for (let i = 0; i < 3; i++) {
        for (let j = 0; j < 2; j++) {
            torus(rearIO, 0.04, 0.014, [-2.3, 0.83 - i * 0.12, -0.72 + j * 0.15],
                [mat.gold, mat.usb, mat.silver][i], [0, Math.PI / 2, 0]);
        }
    }

    const powerButton = group('power_button');

    cyl(powerButton, 0.17, 0.05, [1.82, 2.495, 0.72], mat.silver, 'y', 40);
    cyl(powerButton, 0.115, 0.07, [1.82, 2.52, 0.72], mat.aluminium, 'y', 40);
    torus(powerButton, 0.14, 0.014, [1.82, 2.524, 0.72], mat.powerRing, [Math.PI / 2, 0, 0]);
    decal(powerButton, textTexture(['⏻'], { width: 128, height: 128, color: '#15171a' }),
        0.13, 0.13, [1.82, 2.557, 0.72], [-Math.PI / 2, 0, Math.PI / 2]);

    // ------------------------------------------------------------
    // GLASS SIDE PANEL
    // ------------------------------------------------------------

    const glass = group('glass_panel');

    box(glass, [4.44, 4.66, 0.035], [0, 0.02, 1.18], mat.glass);

    // Black printed border, as on real tempered-glass panels.
    box(glass, [4.44, 0.26, 0.012], [0, 2.22, 1.2], mat.ink);
    box(glass, [4.44, 0.26, 0.012], [0, -2.18, 1.2], mat.ink);
    box(glass, [0.2, 4.14, 0.012], [-2.12, 0.02, 1.2], mat.ink);
    box(glass, [0.2, 4.14, 0.012], [2.12, 0.02, 1.2], mat.ink);

    decal(glass, textTexture(['TEMPERED GLASS'], { color: '#59616d', font: '40px Arial' }),
        0.9, 0.225, [0, -2.18, 1.208]);

    // Four knurled hex bolts holding the glass.
    const CASE_BOLT_IDS = [];

    [[-2.1, 2.2], [2.1, 2.2], [-2.1, -2.16], [2.1, -2.16]].forEach(([x, y], index) => {

        const boltId = `case_bolt_${index + 1}`;
        CASE_BOLT_IDS.push(boltId);

        const bolt = group(boltId, [x, y, 1.215]);

        torus(bolt, 0.083, 0.014, [0, 0, 0.008], mat.rubber);
        cyl(bolt, 0.082, 0.025, [0, 0, 0.018], mat.silver, 'z', 40);
        cyl(bolt, 0.065, 0.055, [0, 0, 0.055], mat.nickel, 'z', 6);
        cyl(bolt, 0.028, 0.012, [0, 0, 0.083], mat.chip, 'z', 6);
    });

    // Join static meshes. Rotors, the PSU rocker and the power
    // plug stay separate because they move or are outlined alone.
    const separate = new Set([
        ...movingParts.keys(), psuLever, powerCable.userData.focus
    ]);

    for (const component of Object.values(components)) {
        mergeStatic(component, separate);
    }

    for (const part of [...movingParts.keys(), powerCable.userData.focus]) {
        mergeStatic(part);
    }

    return {
        modelRoot,
        components,
        movingParts,
        CASE_BOLT_IDS
    };
}
