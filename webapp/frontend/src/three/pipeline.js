// ============================================================
// RENDER PIPELINE: AMBIENT OCCLUSION, BLOOM, ANTI-ALIASING
// ============================================================
// Only used with ?quality=high; see quality.js.

import * as THREE from 'three';
import { quality } from './quality.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

// Glass, shadow decals and highlight lines must not count as
// solid surfaces when the occlusion is worked out.
class SolidGTAOPass extends GTAOPass {

    overrideVisibility() {

        super.overrideVisibility();

        this.scene.traverse((object) => {
            const m = object.material;
            if (object.isMesh && (m.transparent || m.alphaTest > 0)) {
                object.visible = false;
            }
        });
    }
}

export function createPipeline(renderer, scene, camera) {

    if (quality !== 'high') {
        return {
            render: () => renderer.render(scene, camera),
            setSize: () => {}
        };
    }

    const target = new THREE.WebGLRenderTarget(1, 1, {
        type: THREE.HalfFloatType,
        samples: 4
    });

    const composer = new EffectComposer(renderer, target);

    composer.addPass(new RenderPass(scene, camera));

    const occlusion = new SolidGTAOPass(scene, camera, 1, 1);

    occlusion.updateGtaoMaterial({
        radius: 0.35,
        distanceExponent: 1.5,
        thickness: 0.6,
        scale: 1.2,
        samples: 16
    });

    occlusion.blendIntensity = 0.85;

    composer.addPass(occlusion);

    // Only genuinely bright things (LEDs, bulbs) glow.
    composer.addPass(new UnrealBloomPass(
        new THREE.Vector2(1, 1), 0.38, 0.45, 1.05
    ));

    composer.addPass(new OutputPass());

    return {
        render: () => composer.render(),
        setSize: (width, height) => {
            composer.setPixelRatio(renderer.getPixelRatio());
            composer.setSize(width, height);
        }
    };
}
