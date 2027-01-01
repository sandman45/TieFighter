import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import ModelLoader from '../webGL/js/utils/ModelLoader.js';
import CollisionManager from '../webGL/js/controls/CollisionManager.js';
import campaign from '../webGL/js/campaignMenu/campaign.js';
import { silentAudio } from './support/world.mjs';

// a model whose wing clip moves it from 0 (up) to 90 (down) and back
const model = () => ({
    scene: new THREE.Group().add(new THREE.Mesh(new THREE.BoxBufferGeometry(1, 1, 1), new THREE.MeshBasicMaterial())),
    animations: [new THREE.AnimationClip('Take 01', 8, [new THREE.NumberKeyframeTrack('.userData[wing]', [0, 4, 8], [0, 90, 0])])],
});

test('every shuttle met in flight has its wings down from the start; Mission One\'s, in its hangar, does not', () => {
    let seen = 0;
    for (const [key, mission] of Object.entries(campaign)) {
        for (const config of [...(mission.imperials || []), ...(mission.rebels || [])]) {
            if (!['SHUTTLE', 'ESCORT_SHUTTLE'].includes(config.name)) continue;
            const gltf = model();
            gltf.scene.userData.wing = 0;
            ModelLoader(new THREE.Scene(), config, null, gltf, CollisionManager([]), silentAudio, { fire() {} }, null, null);
            assert.equal(Math.round(gltf.scene.userData.wing), key === 'missionOne' ? 0 : 90, `${key} ${config.designation}`);
            seen++;
        }
    }
    assert.ok(seen > 30);
});
