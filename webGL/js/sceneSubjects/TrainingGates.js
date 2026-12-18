import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import { FX_LAYER } from "../utils/glow.js";

// The rings of the academy's flight courses (a training mission's
// `training.gates`: named sets of { at: [x, y, z], radius }). A set is shown
// when its lesson starts (start): the next ring lit, the one after it dim,
// the rest hidden. A ring counts once the ship's last step has crossed its
// plane inside it, and only the next ring counts. An on-screen marker
// (#gate-marker) points the way to the next ring.

const TUBE = 0.7;
const NEXT = { color: 0xffb000, opacity: 0.95 };
const AFTER = { color: 0xffb000, opacity: 0.25 };

// which way each ring faces: along the course, from the ring before it to the one after
function facings(points) {
    return points.map((point, i) => {
        const from = points[Math.max(0, i - 1)], to = points[Math.min(points.length - 1, i + 1)];
        const along = to.clone().sub(from);
        return along.lengthSq() > 0 ? along.normalize() : new THREE.Vector3(0, 0, -1);
    });
}

// did a step from `from` to `to` go through the ring (centre, facing, radius)?
export function crossedGate({ centre, facing, radius }, from, to) {
    const before = facing.dot(from.clone().sub(centre));
    const after = facing.dot(to.clone().sub(centre));
    if (before === after || Math.sign(before) === Math.sign(after)) return false;
    const share = before / (before - after);
    const through = from.clone().lerp(to, share);
    return through.distanceTo(centre) <= radius;
}

// where the marker for a point goes, from the point in normalized device
// coordinates (x, y -1..1; z > 1 behind the camera): on screen where it
// shows, else pinned to the edge in its direction
export function markerPlace(ndc, margin = 0.92) {
    let { x, y } = ndc;
    const behind = ndc.z > 1;
    if (behind) { x = -x; y = -y; }
    const inside = !behind && Math.abs(x) <= margin && Math.abs(y) <= margin;
    if (!inside) {
        const scale = margin / Math.max(Math.abs(x), Math.abs(y), 1e-6);
        x *= scale; y *= scale;
    }
    return { x, y, onScreen: inside, angle: Math.atan2(-y, x) };
}

export default ({ scene, sets = {}, player, camera = null, marker = null }) => {
    const courses = {};
    Object.entries(sets).forEach(([name, list]) => {
        const points = list.map(gate => new THREE.Vector3(...gate.at));
        const faces = facings(points);
        const group = new THREE.Group();
        group.visible = false;
        const gates = list.map((gate, i) => {
            const ring = new THREE.Mesh(
                new THREE.TorusBufferGeometry(gate.radius, TUBE, 8, 48),
                new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
            );
            ring.position.copy(points[i]);
            ring.lookAt(points[i].clone().add(faces[i]));   // a torus faces along its own z
            ring.layers.set(FX_LAYER);
            group.add(ring);
            return { centre: points[i], facing: faces[i], radius: gate.radius, ring };
        });
        scene.add(group);
        courses[name] = { gates, group, next: 0 };
    });

    let active = null;
    const last = player ? player.position.clone() : new THREE.Vector3();

    function show(course) {
        course.gates.forEach((gate, i) => {
            const look = i === course.next ? NEXT : i === course.next + 1 ? AFTER : null;
            gate.ring.visible = !!look;
            if (look) {
                gate.ring.material.color.setHex(look.color);
                gate.ring.material.opacity = look.opacity;
            }
        });
    }

    function start(name) {
        if (active) courses[active].group.visible = false;
        active = courses[name] ? name : null;
        if (!active) return;
        const course = courses[active];
        course.next = 0;
        course.group.visible = true;
        show(course);
        last.copy(player.position);
    }

    // the next ring passed? (once a step)
    function update() {
        if (!active || !player) return;
        const course = courses[active];
        const gate = course.gates[course.next];
        if (gate && crossedGate(gate, last, player.position)) {
            course.next++;
            if (course.next >= course.gates.length) {
                course.group.visible = false;
                active = null;
            } else {
                show(course);
            }
        }
        last.copy(player.position);
    }

    // the marker, once a drawn frame
    function beforeDraw() {
        if (!marker || !camera) return;
        const gate = active && courses[active].gates[courses[active].next];
        marker.style.display = gate ? '' : 'none';
        if (!gate) return;
        // the camera as it is about to be drawn (its matrices are otherwise
        // only brought up to date by the render)
        camera.updateMatrixWorld();
        camera.matrixWorldInverse.getInverse(camera.matrixWorld);
        const place = markerPlace(gate.centre.clone().project(camera));
        marker.style.left = `${(place.x + 1) * 50}%`;
        marker.style.top = `${(1 - place.y) * 50}%`;
        marker.classList.toggle('offscreen', !place.onScreen);
        marker.style.setProperty('--angle', `${place.angle}rad`);
    }

    return {
        start,
        update,
        beforeDraw,
        // rings passed in a set, and whether all of them are
        passed: name => (courses[name] ? courses[name].next : 0),
        done: name => !!courses[name] && courses[name].next >= courses[name].gates.length,
        count: name => (courses[name] ? courses[name].gates.length : 0),
    };
};
