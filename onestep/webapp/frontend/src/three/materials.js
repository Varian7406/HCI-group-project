// ============================================================
// MATERIALS AND PROCEDURAL TEXTURES
// ============================================================
// Every texture is drawn on a canvas at start-up, so the page
// needs no image files and still works fully offline. The random
// numbers are seeded: every participant sees the same scene.

import * as THREE from 'three';

export function seededRandom(seed) {
    return function () {
        seed = (seed + 0x6D2B79F5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const random = seededRandom(11);

export function canvasTexture(width, height, draw, {
    color = true,
    repeat = null
} = {}) {

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;

    draw(canvas.getContext('2d'), width, height);

    const texture = new THREE.CanvasTexture(canvas);

    if (color) texture.colorSpace = THREE.SRGBColorSpace;

    if (repeat) {
        texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
        texture.repeat.set(...repeat);
    }

    texture.anisotropy = 8;

    return texture;
}

// Fine grey speckle, used as roughness / bump detail.
function grainTexture(base, spread, repeat) {

    return canvasTexture(256, 256, (g, w, h) => {

        const image = g.createImageData(w, h);

        for (let i = 0; i < image.data.length; i += 4) {
            const v = base + (random() - 0.5) * spread;
            image.data[i] = image.data[i + 1] = image.data[i + 2] = v;
            image.data[i + 3] = 255;
        }

        g.putImageData(image, 0, 0);

    }, { color: false, repeat });
}

// Horizontal streaks for brushed aluminium.
function brushedTexture() {

    return canvasTexture(512, 512, (g) => {

        g.fillStyle = '#9a9a9a';
        g.fillRect(0, 0, 512, 512);

        for (let i = 0; i < 2600; i++) {
            const v = random() < 0.5 ? 255 : 0;
            g.fillStyle = `rgba(${v},${v},${v},${0.03 + random() * 0.09})`;
            g.fillRect(random() * 560 - 48, random() * 512, 30 + random() * 280, 1);
        }

    }, { color: false, repeat: [2, 2] });
}

// Hexagonal perforation: white = metal, black = hole.
export function honeycombAlpha(repeatX, repeatY) {

    const r = 14;
    const w = Math.round(Math.sqrt(3) * r * 4);
    const h = r * 6;

    return canvasTexture(w, h, (g) => {

        g.fillStyle = '#fff';
        g.fillRect(0, 0, w, h);
        g.fillStyle = '#000';

        const dx = w / 4;
        const dy = h / 4;

        for (let row = -1; row <= 5; row++) {
            for (let col = -1; col <= 5; col++) {

                const cx = col * dx + (row % 2 ? dx / 2 : 0);
                const cy = row * dy;

                g.beginPath();

                for (let k = 0; k < 6; k++) {
                    const a = Math.PI / 6 + k * Math.PI / 3;
                    g.lineTo(
                        cx + Math.cos(a) * r * 0.82,
                        cy + Math.sin(a) * r * 0.82
                    );
                }

                g.fill();
            }
        }

    }, { color: false, repeat: [repeatX, repeatY] });
}

// Motherboard: layered traces, vias, pads and silkscreen text.
// The canvas maps 1:1 onto a 244 x 305 mm ATX board.
function pcbTexture() {

    return canvasTexture(1024, 1280, (g, w, h) => {

        g.fillStyle = '#0b1210';
        g.fillRect(0, 0, w, h);

        // Bundles of parallel traces with 45 degree bends.
        for (let bundle = 0; bundle < 150; bundle++) {

            const x = random() * w;
            const y = random() * h;
            const a = (random() * 200 + 40) * (random() < 0.5 ? -1 : 1);
            const b = (random() * 120 + 20) * (random() < 0.5 ? -1 : 1);
            const c = random() * 160 + 20;
            const lanes = 2 + Math.floor(random() * 7);
            const flip = random() < 0.5;

            g.strokeStyle = random() < 0.8
                ? 'rgba(52,86,76,0.55)'
                : 'rgba(86,118,108,0.5)';
            g.lineWidth = 1.5;

            for (let lane = 0; lane < lanes; lane++) {

                const o = lane * 5;
                const points = [
                    [x, y + o],
                    [x + a, y + o],
                    [x + a + Math.abs(b) * Math.sign(a), y + o + b],
                    [x + a + Math.abs(b) * Math.sign(a) + c * Math.sign(a), y + o + b]
                ];

                g.beginPath();

                for (const [px, py] of points) {
                    g.lineTo(flip ? py : px, flip ? px : py);
                }

                g.stroke();
            }
        }

        // Vias.
        for (let i = 0; i < 1500; i++) {
            const x = random() * w;
            const y = random() * h;
            g.fillStyle = 'rgba(150,160,150,0.55)';
            g.beginPath();
            g.arc(x, y, 2.4, 0, Math.PI * 2);
            g.fill();
            g.fillStyle = '#050807';
            g.beginPath();
            g.arc(x, y, 1, 0, Math.PI * 2);
            g.fill();
        }

        // Surface-mount footprints.
        for (let i = 0; i < 520; i++) {
            const x = random() * w;
            const y = random() * h;
            const vertical = random() < 0.5;
            g.fillStyle = '#b9ac83';
            g.fillRect(x, y, 4, 4);
            g.fillRect(x + (vertical ? 0 : 10), y + (vertical ? 10 : 0), 4, 4);
            g.fillStyle = random() < 0.5 ? '#6d5a44' : '#17191c';
            g.fillRect(x + (vertical ? 0 : 3), y + (vertical ? 3 : 0),
                vertical ? 4 : 8, vertical ? 8 : 4);
        }

        // Silkscreen.
        g.fillStyle = 'rgba(225,230,235,0.75)';
        g.font = '14px monospace';

        const refs = ['C', 'R', 'U', 'L', 'Q', 'D'];

        for (let i = 0; i < 230; i++) {
            g.fillText(
                refs[Math.floor(random() * refs.length)]
                + Math.floor(random() * 900 + 10),
                random() * w, random() * h
            );
        }

        g.font = 'bold 40px Arial';
        g.fillText('TRAINING BOARD  P11-ATX', 300, 1215);
        g.font = '22px Arial';
        g.fillText('PCIE_X16_1', 150, 880);
        g.fillText('DDR5  A1 A2 B1 B2', 780, 120);
        g.fillText('F_PANEL', 760, 1255);
        g.fillText('ATX_PWR', 900, 600);
        g.fillText('CPU_FAN', 640, 90);
        g.fillText('SYS_FAN', 600, 1160);

        // Diagonal accent stripes on the lower right.
        g.strokeStyle = 'rgba(190,200,210,0.13)';
        g.lineWidth = 14;

        for (let i = 0; i < 8; i++) {
            g.beginPath();
            g.moveTo(620 + i * 40, 1280);
            g.lineTo(1024, 876 + i * 40);
            g.stroke();
        }
    });
}

// Text printed on a transparent (or filled) background.
export function textTexture(lines, {
    width = 512,
    height = 128,
    background = null,
    color = '#e8ecf2',
    font = 'bold 64px Arial'
} = {}) {

    return canvasTexture(width, height, (g) => {

        if (background) {
            g.fillStyle = background;
            g.fillRect(0, 0, width, height);
        }

        g.fillStyle = color;
        g.textAlign = 'center';
        g.textBaseline = 'middle';

        lines.forEach((line, i) => {
            const [text, f] = Array.isArray(line) ? line : [line, font];
            g.font = f;
            g.fillText(text, width / 2, height * (i + 1) / (lines.length + 1));
        });
    });
}

// Materials whose emissive colour is animated (RGB lighting).
export const rgbMats = [];

export function makeRGBMaterial(baseColor = 0x111111) {

    const material = new THREE.MeshStandardMaterial({
        color: baseColor,
        // Prototype accent blue: the fan rings, RAM glow, light strips
        // and the spill on the desk all match the app's #3b82f6 accent.
        emissive: 0x3b82f6,
        emissiveIntensity: 2.2,
        metalness: 0.2,
        roughness: 0.4
    });

    rgbMats.push(material);

    return material;
}

const std = (parameters) => new THREE.MeshStandardMaterial(parameters);

const powderCoat = grainTexture(170, 110, [3, 3]);
const brushed = brushedTexture();

export const mat = {

    // Matte black powder-coated steel.
    case: std({
        color: 0x191b1f,
        metalness: 0.38,
        roughness: 0.62,
        roughnessMap: powderCoat,
        bumpMap: powderCoat,
        bumpScale: 0.25
    }),

    // Used by the hardware variants: do not reuse for fixed parts
    // of the RAM or graphics card.
    dark: std({ color: 0x0b0d10, metalness: 0.35, roughness: 0.48 }),

    plastic: std({
        color: 0x0e0f11,
        metalness: 0.05,
        roughness: 0.58,
        bumpMap: powderCoat,
        bumpScale: 0.12
    }),

    board: std({
        color: 0xffffff,
        map: pcbTexture(),
        metalness: 0.3,
        roughness: 0.52
    }),

    metal: std({
        color: 0x737b86,
        metalness: 0.9,
        roughness: 0.55,
        roughnessMap: brushed
    }),

    silver: std({ color: 0xaeb4bc, metalness: 0.95, roughness: 0.34 }),

    aluminium: std({
        color: 0xc4c8ce,
        metalness: 1.0,
        roughness: 0.55,
        roughnessMap: brushed
    }),

    gpu: std({
        color: 0x252a31,
        metalness: 0.45,
        roughness: 0.55,
        roughnessMap: brushed
    }),

    fan: new THREE.MeshPhysicalMaterial({
        color: 0x14161a,
        metalness: 0.1,
        roughness: 0.34,
        clearcoat: 0.4,
        side: THREE.DoubleSide
    }),

    gold: std({ color: 0xd9ab45, metalness: 1.0, roughness: 0.3 }),

    rgb: std({
        color: 0x5da9ed,
        emissive: 0x164d91,
        emissiveIntensity: 1.2,
        metalness: 0.35,
        roughness: 0.3
    }),

    // Thin tempered glass: barely there, so the parts inside stay readable
    // and the pane never turns into a mirror-white slab over the model.
    glass: new THREE.MeshPhysicalMaterial({
        color: 0x8fa3b8,
        transparent: true,
        opacity: 0.07,
        roughness: 0.05,
        metalness: 0.0,
        clearcoat: 0.45,
        clearcoatRoughness: 0.08,
        envMapIntensity: 0.45,
        depthWrite: false
    }),

    ink: new THREE.MeshPhysicalMaterial({
        color: 0x020304,
        roughness: 0.08,
        clearcoat: 1.0
    }),

    nickel: std({ color: 0xd2d4d6, metalness: 1.0, roughness: 0.22 }),

    copper: std({ color: 0xc57a4a, metalness: 1.0, roughness: 0.28 }),

    shroud: std({
        color: 0x1d2026,
        metalness: 0.4,
        roughness: 0.5,
        bumpMap: powderCoat,
        bumpScale: 0.1
    }),

    sleeve: std({
        color: 0x121316,
        metalness: 0.05,
        roughness: 0.82,
        bumpMap: grainTexture(128, 255, [14, 2]),
        bumpScale: 0.5
    }),

    sleeveAccent: std({ color: 0xaab0b8, roughness: 0.8 }),

    mesh: std({
        color: 0x17191d,
        metalness: 0.7,
        roughness: 0.5,
        alphaMap: honeycombAlpha(11, 18),
        alphaTest: 0.5,
        side: THREE.DoubleSide
    }),

    rubber: std({ color: 0x090a0b, metalness: 0.0, roughness: 0.95 }),

    // Black epoxy of memory and GPU chips; kept separate from
    // mat.dark so hardware variants do not recolor it.
    chip: std({ color: 0x0d0f12, metalness: 0.25, roughness: 0.36 }),

    capacitor: std({ color: 0x23262c, metalness: 0.8, roughness: 0.3 }),

    usb: std({ color: 0x1554c8, roughness: 0.4 }),

    ramBar: makeRGBMaterial(0x05070a),

    fanRing: makeRGBMaterial(0x05070a),

    powerRing: makeRGBMaterial(0x05070a),

    ledStrip: makeRGBMaterial(0x05070a)
};
