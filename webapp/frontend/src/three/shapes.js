// ============================================================
// SHARED MESH HELPERS
// ============================================================

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export function add(parent, geometry, material, position = [0, 0, 0], rotation = null) {

    const mesh = new THREE.Mesh(geometry, material);

    mesh.position.set(...position);

    if (rotation) mesh.rotation.set(...rotation);

    mesh.castShadow = !material.transparent;
    mesh.receiveShadow = true;

    // Meshes belong to the component of the group they sit in.
    if (parent.userData.componentId) {
        mesh.userData.componentId = parent.userData.componentId;
    }

    parent.add(mesh);

    return mesh;
}

export function box(parent, size, position, material, rotation = null) {
    return add(parent, new THREE.BoxGeometry(...size), material, position, rotation);
}

export function rbox(parent, size, position, material, radius = 0.03, rotation = null) {

    const limit = Math.min(...size) / 2.01;

    return add(
        parent,
        new RoundedBoxGeometry(...size, 3, Math.min(radius, limit)),
        material,
        position,
        rotation
    );
}

// Cylinder along an axis: 'x', 'y' or 'z'.
export function cyl(parent, radius, length, position, material, axis = 'y', segments = 28) {

    const rotation = axis === 'x'
        ? [0, 0, Math.PI / 2]
        : axis === 'z' ? [Math.PI / 2, 0, 0] : null;

    return add(
        parent,
        new THREE.CylinderGeometry(radius, radius, length, segments),
        material,
        position,
        rotation
    );
}

export function torus(parent, radius, tube, position, material, rotation = null, arc = Math.PI * 2) {
    return add(
        parent,
        new THREE.TorusGeometry(radius, tube, 10, 64, arc),
        material,
        position,
        rotation
    );
}

export function tube(parent, points, radius, material, segments = 64) {

    const curve = new THREE.CatmullRomCurve3(
        points.map((p) => new THREE.Vector3(...p)),
        false,
        'catmullrom',
        0.4
    );

    return add(
        parent,
        new THREE.TubeGeometry(curve, segments, radius, 10, false),
        material
    );
}

// Flat polygon extruded along +z, with a small bevel.
export function extrude(parent, points, depth, material, position = [0, 0, 0], {
    holes = [],
    bevel = 0.012,
    rotation = null
} = {}) {

    const shape = new THREE.Shape(points.map((p) => new THREE.Vector2(...p)));

    shape.holes.push(...holes);

    const geometry = new THREE.ExtrudeGeometry(shape, {
        depth: depth - bevel * 2,
        bevelEnabled: bevel > 0,
        bevelThickness: bevel,
        bevelSize: bevel,
        bevelOffset: -bevel,
        bevelSegments: 2,
        curveSegments: 40
    });

    geometry.translate(0, 0, bevel - depth / 2);

    return add(parent, geometry, material, position, rotation);
}

export function circleHole(x, y, radius) {
    const path = new THREE.Path();
    path.absarc(x, y, radius, 0, Math.PI * 2, true);
    return path;
}

// Flat printed decal (text, label, sticker).
export function decal(parent, texture, width, height, position, rotation = null, {
    opaque = false
} = {}) {

    const material = new THREE.MeshStandardMaterial({
        map: texture,
        transparent: !opaque,
        roughness: 0.55,
        metalness: 0.1,
        polygonOffset: true,
        polygonOffsetFactor: -2
    });

    return add(parent, new THREE.PlaneGeometry(width, height), material, position, rotation);
}

// Many copies of one small part, drawn in a single call.
export function instances(parent, geometry, material, transforms) {

    const mesh = new THREE.InstancedMesh(geometry, material, transforms.length);
    const dummy = new THREE.Object3D();

    transforms.forEach(([position, rotation], i) => {
        dummy.position.set(...position);
        dummy.rotation.set(...(rotation ?? [0, 0, 0]));
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
    });

    mesh.castShadow = true;
    mesh.receiveShadow = true;

    if (parent.userData.componentId) {
        mesh.userData.componentId = parent.userData.componentId;
    }

    parent.add(mesh);

    return mesh;
}

// Decoration that must never block a click on a part behind it.
export function clickThrough(...objects) {
    for (const object of objects) object.raycast = () => {};
}
