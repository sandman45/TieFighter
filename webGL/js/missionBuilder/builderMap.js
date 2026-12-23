// The mission builder's tactical map: the mission from above, on a canvas.
// x across, z down the screen (as the briefing's map has it), every craft as
// an arrow of its side's colour pointing along its heading, routes and patrols
// as lines with numbered handles, planets as discs, the map's edge and the
// 500 it keeps clear of it. Drag the empty map to pan, the wheel to zoom;
// click a craft to pick it and drag to move it; with a craft picked,
// shift-click adds a waypoint to its route (or patrol), drag a handle to move
// it, alt-click one to remove it. heightStrip is the bar beside it: every
// craft's height, the picked one dragged up and down.

import { SIDE_COLOURS } from '../data/sides.js';
import { mapSize, planetsOf } from '../utils/mapBounds.js';
import { shipsOf, BASE_FLOOR, EDGE_ROOM } from './missionDraft.js';

const BIG = new Set(['ISD', 'VSD', 'FRIGATE', 'LIGHT_CRUISER', 'ESCORT_CARRIER', 'CORVETTE', 'MOD_CORVETTE', 'PLATFORM',
    'FREIGHTER', 'MODULAR_CONVEYOR', 'ASSAULT_TRANSPORT', 'TRANSPORT', 'CONTAINER_TRANSPORT', 'CARGO_FERRY', 'PATROL_CRAFT']);
const HIT = 10;            // pixels: how near a click must be to pick something

const pointOf = p => (Array.isArray(p) ? { x: p[0], y: p[1], z: p[2] } : p);
// a route point: [x, y, z], or a craft's designation (a nav buoy) where it starts
const routePointOf = (p, ships) => {
    if (typeof p !== 'string') return pointOf(p);
    const craft = ships.find(each => each.designation === p);
    return craft ? { ...craft.position, named: p } : null;
};

export default function BuilderMap(canvas, hooks) {
    const ctx = canvas.getContext('2d');
    const view = { cx: 0, cz: 0, scale: 0.1 };
    let drag = null;
    let fitted = false;

    const draft = () => hooks.getDraft();
    const toScreen = (x, z) => ({ x: canvas.width / 2 + (x - view.cx) * view.scale, y: canvas.height / 2 + (z - view.cz) * view.scale });
    const toWorld = (sx, sy) => ({ x: view.cx + (sx - canvas.width / 2) / view.scale, z: view.cz + (sy - canvas.height / 2) / view.scale });
    const size = () => mapSize(BASE_FLOOR, draft());

    function fit() {
        const { x, y } = size();
        view.cx = 0;
        view.cz = 0;
        view.scale = Math.min(canvas.width / x, canvas.height / y) * 0.85;   // (room for the sun on its ring)
        fitted = true;
        draw();
    }

    function resize() {
        const rect = canvas.getBoundingClientRect();
        if (!rect.width) return;
        canvas.width = Math.round(rect.width);
        canvas.height = Math.round(rect.height);
        if (!fitted && canvas.width > 50) fit();
        draw();
    }

    function path(ship) {
        const field = hooks.pathField(ship);
        const ships = shipsOf(draft());
        // (a nav point whose craft is gone draws nowhere; its index is kept)
        return { field, points: (ship[field] || []).map(p => routePointOf(p, ships) || { x: NaN, y: 0, z: NaN }) };
    }

    function draw() {
        if (!canvas.width) return;
        const mission = draft();
        const { x: width, y: depth } = size();
        ctx.fillStyle = '#020a03';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        // the grid, every 500
        ctx.lineWidth = 1;
        ctx.strokeStyle = '#0b2410';
        const step = 500;
        const from = toWorld(0, 0), to = toWorld(canvas.width, canvas.height);
        for (let gx = Math.ceil(from.x / step) * step; gx <= to.x; gx += step) {
            const s = toScreen(gx, 0).x;
            ctx.beginPath(); ctx.moveTo(s, 0); ctx.lineTo(s, canvas.height); ctx.stroke();
        }
        for (let gz = Math.ceil(from.z / step) * step; gz <= to.z; gz += step) {
            const s = toScreen(0, gz).y;
            ctx.beginPath(); ctx.moveTo(0, s); ctx.lineTo(canvas.width, s); ctx.stroke();
        }
        // the map's edge, and the room every craft keeps from it
        const corner = toScreen(-width / 2, -depth / 2);
        ctx.strokeStyle = '#1a5c20';
        ctx.strokeRect(corner.x, corner.y, width * view.scale, depth * view.scale);
        const inner = toScreen(-width / 2 + EDGE_ROOM, -depth / 2 + EDGE_ROOM);
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = '#124018';
        ctx.strokeRect(inner.x, inner.y, (width - 2 * EDGE_ROOM) * view.scale, (depth - 2 * EDGE_ROOM) * view.scale);
        ctx.setLineDash([]);

        // planets: in reach (solid), or distant scenery (faint, where they hang)
        planetsOf(mission.backdrop).forEach((planet, index) => {
            const at = toScreen(planet.at[0], planet.at[2]);
            ctx.beginPath();
            ctx.arc(at.x, at.y, Math.max(4, planet.radius * view.scale), 0, Math.PI * 2);
            const colour = `#${(planet.color || 0x888888).toString(16).padStart(6, '0')}`;
            ctx.globalAlpha = planet.distant ? 0.25 : 0.6;
            ctx.fillStyle = colour;
            ctx.fill();
            ctx.globalAlpha = 1;
            const picked = hooks.isSelected({ kind: 'planet', index });
            ctx.strokeStyle = picked ? '#ffffff' : colour;
            ctx.stroke();
        });

        // the sun, on a ring round the map at its bearing, its light toward the middle
        // (drag it round: hooks.moveSun)
        const sun = sunSpot();
        if (sun) {
            ctx.strokeStyle = 'rgba(255, 221, 102, 0.18)';
            ctx.setLineDash([2, 6]);
            ctx.beginPath(); ctx.arc(sun.centre.x, sun.centre.y, sun.ring, 0, Math.PI * 2); ctx.stroke();
            ctx.setLineDash([]);
            ctx.strokeStyle = '#ffdd66';
            ctx.fillStyle = '#ffdd66';
            ctx.globalAlpha = drag && drag.kind === 'sun' ? 1 : 0.9;
            ctx.beginPath(); ctx.arc(sun.x, sun.y, 8, 0, Math.PI * 2); ctx.fill();
            for (let ray = 0; ray < 8; ray++) {
                const angle = ray * Math.PI / 4;
                ctx.beginPath();
                ctx.moveTo(sun.x + Math.cos(angle) * 11, sun.y + Math.sin(angle) * 11);
                ctx.lineTo(sun.x + Math.cos(angle) * 15, sun.y + Math.sin(angle) * 15);
                ctx.stroke();
            }
            // its light, falling in
            const inward = { x: sun.centre.x - sun.x, y: sun.centre.y - sun.y };
            const length = Math.hypot(inward.x, inward.y) || 1;
            ctx.setLineDash([4, 4]);
            ctx.beginPath();
            ctx.moveTo(sun.x + inward.x / length * 20, sun.y + inward.y / length * 20);
            ctx.lineTo(sun.x + inward.x / length * 60, sun.y + inward.y / length * 60);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.font = '10px "Share Tech Mono", monospace';
            // the label on the map's side of it
            const label = `SUN ${sun.bearing}° · ${sun.elevation >= 0 ? '+' : ''}${sun.elevation}°`;
            ctx.textAlign = sun.x > canvas.width / 2 ? 'right' : 'left';
            ctx.fillText(label, sun.x + (sun.x > canvas.width / 2 ? -18 : 18), sun.y + (sun.y > canvas.height / 2 ? -14 : 18));
            ctx.textAlign = 'left';
            ctx.globalAlpha = 1;
        }

        const ships = shipsOf(mission);
        // routes and patrols
        ships.forEach(ship => {
            const { field, points } = path(ship);
            if (!points.length) return;
            const picked = hooks.isSelected({ kind: 'ship', designation: ship.designation });
            ctx.strokeStyle = SIDE_COLOURS[ship.faction] || '#888';
            ctx.globalAlpha = picked ? 0.9 : 0.35;
            ctx.setLineDash(field === 'patrol' ? [6, 4] : []);
            ctx.beginPath();
            const start = toScreen(ship.position.x, ship.position.z);
            ctx.moveTo(start.x, start.y);
            points.forEach(p => { if (Number.isFinite(p.x)) { const s = toScreen(p.x, p.z); ctx.lineTo(s.x, s.y); } });
            if (ship.then === 'loop' || field === 'patrol') ctx.lineTo(start.x, start.y);
            ctx.stroke();
            ctx.setLineDash([]);
            if (picked) {
                points.forEach((p, i) => {
                    const s = toScreen(p.x, p.z);
                    ctx.fillStyle = '#020a03';
                    ctx.fillRect(s.x - 6, s.y - 6, 12, 12);
                    ctx.strokeRect(s.x - 6, s.y - 6, 12, 12);
                    ctx.fillStyle = '#ffffff';
                    ctx.font = '9px "Share Tech Mono", monospace';
                    ctx.fillText(String(i + 1), s.x - 3, s.y + 3);
                });
            }
            ctx.globalAlpha = 1;
        });

        // the craft
        const byDesignation = new Map(ships.map(ship => [ship.designation, ship]));
        ships.forEach(ship => {
            const at = toScreen(ship.position.x, ship.position.z);
            const colour = SIDE_COLOURS[ship.faction] || '#888';
            const picked = hooks.isSelected({ kind: 'ship', designation: ship.designation });
            const heading = ship.heading || 0;
            const big = BIG.has(ship.name);
            const r = big ? 9 : 6;
            ctx.save();
            ctx.translate(at.x, at.y);
            // a heading h flies along (-sin h, -cos h): up the screen at 0
            ctx.rotate(-heading);
            ctx.beginPath();
            if (ship.name === 'NAV_BUOY') {
                ctx.moveTo(0, -r); ctx.lineTo(r, 0); ctx.lineTo(0, r); ctx.lineTo(-r, 0);
            } else if (big) {
                ctx.moveTo(0, -r * 1.6); ctx.lineTo(r * 0.8, r); ctx.lineTo(-r * 0.8, r);
            } else {
                ctx.moveTo(0, -r); ctx.lineTo(r * 0.75, r * 0.8); ctx.lineTo(0, r * 0.35); ctx.lineTo(-r * 0.75, r * 0.8);
            }
            ctx.closePath();
            ctx.globalAlpha = ship.arrival ? 0.35 : 0.9;
            ctx.fillStyle = colour;
            ctx.fill();
            ctx.globalAlpha = 1;
            if (ship.arrival) { ctx.setLineDash([3, 3]); ctx.strokeStyle = colour; ctx.stroke(); ctx.setLineDash([]); }
            if (picked || ship.playerName) {
                ctx.strokeStyle = picked ? '#ffffff' : '#ffffff88';
                ctx.lineWidth = picked ? 2 : 1;
                ctx.stroke();
                ctx.lineWidth = 1;
            }
            ctx.restore();
            // where an arrival heads
            const toward = ship.arrival && typeof ship.arrival.toward === 'string' && byDesignation.get(ship.arrival.toward);
            if (toward && picked) {
                const end = toScreen(toward.position.x, toward.position.z);
                ctx.strokeStyle = colour;
                ctx.setLineDash([2, 6]);
                ctx.beginPath(); ctx.moveTo(at.x, at.y); ctx.lineTo(end.x, end.y); ctx.stroke();
                ctx.setLineDash([]);
            }
            if (view.scale > 0.05 || picked || ship.playerName) {
                ctx.fillStyle = picked ? '#ffffff' : colour;
                ctx.font = '10px "Share Tech Mono", monospace';
                ctx.fillText(`${ship.designation.replace(/_/g, ' ')}${ship.playerName ? ' (YOU)' : ''}`, at.x + r + 3, at.y + 3);
            }
        });

        // scale
        ctx.fillStyle = '#3a7a3a';
        ctx.font = '10px "Share Tech Mono", monospace';
        ctx.fillText(`GRID 500 · MAP ${width} × ${depth}`, 8, canvas.height - 8);
    }

    // where the sun is drawn: on a ring just outside the map, at its bearing
    function sunSpot() {
        const sun = draft().backdrop && draft().backdrop.sun;
        if (!sun || !sun.direction) return null;
        const [dx, dy, dz] = sun.direction;
        const level = Math.hypot(dx, dz) || 1;
        const { x: width, y: depth } = size();
        const centre = toScreen(0, 0);
        const ring = Math.max(width, depth) / 2 * 1.06 * view.scale;
        // (kept on the screen: brought in along its bearing when the ring runs off it)
        const ux = dx / level, uy = dz / level, MARGIN = 20;
        let reach = ring;
        if (ux > 0) reach = Math.min(reach, (canvas.width - MARGIN - centre.x) / ux);
        if (ux < 0) reach = Math.min(reach, (MARGIN - centre.x) / ux);
        if (uy > 0) reach = Math.min(reach, (canvas.height - MARGIN - centre.y) / uy);
        if (uy < 0) reach = Math.min(reach, (MARGIN - centre.y) / uy);
        reach = Math.max(0, reach);
        return {
            centre, ring,
            x: centre.x + ux * reach, y: centre.y + uy * reach,
            bearing: Math.round(((Math.atan2(dx, -dz) * 180 / Math.PI) + 360) % 360),
            elevation: Math.round(Math.atan2(dy, level) * 180 / Math.PI),
        };
    }

    // ── picking and dragging ─────────────────────────────────────────────
    function shipAt(sx, sy) {
        let best = null, bestDistance = HIT;
        shipsOf(draft()).forEach(ship => {
            const s = toScreen(ship.position.x, ship.position.z);
            const d = Math.hypot(s.x - sx, s.y - sy);
            if (d < bestDistance) { best = ship; bestDistance = d; }
        });
        return best;
    }
    function handleAt(ship, sx, sy) {
        if (!ship) return -1;
        const { points } = path(ship);
        return points.findIndex(p => { const s = toScreen(p.x, p.z); return Math.abs(s.x - sx) <= 7 && Math.abs(s.y - sy) <= 7; });
    }
    function planetAt(sx, sy) {
        return planetsOf(draft().backdrop).findIndex(planet => {
            const s = toScreen(planet.at[0], planet.at[2]);
            return Math.hypot(s.x - sx, s.y - sy) < Math.max(8, planet.radius * view.scale);
        });
    }
    const local = event => { const rect = canvas.getBoundingClientRect(); return { x: event.clientX - rect.left, y: event.clientY - rect.top }; };

    canvas.addEventListener('mousedown', event => {
        const at = local(event);
        const world = toWorld(at.x, at.y);
        const picked = hooks.selectedShip();
        const handle = handleAt(picked, at.x, at.y);
        if (handle >= 0) {
            if (event.altKey) { hooks.removeWaypoint(picked, handle); return; }
            drag = { kind: 'waypoint', ship: picked, index: handle };
            return;
        }
        if (event.shiftKey && picked) {
            // on a nav buoy (or another craft): fly to it, wherever it is
            const on = shipAt(at.x, at.y);
            hooks.addWaypoint(picked, Math.round(world.x), Math.round(world.z), on && on !== picked ? on.designation : undefined);
            return;
        }
        const sun = sunSpot();
        if (sun && Math.hypot(sun.x - at.x, sun.y - at.y) < 16) { drag = { kind: 'sun', moved: false }; return; }
        const ship = shipAt(at.x, at.y);
        if (ship) {
            hooks.select({ kind: 'ship', designation: ship.designation });
            drag = { kind: 'ship', ship, dx: world.x - ship.position.x, dz: world.z - ship.position.z, moved: false };
            return;
        }
        const planet = planetAt(at.x, at.y);
        if (planet >= 0) {
            hooks.select({ kind: 'planet', index: planet });
            const spec = planetsOf(draft().backdrop)[planet];
            drag = { kind: 'planet', spec, dx: world.x - spec.at[0], dz: world.z - spec.at[2] };
            return;
        }
        drag = { kind: 'pan', x: at.x, y: at.y, cx: view.cx, cz: view.cz, moved: false };
    });
    window.addEventListener('mousemove', event => {
        if (!drag) return;
        const at = local(event);
        const world = toWorld(at.x, at.y);
        if (drag.kind === 'pan') {
            view.cx = drag.cx - (at.x - drag.x) / view.scale;
            view.cz = drag.cz - (at.y - drag.y) / view.scale;
            drag.moved = drag.moved || Math.hypot(at.x - drag.x, at.y - drag.y) > 3;
            draw();
        } else if (drag.kind === 'ship') {
            hooks.moveShip(drag.ship, Math.round(world.x - drag.dx), Math.round(world.z - drag.dz), { live: true });
            drag.moved = true;
        } else if (drag.kind === 'waypoint') {
            hooks.moveWaypoint(drag.ship, drag.index, Math.round(world.x), Math.round(world.z), { live: true });
            drag.moved = true;
        } else if (drag.kind === 'sun') {
            // its bearing from the map's middle (0° the top, the map's north)
            drag.azimuth = Math.atan2(world.x, -world.z);
            hooks.moveSun(drag.azimuth, { live: true });
            drag.moved = true;
        } else if (drag.kind === 'planet') {
            drag.spec.at[0] = Math.round(world.x - drag.dx);
            drag.spec.at[2] = Math.round(world.z - drag.dz);
            drag.moved = true;
            hooks.changed({ live: true });
        }
    });
    window.addEventListener('mouseup', () => {
        if (!drag) return;
        if (drag.kind === 'pan' && !drag.moved) hooks.select(null);
        else if (drag.kind === 'sun' && drag.moved) hooks.moveSun(drag.azimuth, { live: false });
        else if (drag.moved) hooks.changed({ live: false });
        drag = null;
    });
    canvas.addEventListener('wheel', event => {
        event.preventDefault();
        const at = local(event);
        const before = toWorld(at.x, at.y);
        view.scale = Math.min(2, Math.max(0.01, view.scale * (event.deltaY < 0 ? 1.15 : 1 / 1.15)));
        const after = toWorld(at.x, at.y);
        view.cx += before.x - after.x;
        view.cz += before.z - after.z;
        draw();
    }, { passive: false });

    return {
        draw, resize, fit,
        // where new craft go: the middle of the view
        centre: () => ({ x: Math.round(view.cx), z: Math.round(view.cz) }),
    };
}

// The bar beside the map: the map's height from bottom to top, every craft a
// tick at its height, the picked one bright and dragged up or down.
export function HeightStrip(canvas, hooks) {
    const ctx = canvas.getContext('2d');
    let dragging = false;
    const limits = () => { const half = mapSize(BASE_FLOOR, hooks.getDraft()).z / 2; return { top: half, bottom: -half }; };
    const toY = y => { const { top, bottom } = limits(); return 12 + (top - y) / (top - bottom) * (canvas.height - 24); };
    const fromY = sy => { const { top, bottom } = limits(); return top - (sy - 12) / (canvas.height - 24) * (top - bottom); };

    function draw() {
        if (!canvas.width) return;
        const { top, bottom } = limits();
        ctx.fillStyle = '#020a03';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.strokeStyle = '#1a5c20';
        ctx.strokeRect(canvas.width / 2 - 3, toY(top), 6, toY(bottom) - toY(top));
        // the room kept from the floor and the ceiling
        ctx.fillStyle = '#0b2410';
        ctx.fillRect(canvas.width / 2 - 3, toY(top), 6, toY(top - EDGE_ROOM) - toY(top));
        ctx.fillRect(canvas.width / 2 - 3, toY(bottom + EDGE_ROOM), 6, toY(bottom) - toY(bottom + EDGE_ROOM));
        ctx.font = '9px "Share Tech Mono", monospace';
        ctx.fillStyle = '#3a7a3a';
        ctx.fillText(String(Math.round(top)), 2, 10);
        ctx.fillText(String(Math.round(bottom)), 2, canvas.height - 2);
        const picked = hooks.selectedShip();
        shipsOf(hooks.getDraft()).forEach(ship => {
            const y = toY(ship.position.y);
            ctx.fillStyle = ship === picked ? '#ffffff' : (SIDE_COLOURS[ship.faction] || '#888');
            ctx.fillRect(canvas.width / 2 - (ship === picked ? 12 : 7), y - (ship === picked ? 1.5 : 0.5), ship === picked ? 24 : 14, ship === picked ? 3 : 1);
        });
        if (picked) {
            ctx.fillStyle = '#ffffff';
            ctx.fillText(String(Math.round(picked.position.y)), 2, Math.min(canvas.height - 14, Math.max(22, toY(picked.position.y) - 4)));
        }
    }
    function resize() {
        const rect = canvas.getBoundingClientRect();
        if (!rect.width) return;
        canvas.width = Math.round(rect.width);
        canvas.height = Math.round(rect.height);
        draw();
    }
    const set = event => {
        const picked = hooks.selectedShip();
        if (!picked) return;
        const rect = canvas.getBoundingClientRect();
        hooks.moveHeight(picked, Math.round(fromY(event.clientY - rect.top)), { live: true });
    };
    canvas.addEventListener('mousedown', event => { dragging = true; set(event); });
    window.addEventListener('mousemove', event => { if (dragging) set(event); });
    window.addEventListener('mouseup', () => { if (dragging) { dragging = false; hooks.changed({ live: false }); } });
    return { draw, resize };
}
