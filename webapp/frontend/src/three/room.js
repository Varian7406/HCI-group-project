// ============================================================
// BACKGROUND: A BUILD BENCH IN A STUDY AT DUSK
// ============================================================
// Same scale as the PC (1 unit = 100 mm), so the desk, keyboard,
// monitor and mug are life-sized next to the tower.

import * as THREE from 'three';
import { mat, canvasTexture, textTexture, seededRandom, rgbMats } from './materials.js';
import {
    add, box, rbox, cyl, torus, tube, extrude, decal, instances
} from './shapes.js';
import { mergeStatic } from './merge.js';
import { quality } from './quality.js';
import { PC_BASE_Y } from './pc.js';

export const DESK_Y = PC_BASE_Y;

const FLOOR_Y = DESK_Y - 7.5;
const BACK_Z = -9;
const SIDE_X = 15;

export function buildRoom(scene) {

    const random = seededRandom(23);
    const std = (parameters) => new THREE.MeshStandardMaterial(parameters);

    scene.background = new THREE.Color(0x0e1118);
    scene.fog = new THREE.Fog(0x0e1118, 40, 75);

    // ------------------------------------------------------------
    // TEXTURES
    // ------------------------------------------------------------

    // Planks with grain, used for the desk and the floor.
    const wood = (base, planks, repeat) => canvasTexture(1024, 1024, (g, w, h) => {

        const ph = h / planks;

        for (let p = 0; p < planks; p++) {

            const shade = 0.86 + random() * 0.28;
            g.fillStyle = `rgb(${base.map((c) => Math.round(c * shade)).join(',')})`;
            g.fillRect(0, p * ph, w, ph);

            g.save();
            g.beginPath();
            g.rect(0, p * ph, w, ph);
            g.clip();

            const phase = random() * 10;

            for (let i = 0; i < 70; i++) {
                const y = p * ph + random() * ph;
                g.strokeStyle = `rgba(${random() < 0.75 ? '25,13,5' : '255,215,165'},${0.04 + random() * 0.14})`;
                g.lineWidth = 0.5 + random() * 2.2;
                g.beginPath();
                for (let x = 0; x <= w; x += 24) {
                    g.lineTo(x, y + Math.sin(x * 0.007 + phase + i * 0.13) * 9 + random() * 1.5);
                }
                g.stroke();
            }

            g.restore();

            g.fillStyle = 'rgba(10,5,2,0.55)';
            g.fillRect(0, p * ph, w, 2);
        }

    }, { repeat });

    const plaster = canvasTexture(512, 512, (g) => {
        g.fillStyle = '#3a4350';
        g.fillRect(0, 0, 512, 512);
        for (let i = 0; i < 9000; i++) {
            const v = random() < 0.5 ? 255 : 0;
            g.fillStyle = `rgba(${v},${v},${v},${0.015 + random() * 0.04})`;
            g.fillRect(random() * 512, random() * 512, 1 + random() * 3, 1 + random() * 3);
        }
    }, { repeat: [5, 3] });

    // City at dusk, seen through the window.
    const city = canvasTexture(1024, 768, (g, w, h) => {

        const sky = g.createLinearGradient(0, 0, 0, h);
        sky.addColorStop(0, '#101a3a');
        sky.addColorStop(0.45, '#3b3d74');
        sky.addColorStop(0.72, '#b0607a');
        sky.addColorStop(0.86, '#f09a63');
        g.fillStyle = sky;
        g.fillRect(0, 0, w, h);

        for (let i = 0; i < 160; i++) {
            g.fillStyle = `rgba(255,255,255,${random() * 0.7})`;
            g.fillRect(random() * w, random() * h * 0.4, 1.6, 1.6);
        }

        for (const [color, base, spread] of [['#2a2b48', 230, 170], ['#12141f', 120, 190]]) {
            let x = -10;
            while (x < w) {
                const bw = 38 + random() * 90;
                const bh = base + random() * spread;
                g.fillStyle = color;
                g.fillRect(x, h - bh, bw, bh);
                for (let wy = h - bh + 10; wy < h - 12; wy += 17) {
                    for (let wx = x + 7; wx < x + bw - 10; wx += 14) {
                        if (random() < 0.2) {
                            g.fillStyle = random() < 0.75 ? '#ffd58a' : '#a9d6ff';
                            g.fillRect(wx, wy, 5, 8);
                        }
                    }
                }
                x += bw + random() * 8;
            }
        }
    });

    const screen = canvasTexture(1024, 576, (g, w, h) => {

        const bg = g.createLinearGradient(0, 0, w, h);
        bg.addColorStop(0, '#0b1730');
        bg.addColorStop(1, '#15324a');
        g.fillStyle = bg;
        g.fillRect(0, 0, w, h);

        g.fillStyle = 'rgba(255,255,255,0.06)';
        g.fillRect(36, 40, 600, 460);
        g.fillRect(668, 40, 320, 215);
        g.fillRect(668, 285, 320, 215);
        g.fillRect(0, 534, w, 42);

        g.font = 'bold 30px monospace';
        g.fillStyle = '#7fd8ff';
        g.fillText('BUILD NOTES', 66, 90);
        g.font = '23px monospace';

        ['> power down fully', '> switch PSU to O', '> unplug mains lead',
            '> ground yourself', '> handle by the edges', '> check every latch', '_']
            .forEach((line, i) => {
                g.fillStyle = i % 3 === 2 ? '#c8f29a' : '#cfd8e6';
                g.fillText(line, 66, 150 + i * 47);
            });

        g.strokeStyle = '#56e0a0';
        g.lineWidth = 3;
        g.beginPath();
        for (let x = 0; x <= 290; x += 10) {
            g.lineTo(683 + x, 180 - Math.sin(x / 32) * 24 - random() * 16);
        }
        g.stroke();

        for (let i = 0; i < 9; i++) {
            g.fillStyle = '#4c9ce0';
            const bh = 30 + random() * 130;
            g.fillRect(692 + i * 32, 480 - bh, 20, bh);
        }
    });

    const matTexture = canvasTexture(1024, 640, (g, w, h) => {
        g.fillStyle = '#1c4a5c';
        g.fillRect(0, 0, w, h);
        g.strokeStyle = 'rgba(190,230,240,0.17)';
        g.lineWidth = 1.5;
        for (let x = 0; x <= w; x += 32) {
            g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke();
        }
        for (let y = 0; y <= h; y += 32) {
            g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke();
        }
        g.strokeStyle = 'rgba(220,245,250,0.45)';
        g.lineWidth = 4;
        g.strokeRect(14, 14, w - 28, h - 28);
        g.fillStyle = 'rgba(230,248,252,0.75)';
        g.font = 'bold 26px Arial';
        g.fillText('⏚  ANTI-STATIC WORK MAT', 40, h - 40);
    });

    // Contact shadow: darkness right under an object.
    const blob = canvasTexture(128, 128, (g) => {
        const gradient = g.createRadialGradient(64, 64, 6, 64, 64, 63);
        gradient.addColorStop(0, 'rgba(0,0,0,0.6)');
        gradient.addColorStop(0.65, 'rgba(0,0,0,0.28)');
        gradient.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = gradient;
        g.fillRect(0, 0, 128, 128);
    });

    // A named, positioned prop.
    const prop = (position = [0, 0, 0], rotationY = 0, parent = scene) => {
        const g = new THREE.Group();
        g.position.set(...position);
        g.rotation.y = rotationY;
        parent.add(g);
        return g;
    };

    const shadow = (width, depth, x, z, y = DESK_Y + 0.006) => {
        const mesh = add(scene, new THREE.PlaneGeometry(width, depth),
            new THREE.MeshBasicMaterial({ map: blob, transparent: true, depthWrite: false }),
            [x, y, z], [-Math.PI / 2, 0, 0]);
        mesh.castShadow = false;
        return mesh;
    };

    // ------------------------------------------------------------
    // DESK AND FLOOR
    // ------------------------------------------------------------

    const deskMat = std({ map: wood([112, 74, 44], 5, [1.3, 1]), roughness: 0.48, metalness: 0.0 });
    const steel = std({ color: 0x17191d, metalness: 0.75, roughness: 0.45 });

    // Top surface sits just under the mat the PC stands on.
    rbox(scene, [19, 0.34, 10], [0, DESK_Y - 0.21, -0.8], deskMat, 0.08);

    for (const x of [-8.8, 8.8]) {
        for (const z of [-5.1, 3.5]) {
            rbox(scene, [0.4, 7.1, 0.4], [x, DESK_Y - 3.93, z], steel, 0.06);
        }
        box(scene, [0.3, 0.3, 8.6], [x, DESK_Y - 0.55, -0.8], steel);
    }

    const mat3 = add(scene, new THREE.PlaneGeometry(8.4, 5.2),
        std({ map: matTexture, roughness: 0.88 }),
        [-0.4, DESK_Y + 0.003, 0.15], [-Math.PI / 2, 0, 0]);
    mat3.castShadow = false;

    // the soft shadow under the PC (stretched when the PC is laid on its back)
    const pcShadow = shadow(6.6, 4.2, 0, 0);

    const floor = add(scene, new THREE.PlaneGeometry(80, 80),
        std({ map: wood([60, 44, 34], 8, [7, 7]), roughness: 0.55 }),
        [0, FLOOR_Y, 0], [-Math.PI / 2, 0, 0]);
    floor.castShadow = false;

    const rug = add(scene, new THREE.CircleGeometry(11, 64),
        std({ color: 0x35304a, roughness: 1 }),
        [0, FLOOR_Y + 0.02, 1.5], [-Math.PI / 2, 0, 0]);
    rug.castShadow = false;

    // ------------------------------------------------------------
    // THINGS ON THE DESK
    // ------------------------------------------------------------

    // Props tall or close enough to get between the camera and the
    // PC. Each hides while the camera is on its side of the desk.
    const blockers = [];

    // Monitor.
    const monitor = prop([5.4, DESK_Y, -4.1], -0.38);
    rbox(monitor, [2.4, 0.12, 1.5], [0, 0.06, -0.1], steel, 0.05);
    rbox(monitor, [0.45, 2.6, 0.16], [0, 1.35, -0.45], steel, 0.06, [-0.07, 0, 0]);
    rbox(monitor, [6.4, 3.7, 0.2], [0, 3.35, -0.28], mat.plastic, 0.06);
    add(monitor, new THREE.PlaneGeometry(6.18, 3.46),
        new THREE.MeshBasicMaterial({ map: screen, color: 0xc8c8c8 }), [0, 3.37, -0.175]);
    shadow(3.4, 2.2, 5.4, -4.2);
    blockers.push(monitor);

    // Keyboard with individual keycaps.
    const keyboard = prop([6.1, DESK_Y, 0.9], -0.5);
    rbox(keyboard, [4.3, 0.18, 1.55], [0, 0.1, 0], steel, 0.06);
    const keys = [];
    for (let row = 0; row < 5; row++) {
        for (let col = 0; col < 15; col++) {
            if (row === 4 && col > 3 && col < 10) continue;
            keys.push([[-1.96 + col * 0.28, 0.23, -0.57 + row * 0.285]]);
        }
    }
    instances(keyboard, new THREE.BoxGeometry(0.235, 0.12, 0.24),
        std({ color: 0x2a2f38, roughness: 0.6 }), keys);
    rbox(keyboard, [1.6, 0.12, 0.24], [-0.14, 0.23, 0.57], std({ color: 0x2a2f38, roughness: 0.6 }), 0.03);
    box(keyboard, [4.18, 0.025, 1.43], [0, 0.185, 0], mat.ledStrip);
    box(keyboard, [4.14, 0.032, 1.39], [0, 0.19, 0], steel);
    shadow(5.2, 2.2, 6.1, 0.9);

    const mouse = prop([8.2, DESK_Y, 2.2], -0.35);
    const mouseBody = add(mouse, new THREE.SphereGeometry(0.36, 32, 20, 0, Math.PI * 2, 0, Math.PI / 2),
        mat.plastic);
    mouseBody.scale.set(0.85, 0.7, 1.45);
    cyl(mouse, 0.065, 0.06, [0, 0.235, -0.22], mat.ledStrip, 'x', 20);
    shadow(1.1, 1.6, 8.2, 2.2);

    // Mug of coffee.
    const mug = prop([-6.8, DESK_Y, 1.9], 0.7);
    const ceramic = new THREE.MeshPhysicalMaterial({ color: 0xa8382f, roughness: 0.18, clearcoat: 1 });
    const profile = [[0, 0], [0.36, 0], [0.4, 0.04], [0.42, 0.95], [0.4, 0.97], [0.375, 0.95], [0.36, 0.1], [0, 0.1]]
        .map(([x, y]) => new THREE.Vector2(x, y));
    add(mug, new THREE.LatheGeometry(profile, 48), ceramic);
    torus(mug, 0.24, 0.065, [0.43, 0.5, 0], ceramic, [0, 0, -Math.PI / 2], Math.PI);
    cyl(mug, 0.37, 0.02, [0, 0.8, 0], std({ color: 0x241207, roughness: 0.15 }), 'y', 40);
    shadow(1.4, 1.4, -6.8, 1.9);

    // Screwdriver.  Sits well clear of the case footprint: laid on its
    // side the case reaches z 2.4 and the handle is 0.17 in radius, so the
    // old z 2.55 pushed the handle into the lying case's edge.
    const driver = prop([-3.4, DESK_Y + 0.17, 3.15], 0.35);
    cyl(driver, 0.17, 0.95, [0, 0, 0], std({ color: 0xe0601c, roughness: 0.42 }), 'x', 24);
    for (let i = 0; i < 4; i++) torus(driver, 0.172, 0.016, [-0.25 + i * 0.13, 0, 0], mat.rubber, [0, Math.PI / 2, 0]);
    cyl(driver, 0.09, 0.14, [0.53, 0, 0], mat.silver, 'x', 20);
    cyl(driver, 0.045, 1.0, [1.1, 0, 0], mat.nickel, 'x', 16);
    add(driver, new THREE.ConeGeometry(0.045, 0.14, 4), mat.metal, [1.67, 0, 0], [0, 0, -Math.PI / 2]);
    shadow(2.6, 0.7, -2.8, 2.95);

    // Magnetic parts tray with spare screws.
    const tray = prop([-5.3, DESK_Y, -0.2], 0.2);
    cyl(tray, 0.95, 0.07, [0, 0.035, 0], mat.aluminium, 'y', 48);
    torus(tray, 0.95, 0.055, [0, 0.1, 0], mat.silver, [Math.PI / 2, 0, 0]);
    // Spare screws lie in a tidy 4 x 3 grid with a little jitter in angle.
    // They used to be scattered at random: several crossed each other and the
    // heads sank into the tray.  Each screw is ~0.28 long, the grid pitch is
    // 0.38 x 0.30, and the jitter (+/-0.3 rad) keeps every one inside its own
    // cell, so none can touch a neighbour.  Heads rest on the tray floor.
    for (let row = 0; row < 3; row++) {
        for (let col = 0; col < 4; col++) {
            const jitter = (random() - 0.5) * 0.6;
            const sx = (col - 1.5) * 0.38 + (random() - 0.5) * 0.04;
            const sz = (row - 1) * 0.3 + (random() - 0.5) * 0.04;
            const s = prop([sx, 0.136, sz], (row % 2 ? Math.PI : 0) + jitter, tray);
            cyl(s, 0.028, 0.22, [0, 0, 0], mat.nickel, 'x', 10);
            cyl(s, 0.065, 0.035, [-0.12, 0, 0], mat.metal, 'x', 12);
        }
    }
    shadow(2.4, 2.4, -5.3, -0.2);

    // Anti-static wrist strap, coiled.
    const strap = prop([3.7, DESK_Y + 0.05, 3.1]);
    for (let i = 0; i < 4; i++) {
        torus(strap, 0.38 - i * 0.025, 0.035, [i * 0.02, i * 0.035, 0], std({ color: 0x1458a8, roughness: 0.7 }), [Math.PI / 2, 0, 0]);
    }
    rbox(strap, [0.26, 0.1, 0.18], [0.42, 0.04, 0], mat.silver, 0.03);

    // Notebook and pencil.
    // (moved forward/left: at (-6.9, -2.8) it overlapped the lamp base and the
    // pencil poked into it)
    const notebook = prop([-7.7, DESK_Y, -0.9], 0.3);
    rbox(notebook, [1.8, 0.16, 2.4], [0, 0.08, 0], std({ color: 0x25314d, roughness: 0.8 }), 0.03);
    box(notebook, [1.68, 0.02, 2.28], [0.03, 0.17, 0], std({ color: 0xe8e4d8, roughness: 0.95 }));
    // pencil: shorter than the page is wide, so it no longer hangs off the edge
    cyl(notebook, 0.05, 1.3, [0, 0.235, 0.1], std({ color: 0xd9a22b, roughness: 0.5 }), 'x', 6);
    add(notebook, new THREE.ConeGeometry(0.05, 0.14, 6), std({ color: 0xe8c9a0, roughness: 0.8 }), [0.72, 0.235, 0.1], [0, 0, -Math.PI / 2]);
    shadow(2.6, 3.2, -7.7, -0.9);

    // Power strip that the mains lead runs to.
    const strip = prop([-4.6, DESK_Y, -3.9], 0.35);
    rbox(strip, [2.6, 0.32, 0.62], [0, 0.16, 0], std({ color: 0xdedbd2, roughness: 0.55 }), 0.1);
    for (let i = 0; i < 4; i++) {
        cyl(strip, 0.19, 0.03, [-0.8 + i * 0.5, 0.32, 0], mat.plastic, 'y', 32);
    }
    box(strip, [0.14, 0.05, 0.22], [1.12, 0.33, 0],
        std({ color: 0xff4a28, emissive: 0xff2a08, emissiveIntensity: 1.4 }));
    shadow(3.4, 1.3, -4.6, -3.9);
    // starts at the strip's own left end (the strip is turned 0.35 rad, so its
    // end is at (-5.82, -3.45); the lead used to start 0.9 units behind it and
    // floated, unattached)
    tube(scene, [[-5.75, DESK_Y + 0.17, -3.5], [-6.3, DESK_Y + 0.09, -4.5], [-6.8, DESK_Y + 0.07, -5.5],
    [-6.95, DESK_Y - 0.15, -5.95], [-7, DESK_Y - 3, -6.3], [-7, FLOOR_Y + 2, BACK_Z + 0.15]], 0.07, mat.rubber, 64);

    // Articulated desk lamp with a real light.
    const lamp = prop([-7.6, DESK_Y, -3.7], 0);
    const enamel = std({ color: 0x1f6f68, metalness: 0.45, roughness: 0.32 });
    cyl(lamp, 0.75, 0.18, [0, 0.09, 0], enamel, 'y', 40);
    const joints = [[0, 0.2, 0], [-0.55, 2.7, 0], [0.85, 4.5, 0.5]];
    for (let i = 0; i < 2; i++) {
        for (const dz of [-0.1, 0.1]) {
            tube(lamp, [joints[i], joints[i + 1]].map(([x, y, z]) => [x, y, z + dz]), 0.045, mat.silver, 2);
        }
        add(lamp, new THREE.SphereGeometry(0.17, 20, 14), enamel, joints[i + 1]);
    }
    const head = prop([1.15, 4.4, 0.65], 0, lamp);
    head.quaternion.setFromUnitVectors(
        new THREE.Vector3(0, -1, 0),
        new THREE.Vector3(0.7, -0.65, 0.35).normalize()
    );
    add(head, new THREE.CylinderGeometry(0.25, 0.72, 0.95, 40, 1, true),
        std({ color: 0x1f6f68, metalness: 0.45, roughness: 0.32, side: THREE.DoubleSide }), [0, -0.2, 0]);
    cyl(head, 0.27, 0.2, [0, 0.35, 0], enamel);
    add(head, new THREE.SphereGeometry(0.28, 24, 16),
        std({ color: 0xfff0d0, emissive: 0xffc878, emissiveIntensity: 3.5 }), [0, -0.38, 0]);
    shadow(2.4, 2.4, -7.6, -3.7);
    blockers.push(lamp);

    // Succulent in a pot.
    const plant = prop([8.3, DESK_Y, -2.2]);
    cyl(plant, 0.55, 0.8, [0, 0.4, 0], std({ color: 0xc9bfb0, roughness: 0.85 }), 'y', 32);
    cyl(plant, 0.5, 0.04, [0, 0.81, 0], std({ color: 0x251a10, roughness: 1 }), 'y', 32);
    const leafGeometry = new THREE.SphereGeometry(0.5, 16, 12);
    leafGeometry.scale(0.28, 1, 0.12);
    leafGeometry.translate(0, 0.45, 0);
    const leafMaterial = std({ color: 0x3f7d52, roughness: 0.55 });
    for (let i = 0; i < 26; i++) {
        const leaf = add(plant, leafGeometry, leafMaterial, [0, 0.8, 0]);
        leaf.rotation.set(0.15 + (i / 26) * 1.0, i * 2.4, 0, 'YXZ');
        leaf.scale.setScalar(0.55 + (i / 26) * 0.7);
    }
    shadow(1.8, 1.8, 8.3, -2.2);
    blockers.push(plant);

    // ------------------------------------------------------------
    // WALLS
    // ------------------------------------------------------------
    // Each wall and its decorations share a group that is hidden
    // while the camera is on the far side of it.

    const wallMat = std({ map: plaster, roughness: 0.95 });
    const trim = std({ color: 0x1b2029, roughness: 0.7 });
    const white = std({ color: 0xd5d8dc, roughness: 0.5 });
    const shelfWood = deskMat;

    const wall = (position, rotationY) => {
        const g = prop(position, rotationY);
        const plane = add(g, new THREE.PlaneGeometry(40, 24), wallMat, [0, 12 + FLOOR_Y, 0]);
        plane.castShadow = false;
        box(g, [40, 0.8, 0.14], [0, FLOOR_Y + 0.4, 0.07], trim);
        return g;
    };

    const backWall = wall([0, 0, BACK_Z], 0);
    const leftWall = wall([-SIDE_X, 0, 0], Math.PI / 2);
    const rightWall = wall([SIDE_X, 0, 0], -Math.PI / 2);

    // Window onto the city.
    const windowGroup = prop([-6.2, 3.1, 0.05], 0, backWall);
    add(windowGroup, new THREE.PlaneGeometry(7.2, 5.4),
        new THREE.MeshBasicMaterial({ map: city, color: 0xd8d8d8 }));
    for (const [w, h, x, y] of [
        [7.7, 0.25, 0, 2.8], [7.7, 0.25, 0, -2.8], [0.25, 5.8, -3.72, 0],
        [0.25, 5.8, 3.72, 0], [0.12, 5.4, 0, 0], [7.2, 0.1, 0, 0.5]
    ]) {
        box(windowGroup, [w, h, 0.22], [x, y, 0.1], white);
    }
    rbox(windowGroup, [8.2, 0.2, 0.7], [0, -3.0, 0.35], white, 0.05);
    // Half-lowered blind.
    for (let i = 0; i < 6; i++) {
        box(windowGroup, [7.25, 0.2, 0.05], [0, 2.55 - i * 0.24, 0.24], white, [0.55, 0, 0]);
    }

    // Pegboard with tools.
    const peg = prop([4.4, 3.2, 0.1], 0, backWall);
    rbox(peg, [7.6, 4.6, 0.14], [0, 0, 0], std({ color: 0x8b7358, roughness: 0.85 }), 0.05);
    const dots = [];
    for (let x = -3.5; x <= 3.5; x += 0.35) {
        for (let y = -2.0; y <= 2.0; y += 0.35) dots.push([[x, y, 0.075]]);
    }
    instances(peg, new THREE.CircleGeometry(0.045, 8), std({ color: 0x241b12, roughness: 1 }), dots);

    [0xd7382f, 0xf0b52b, 0x2f77c9, 0x35a15a].forEach((color, i) => {
        const x = -3.0 + i * 0.55;
        cyl(peg, 0.13, 0.8, [x, 0.9, 0.3], std({ color, roughness: 0.45 }), 'y', 18);
        cyl(peg, 0.04, 1.2 - i * 0.12, [x, -0.1 + i * 0.06, 0.3], mat.nickel, 'y', 10);
        box(peg, [0.34, 0.08, 0.25], [x, 0.7, 0.18], steel);
    });
    // Pliers.
    for (const side of [-1, 1]) {
        tube(peg, [[-0.2 + side * 0.3, -0.2, 0.25], [-0.2 + side * 0.22, 0.5, 0.25], [-0.2 - side * 0.03, 0.95, 0.25]],
            0.075, std({ color: 0xc02f28, roughness: 0.5 }));
        tube(peg, [[-0.2 - side * 0.03, 0.95, 0.25], [-0.2 - side * 0.1, 1.25, 0.25], [-0.2 - side * 0.04, 1.65, 0.25]],
            0.06, mat.metal);
    }
    cyl(peg, 0.12, 0.12, [-0.2, 0.98, 0.27], mat.nickel, 'z');
    // Coils of cable.
    for (const [x, color] of [[1.2, 0x17191d], [2.6, 0x1d5fa8]]) {
        for (let i = 0; i < 4; i++) {
            torus(peg, 0.5 + i * 0.025, 0.04, [x + i * 0.012, 0.65 - i * 0.02, 0.2 + i * 0.04],
                std({ color, roughness: 0.65 }));
        }
        box(peg, [0.12, 0.12, 0.5], [x, 1.18, 0.25], steel);
    }
    // Spare fan boxes on a ledge.
    rbox(peg, [6.8, 0.14, 0.9], [0, -1.35, 0.5], steel, 0.03);
    ['SPARE FAN', 'DDR5 KIT', 'SCREWS', 'THERMAL'].forEach((label, i) => {
        const x = -2.45 + i * 1.6;
        const color = [0x274a78, 0x6a2f6e, 0x7a5a22, 0x2c6b57][i];
        rbox(peg, [1.3, 0.85, 0.65], [x, -0.85, 0.52], std({ color, roughness: 0.7 }), 0.04);
        decal(peg, textTexture([label], { width: 384, height: 96, font: 'bold 52px Arial' }),
            1.15, 0.29, [x, -0.83, 0.848]);
    });

    // Light bar over the pegboard.
    rbox(peg, [6.2, 0.12, 0.2], [0, 2.55, 0.28], steel, 0.04);
    box(peg, [6.0, 0.05, 0.1], [0, 2.47, 0.28],
        std({ color: 0xffffff, emissive: 0xffd9a8, emissiveIntensity: 2.4 }));

    // Clock.
    const clock = prop([-0.7, 6.5, 0.12], 0, backWall);
    cyl(clock, 0.9, 0.14, [0, 0, 0], steel, 'z', 48);
    cyl(clock, 0.78, 0.02, [0, 0, 0.08], std({ color: 0xe8e4da, roughness: 0.6 }), 'z', 48);
    for (let i = 0; i < 12; i++) {
        const a = i * Math.PI / 6;
        box(clock, [0.035, 0.12, 0.015], [Math.sin(a) * 0.65, Math.cos(a) * 0.65, 0.1], steel, [0, 0, -a]);
    }
    box(clock, [0.07, 0.42, 0.015], [-0.17, 0.1, 0.115], steel, [0, 0, 1.05]);
    box(clock, [0.045, 0.6, 0.015], [0.25, 0.15, 0.13], steel, [0, 0, -1.05]);

    // Shelves with books on the side walls.
    for (const [side, y] of [[leftWall, 2.2], [leftWall, 5.0], [rightWall, 3.4]]) {
        rbox(side, [8, 0.2, 1.3], [0.5, y, 0.7], shelfWood, 0.04);
        let x = -3.2;
        while (x < 2.4) {
            const w = 0.22 + random() * 0.28;
            const h = 0.95 + random() * 0.8;
            const color = new THREE.Color().setHSL(random(), 0.38, 0.28 + random() * 0.15);
            rbox(side, [w, h, 0.95], [x + w / 2, y + 0.1 + h / 2, 0.62], std({ color, roughness: 0.75 }), 0.025);
            x += w + 0.025;
        }
        rbox(side, [1.1, 0.9, 0.9], [3.6, y + 0.55, 0.65], std({ color: 0x4a515e, roughness: 0.6 }), 0.08);
    }

    // Poster.
    const poster = prop([-5.5, 2.6, 0.1], 0, rightWall);
    rbox(poster, [3.6, 4.6, 0.14], [0, 0, 0], steel, 0.04);
    add(poster, new THREE.PlaneGeometry(3.3, 4.3), std({
        map: textTexture(
            [['ONE STEP', 'bold 84px Arial'], ['AT A TIME', 'bold 84px Arial'],
            ['project 11', '44px Arial']],
            { width: 512, height: 668, background: '#26405c', color: '#f0e6d2' }),
        roughness: 0.7
    }), [0, 0, 0.08]);

    // ------------------------------------------------------------
    // LIGHTING
    // ------------------------------------------------------------

    scene.add(new THREE.HemisphereLight(0xcdd9ee, 0x34271d, 0.34));

    // Key light, the only wide shadow caster.
    const key = new THREE.DirectionalLight(0xfff1e0, 1.45);
    key.position.set(5, 11, 9);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, {
        left: -13, right: 13, top: 13, bottom: -13, near: 1, far: 40
    });
    key.shadow.bias = -0.0002;
    key.shadow.normalBias = 0.025;
    key.shadow.radius = 4;
    scene.add(key);

    // Cool rim light from the window side.
    const rim = new THREE.DirectionalLight(0x7f9dff, 0.7);
    rim.position.set(-9, 5, -7);
    scene.add(rim);

    // Soft fill so the back of the PC stays readable.
    const backFill = new THREE.DirectionalLight(0xbfd0ff, 0.4);
    backFill.position.set(-10, 4, 3);
    scene.add(backFill);

    const lampLight = new THREE.SpotLight(0xffbd72, 90, 18, 0.75, 0.6, 1.8);
    lampLight.position.set(-6.2, 1.6, -2.9);
    lampLight.target.position.set(-3.6, DESK_Y, -0.9);
    scene.add(lampLight, lampLight.target);

    const wallWash = new THREE.PointLight(0xffc48a, 22, 14, 1.8);
    wallWash.position.set(4.4, 5.2, BACK_Z + 1.6);
    if (quality === 'high') scene.add(wallWash);

    const monitorGlow = new THREE.PointLight(0x5b9dff, 6, 7, 1.8);
    monitorGlow.position.set(4.7, 0.8, -2.6);
    if (quality === 'high') scene.add(monitorGlow);

    // The PC's own lighting spilling onto its parts and the desk.
    const caseGlow = new THREE.PointLight(0xff0044, 2.4, 5, 1.6);
    caseGlow.position.set(0.7, 0.3, 0.45);
    scene.add(caseGlow);

    // A neutral light inside the case so parts stay easy to tell apart.
    const caseFill = new THREE.PointLight(0xe4edff, 1.6, 6, 1.4);
    caseFill.position.set(1.25, 1.75, 0.8);
    scene.add(caseFill);

    // A second one low down, for the graphics card and drive.
    const lowFill = new THREE.PointLight(0xffefe0, 1.2, 4, 1.4);
    lowFill.position.set(-0.7, -0.75, 0.95);
    scene.add(lowFill);

    // These three sit INSIDE the case, in the model's own frame; the scene
    // re-places them from userData.base when the PC is laid on its back.
    const caseLights = [caseGlow, caseFill, lowFill];
    for (const light of caseLights) light.userData.base = light.position.clone();

    // ------------------------------------------------------------
    // PER-FRAME UPDATE
    // ------------------------------------------------------------

    const toCamera = new THREE.Vector2();
    const toProp = new THREE.Vector2();

    // Walls and blocking props are hidden as units, so each is
    // merged on its own.
    const units = [backWall, leftWall, rightWall, ...blockers];
    mergeStatic(scene, new Set(units));
    units.forEach((unit) => mergeStatic(unit));

    // Clearance spheres: besides the direction test below, a prop also
    // hides while the camera is inside or right next to the prop itself,
    // so a full 360-degree orbit can never end up looking through the
    // lamp or the monitor at a black frame. Computed lazily on the first
    // frame, once every world matrix is in place.
    let blockerBounds = null;
    function computeBlockerBounds() {
        scene.updateMatrixWorld(true);
        blockerBounds = blockers.map((object) => {
            const sphere = new THREE.Box3()
                .setFromObject(object)
                .getBoundingSphere(new THREE.Sphere());
            return { object, center: sphere.center, radius: sphere.radius + 0.35 };
        });
    }

    function update(camera, rgbMaterial) {

        const p = camera.position;

        if (!blockerBounds) computeBlockerBounds();

        backWall.visible = p.z > BACK_Z + 0.3;
        leftWall.visible = p.x > -SIDE_X + 0.3;
        rightWall.visible = p.x < SIDE_X - 0.3;

        toCamera.set(p.x, p.z).normalize();

        for (const { object, center, radius } of blockerBounds) {
            toProp.set(object.position.x, object.position.z).normalize();
            object.visible = p.distanceTo(center) > radius
                && toCamera.dot(toProp) < 0.8;
        }

        // The glow light follows the RGB lighting's colour and power
        // state; fall back to the first registered RGB material when the
        // caller does not pass one.
        const glow = rgbMaterial || rgbMats[0];
        if (glow) {
            caseGlow.color.copy(glow.emissive);
            caseGlow.intensity = glow.emissiveIntensity * 1.1;
        }
    }

    // Changes whenever a wall or prop appears or disappears.
    const visibility = () => units.map((unit) => +unit.visible).join('');

    return { update, visibility, pcShadow, caseLights };
}
