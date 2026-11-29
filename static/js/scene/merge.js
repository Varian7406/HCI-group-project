// ============================================================
// MERGING STATIC MESHES
// ============================================================
// Parts that never move on their own and share a material are
// joined into one mesh, so the graphics card gets far fewer
// draw commands. Merging stays inside one container, so hiding,
// clicking and recolouring a component work as before.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// `keep` holds objects that must stay separate (they move, or
// are shown and hidden on their own), with all their children.
export function mergeStatic(container, keep = new Set()) {

    container.updateWorldMatrix(true, true);

    const toLocal = container.matrixWorld.clone().invert();
    const batches = new Map();

    const collect = (object) => {

        for (const child of object.children) {

            if (keep.has(child)) continue;

            collect(child);

            // Glass, decals, instanced parts and click-through
            // panels are left as they are.
            if (
                !child.isMesh ||
                child.isInstancedMesh ||
                child.children.length > 0 ||
                child.material.transparent ||
                Object.hasOwn(child, 'raycast')
            ) continue;

            const key = [
                child.material.uuid, child.castShadow, child.receiveShadow
            ].join();

            if (!batches.has(key)) batches.set(key, []);

            batches.get(key).push(child);
        }
    };

    collect(container);

    for (const meshes of batches.values()) {

        if (meshes.length < 2) continue;

        const parts = meshes.map((mesh) => {
            const geometry = mesh.geometry.index
                ? mesh.geometry.toNonIndexed()
                : mesh.geometry.clone();
            geometry.clearGroups();
            return geometry.applyMatrix4(
                toLocal.clone().multiply(mesh.matrixWorld)
            );
        });

        const merged = new THREE.Mesh(mergeGeometries(parts), meshes[0].material);

        merged.castShadow = meshes[0].castShadow;
        merged.receiveShadow = meshes[0].receiveShadow;
        merged.userData = { ...meshes[0].userData };

        meshes.forEach((mesh) => mesh.removeFromParent());
        parts.forEach((part) => part.dispose());

        container.add(merged);
    }
}
