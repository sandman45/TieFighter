import eventBus from '../eventBus/EventBus.js'
import eventType from "../eventBus/events.js"
import { hitDamage } from "../data/shipStats.js";

export default (weapons, userId, scene, sceneConstants) => {
    const lasers = weapons.find(weapon => weapon && weapon.liveBolts);
    const warheads = weapons.find(weapon => weapon && weapon.strikeBy);

    // Warheads shot down: a bolt that passed through one this step, and
    // warheads launched at warheads that have got there. A flash where it
    // happened; SHOT_HIT and WARHEAD_SHOT_DOWN for who did it.
    function interceptWarheads(sceneObjects) {
        if(!warheads) return;
        const flash = sceneObjects.find(subject => subject && subject.name === eventType.EXPLOSION);
        const downed = (at, shooterId) => {
            if(flash) flash.trigger(at, { warhead: true });
            eventBus.post(eventType.WARHEAD_SHOT_DOWN, { shooterId, position: at });
        };
        if(lasers && warheads.active.length) {
            const step = lasers.boltSpeed || 2;
            lasers.liveBolts().slice().forEach(bolt => {
                // (a starship's turbolasers are for ships: they never meet a warhead)
                if(bolt.weapon === 'TURBOLASER') return;
                const to = bolt.mesh.position;
                const from = to.clone().addScaledVector(bolt.direction, -step);
                const at = warheads.strikeBy(from, to, { shooterId: bolt.shooterId, faction: bolt.side });
                if(!at) return;
                lasers.spend(bolt);
                downed(at, bolt.shooterId);
            });
        }
        warheads.takeIntercepts().forEach(({ at, shooterId }) => downed(at, shooterId));
    }

    function checkCollision(sceneObjects) {
        interceptWarheads(sceneObjects);
        for(let i=0; i<weapons.length; i++) {
            sceneObjects.forEach(obj => {
                // (a ship already destroyed, or in hyperspace, takes no hits;
                // nor does one not in the battle: waiting to arrive, jumped
                // out, or the shuttle put away inside the ISD; see arrived)
                // Every strike this step, not just the first: both cannons'
                // bolts often land together, and one left over flies on into
                // the hull, where it can't find the near side (no flash, no damage).
                for(let strikes = 0; strikes < 16 && obj && obj.mesh && !(obj.mesh.hull <= 0) && !obj.mesh.jumping && obj.mesh.arrived !== false; strikes++){
                    const collisionCheck = weapons[i].checkCollision(obj.mesh);
                    if(!collisionCheck.collision) break;
                    // use actual hit point if available, fall back to mesh position
                    const hitPosition = collisionCheck.hitPoint || obj.mesh.position;
                    // warheads carry their own damage (already divided by the
                    // target's size class); laser bolts are scored by shooter
                    const damage = collisionCheck.damage !== undefined
                        ? collisionCheck.damage
                        : hitDamage(collisionCheck.shooterName, obj.mesh.name, collisionCheck.weapon);
                    triggerEvent(sceneObjects, obj, eventType.EXPLOSION, hitPosition, damage,
                        { warhead: collisionCheck.name === 'Warhead-hit', shooterId: collisionCheck.shooterId, ion: !!collisionCheck.ion, weapon: collisionCheck.weapon || 'LASER' });
                }
            });
        }
    }

    function applyDamage(mesh, amount) {
        if(mesh.shields > 0) {
            const shieldDamage = Math.min(mesh.shields, amount);
            mesh.shields -= shieldDamage;
            const remainder = amount - shieldDamage;
            if(remainder > 0) {
                mesh.hull -= remainder;
            }
        } else {
            mesh.hull -= amount;
        }
        mesh.hull = Math.max(0, mesh.hull);
        mesh.shields = Math.max(0, mesh.shields);
    }

    // an ion bolt: through the shields, then into the systems, never the hull.
    // Enough of it disables the ship (shipStats' systemThreshold). The player
    // can't be disabled: their shields take it and no more.
    function applyIon(mesh, amount, isPlayer) {
        const shieldDamage = Math.min(Math.max(0, mesh.shields), amount);
        mesh.shields -= shieldDamage;
        if(isPlayer || mesh.disabled) return;
        mesh.ionDamage = (mesh.ionDamage || 0) + amount - shieldDamage;
        if(mesh.ionDamage < (mesh.systemThreshold || Infinity)) return;
        mesh.disabled = true;
        eventBus.post(eventType.SHIP_DISABLED, {
            designation: mesh.designation,
            userId: mesh.userId,
            name: mesh.name,
            faction: mesh.faction,
        });
    }

    function triggerEvent(sceneObjects, obj, event, hitPosition, damage, { warhead = false, crashed = false, shooterId, ion = false, weapon, collidedWith } = {}) {
        for(let i=0; i<sceneObjects.length; i++){
            if(event === eventType.EXPLOSION && sceneObjects[i].name === event){
                const isPlayer = obj.mesh.userId === userId;

                const shielded = obj.mesh.shields > 0;   // before this hit drains them
                if(ion) applyIon(obj.mesh, damage, isPlayer);
                else applyDamage(obj.mesh, damage);

                if(isPlayer) {
                    eventBus.post(eventType.PLAYER_DAMAGED, {
                        shields: obj.mesh.shields,
                        maxShields: obj.mesh.maxShields,
                        hull: obj.mesh.hull,
                        maxHull: obj.mesh.maxHull,
                    });
                } else {
                    eventBus.post(eventType.TARGET_DAMAGED, {
                        shields: obj.mesh.shields,
                        maxShields: obj.mesh.maxShields,
                        hull: obj.mesh.hull,
                        maxHull: obj.mesh.maxHull,
                        userId: obj.mesh.userId,
                        designation: obj.mesh.designation,
                    });
                }

                // flash and sparks at actual hit point
                sceneObjects[i].trigger(hitPosition, { ship: obj.mesh, shielded, warhead });
                // who hit what, for the pilot's hit counts (MissionGoals)
                if(shooterId && !crashed) {
                    eventBus.post(eventType.SHOT_HIT, { shooterId, warhead, designation: obj.mesh.designation });
                }
                // console.log(`Update ${obj.mesh.name} Hull: ${obj.mesh.hull}`);

                if(obj.mesh.hull <= 0){
                    // the killer by name, for the log (a craft already gone
                    // leaves its id: a computer pilot's is its designation)
                    const shooter = shooterId && scene && scene.children
                        ? scene.children.find(child => child.userId === shooterId) : null;

                    // post so MultiPlayer can clean up hudShips
                    eventBus.post(eventType.SHIP_DESTROYED, {
                        userId: obj.mesh.userId,
                        designation: obj.mesh.designation,
                        name: obj.mesh.name,
                        faction: obj.mesh.faction,
                        ...(crashed ? { crashed, ...(collidedWith ? { collidedWith } : {}) } : {}),
                        // LASER, TURBOLASER or a warhead's type (none for a ram)
                        ...(weapon ? { weapon } : {}),
                        // who did it (a userId), when it was a shot or a ram
                        ...(shooterId ? { killedBy: shooterId, killer: (shooter && shooter.designation) || shooterId } : {}),
                    });

                    if(sceneConstants.multiPlayer.active){
                        console.log(`${obj.mesh.name}: ${obj.mesh.userId} has been destroyed!`);
                        if(obj.mesh.userId === userId){
                            console.log(`I died as ${userId} ending game`);
                            eventBus.post(eventType.GAME_STATE_LOCAL_END, obj.mesh.userId);
                        } else {
                            // remove mesh from game
                            // search through scene to make sure we kill the right one and remove the group too
                            scene.children.forEach(child => {
                                if(child.userId === obj.mesh.userId){
                                    console.log(`${child.name}: ${obj.mesh.userId} userId has been destroyed!`);
                                    scene.remove(child);
                                    sceneObjects.splice(sceneObjects.indexOf(obj), 1);
                                }
                            });
                        }
                        eventBus.post(eventType.GAME_STATE, {
                            position: obj.mesh.position,
                            rotation: obj.mesh.rotation,
                            scale: obj.mesh.scale,
                            type: "DESTROYED",
                            userIdDestroyed: obj.mesh.userId,
                            userNameDestroyed: obj.mesh.name
                        });
                    } else {
                        // remove mesh from game
                        // search through scene to make sure we kill the right one and remove the group too
                        scene.children.forEach(child => {
                            if(child.userId === obj.mesh.userId){
                               console.log(`${child.name}: ${child.userId} has been destroyed!`);
                               scene.remove(child);
                               sceneObjects.splice(sceneObjects.indexOf(obj), 1);
                            }
                        });
                    }
                }
            }
        }
    }

    // damage from something other than a weapon: obj is the ship's scene subject
    const applyHit = (sceneObjects, obj, hitPosition, damage, options) =>
        triggerEvent(sceneObjects, obj, eventType.EXPLOSION, hitPosition, damage, options);

    return {
        checkCollision,
        applyHit
    }
}
