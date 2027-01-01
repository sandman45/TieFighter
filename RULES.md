# Game rules

How the game's craft, weapons, power and computer pilots work, and where each rule comes from. Most numbers come from the original TIE Fighter (1995, CD edition): from its craft and weapon tables and from its code, read from `Z_TIE__.EXE`. The reverse-engineering notes are in `Rea/Sources/tiefighter`. Rules that are this game's own are marked **(ours)**.

## Units

| | |
|---|---|
| Length | a TIE Fighter is 1.98 units long (566 of the original's units) |
| Durability | the original's hull and shield numbers ÷ 10 (TIE hull 1000 → 100) |
| Speed | the original's speed × 0.6 / 225 per step; the game runs 90 steps a second (60 × pace 1.5), so a TIE at top speed does 54 units/s. MGLT = original speed ÷ 2.25 |
| Distance | one unit of the original's mission map (its waypoints) is 256 of its world units, 0.9 here at true scale. Red Alert is laid out at 1.1 of the original's map units (×1.23 true scale); every mission after it, in Battle 1 and Battle 2, at 1.76 (×1.97) **(ours)**: craft here fly about 3.5 times as fast as the original's for their size (a TIE does 27 of its lengths a second, the original's 7.7), so at true scale every run took a third of the original's time. Spread out, they take about half |
| Time | the original's "second" is 236 ticks of its 250 Hz clock, 0.944 real seconds; every time here is converted to real seconds |
| Map | 5000 across and 3000 high (2500 out each way from the middle, 1500 up and down) unless a mission sets its own: Battle 1's missions after the first are 7000 across. Over a planet (the academy flies over Montross) the height limit stops 100 short of it, so nobody can fly into it: 1700 high there. Ships start, and fly their routes, at least 500 from any edge **(ours)** |

The code for all of this is in `webGL/js/data/shipStats.js`, `warheadStats.js` and `handling.js`.

## Craft

From the original's craft table (`shipStats.js`). Agility is the craft's turn rates against the TIE/ln's, and scales every turn, climb and roll. Size class decides how much a hit does (see [Damage](#damage)). *Breaks off after* is how many hits an AI craft takes on one attack run before it gives the run up.

| Craft | Hull | Shields | MGLT | Units/s | Agility | Laser | Size class | Ion to disable | Breaks off after | Hyperdrive | Warheads (default) |
|---|---|---|---|---|---|---|---|---|---|---|---|
| TIE Fighter | 100 | none | 100 | 54 | 1.00 | 20 | 0 | 50 | 2 hits | no | none |
| TIE Interceptor | 175 | none | 111 | 59 | 1.07 | 20 | 0 | 100 | 2 | no | none |
| TIE Bomber | 300 | none | 80 | 43 | 0.92 | 20 | 0 | 150 | 3 | no | 6 torpedoes |
| TIE Advanced | 150 | 250 | 145 | 78 | 1.11 | 20 | 0 | 125 | 4 | yes | 8 missiles |
| TIE Defender | 150 | 500 | 156 | 84 | 1.22 | 20 | 0 | 100 | 4 | yes | 8 missiles |
| Assault Gunboat | 300 | 500 | 90 | 49 | 0.97 | 20 | 0 | 250 | 5 | yes | 16 missiles |
| X-wing | 210 | 250 | 100 | 54 | 0.81 | 25 | 0 | 70 | 4 | yes | 4 torpedoes |
| Y-wing | 420 | 375 | 80 | 43 | 0.59 | 25 | 0 | 300 | 4 | yes | 6 torpedoes |
| A-wing | 150 | 250 | 120 | 65 | 1.02 | 25 | 0 | 50 | 4 | yes | 12 missiles |
| B-wing | 630 | 500 | 91 | 50 | 0.71 | 25 | 0 | 450 | 4 | yes | 10 torpedoes |
| Shuttle | 250 | 500 | 67 | 36 | 0.71 | 25 | 0 | 200 | 4 | yes | none |
| Escort Shuttle | 350 | 600 | 73 | 40 | 0.66 | 25 | 0 | 200 | 4 | yes | none |
| Transport | 400 | 400 | 56 | 30 | 0.46 | 20 | 1 | 350 | — | yes | none |
| Container Transport | 350 | 250 | 33 | 18 | 0.33 | 25 | 1 | 275 | — | yes | none |
| Cargo Ferry | 350 | 300 | 22 | 12 | 0.33 | 25 | 1 | 300 | — | yes | none |
| Corellian Corvette | 500 | 500 | 22 | 12 | 0.32 | 25 | 3 | 400 | — | yes | none |
| Nebulon-B Frigate | 1000 | 800 | 18 | 10 | 0.13 | 20 | 3 | 800 | — | yes | none |
| Star Destroyer | 1500 | 1500 | 11 | 6 | 0.11 | 25 | 4 | 1250 | — | yes | none |
| XQ Platform | 1000 | 1000 | 0 | 0 | — | 25 | 5 | 600 | — | no | none |
| Nav buoy | 50 | none | 0 | 0 | — | — | 0 | 100 | — | no | none |
| Assault Transport | 1000 | 1000 | 67 | 36 | 0.56 | 20 | 1 | 800 | — | yes | none |
| Lt Calamari Cruiser | 800 | 800 | 13 | 7 | 0.11 | 25 | 4 | 1200 | — | yes | none |
| Container C | 50 | 50 | 0 | 0 | — | — | 1 | 40 | — | no | none |
| Contact mine | 50 | none | 0 | 0 | — | 25 | 0 | 100 | — | no | none (Type C: 1 missile) |
| Z-95 Headhunter | 150 | 100 | 100 | 54 | 0.66 | 25 | 0 | 50 | 4 | yes | none |
| System Patrol Craft | 600 | 750 | 78 | 42 | 0.44 | 20 | 1 | 200 | — | yes | none |
| Tug | 50 | none | 11 | 6 | 1.00 | 20 | 1 | 40 | — | no | none |
| Modular Conveyor | 300 | 350 | 27 | 14 | 0.34 | 25 | 1 | 250 | — | yes | none |
| Mod. Corvette | 500 | 500 | 22 | 12 | 0.32 | 25 | 3 | 400 | — | yes | none |
| Escort Carrier | 900 | 900 | 13 | 7 | 0.13 | 20 | 3 | 800 | — | yes | none |
| Victory Star Destroyer | 1000 | 1000 | 9 | 5 | 0.11 | 25 | 4 | 800 | — | yes | none |

Notes:
- Battle 2's civilian shuttles (Nazaar, Omlaut) are plain Shuttles, on the Ministry-class model. The Escort Carrier, like a Star Destroyer or frigate, launches its side's TIEs.
- **Shields** are one pool here. The original has front and rear arcs, and this game gives each craft one arc's worth.
- **Laser** is the damage of one bolt, before the size class. Rebel craft fire 25 and Imperial craft 20, with no fall-off over range.
- **Warheads:** a mission can change a craft's load. Counter-Attack's TIE Bombers carry 12 torpedoes, Red Alert's TIE Fighters 4 missiles, Outpost D-34's Interceptors 12 missiles, and the transports that attack the Lulsla 6 torpedoes (Mission 5) or 4 heavy rockets (Mission 6).
- **Contact mines** (the original's types 75–79, past its craft table: STRINGS.DAT gives them a 5 RU hull, like the probes and buoys) hold where they were laid and fire one laser at any enemy in range, fighter or transport. A **Type C** mine also launches its one missile at whoever shoots it. Fighters don't chase mines: they are left to the player, and to craft sent against them (Mission 6's assault transports). The original's Mine Type B, with an ion cannon, isn't in any mission yet.
- **Hyperdrive:** in the original's table only platforms and buoys have none. **(ours)** The TIE/ln, Interceptor and Bomber have none either, as in the films, so they never jump out, and they never jump in: a TIE group that joins a mission part way through launches from under its mothership (the player's dock ship, or else the nearest Star Destroyer or frigate of its side), and jumps in only if there is none.

## Power: lasers, shields and speed

Each craft has a laser setting and a shield setting from 0 to 4, both starting at 2.

| Setting | Lasers | Shields | Top speed, for each of the two |
|---|---|---|---|
| 4 | recharge fast | recharge fast | −¼ |
| 3 | recharge | recharge | −⅛ |
| 2 | hold | hold | ±0 |
| 1 | drain into the engines | drain into the engines | +⅛ |
| 0 | drain fast | drain fast | +¼ |

**Speed rule** (the original's code, at 0x1FA6A): top speed × (1 + (6 − lasers − shields − beam) ÷ 8). The TIE Advanced uses ÷ 16. No craft here has a beam weapon, so beam stays at 2. Each step above 2 costs an eighth of top speed, and each step below 2 gives one.

TIE Fighter top speed by laser setting (it has no shields, so its shield setting stays at 2):

| Lasers (F9) | Charge per cannon | Top speed |
|---|---|---|
| 4 | +4 a second | 75% |
| 3 | +2 a second | 87.5% |
| 2 | holds | 100% |
| 1 | −2 a second | 112.5% |
| 0 | −4 a second | 125% |

A craft with shields recharging both at 4 flies at 50%. Both at 0 gives 150%.

**Laser charge:**
- Each cannon holds 0–127.
- Each update the charge changes by (setting − 2) × 2 per cannon.
- A shot costs the player 4 per cannon fired, and a computer pilot 1.

**Shields:**
- Each update a shield changes by (setting − 2) × 20 of the original's units, which is **4.24 a second at setting 4** and 2.12 at 3.
- A shield can charge to twice the craft's base strength. The HUD reads 100% at the base.
- Only size classes 0 and 1 recharge (fighters, shuttles and transports). Capital ships and platforms never do.
- Ion damage that gets through the shields knocks out the shield generator, and then nothing recharges.

Keys: **F9** steps the laser setting and **F10** the shield setting (0 → 4, then back to 0). Code: `controls/PowerSystem.js`.

### How computer pilots set their power

Each computer-flown craft of size class 0 or 1, on either side, sets its own power once an update, as the original's AI does (`ai/aiPower.js`). Capital ships stay at 2 on everything.

| | Setting 4 | Setting 3 | Setting 2 |
|---|---|---|---|
| Shields | below ¼ of the cap | below the cap | full |
| Lasers | charge below 32 | below 96 | 96 and over |

So:
- **A shielded craft** arrives with its base shields, half its cap. It recharges at 3, flying at **87.5%**, until it reaches the cap, about 2 minutes for an X-wing.
- **Hit it hard** (below a quarter of the cap) and it recharges at 4, slowing to **75%**.
- **The TIE Fighter, Interceptor and Bomber** have no shields. Only their lasers can slow them, and a long fight drains them only slowly, at 1 per shot.
- **A craft whose cannons are empty** can't fire until they recharge.

Not yet: turrets (transports' batteries, capital ships' guns) don't spend charge. The original caps AI shields differently by side (3× for one side, scaled for the others), where this game uses 2× for everyone.

## Damage

| What | Damage |
|---|---|
| Laser bolt | 25 Rebel, 20 Imperial |
| Turbolaser (capital ships' heavy guns) | 50 Rebel, 40 Imperial |
| Concussion missile | 300 |
| Proton torpedo | 1000 |
| Advanced missile | 600 |
| Advanced torpedo | 1500 |
| Heavy rocket | 3500 |
| Ramming | 4 × the other craft's collision size, ÷ 10: a TIE rammed by a TIE takes 130, by a transport 240, before speed |

**Size class.** Every hit (lasers and warheads alike) is divided by the target's size class:

| Size class | Craft | Hits do |
|---|---|---|
| 0 | fighters, shuttles, buoys | full damage |
| 1 | transports, assault transports, container transports, cargo ferries, containers, modular conveyors, patrol craft, tugs | full damage |
| 3 | corvettes (modified ones too), frigates, escort carriers, bulk freighters | ¼ |
| 4 | Star Destroyers (Imperial and Victory), cruisers (the Lt Calamari Cruiser) | 1/16 |
| 5 | platforms, stations | 1/16 |
| 6 | the Super Star Destroyer (a class of ours: the original's table lists one as a copy of the ISD, class 4, and never uses it; not in any mission yet) | 1/64 |

So a torpedo does 1000 to a transport, 250 to a corvette and 62.5 to a Star Destroyer.

**Order:** shields take damage first, then the hull. At hull 0 the craft is destroyed.

**Ion cannons** (assault gunboats, Omega's transports) do no hull damage. Flying a gunboat (or a Y-wing or B-wing), **X** switches your own guns between lasers and ion cannons.
- They drain shields first, then build system damage.
- Any system damage stops shield recharge and the hyperdrive, and cuts the engines in proportion, down to a fifth.
- At the craft's threshold (*Ion to disable* above) the craft is **disabled**: dead in space, ready to be boarded and captured.

**Ramming:**
- Fighters, shuttles and transports bounce off each other, and damage scales with how hard they hit.
- Hitting a capital ship destroys you, unless your throttle is at docking speed.

## Warheads

From the original's weapon tables (`warheadStats.js`).

| Warhead | Damage | Speed (units/s) | Burns for | Turn per second at a full lock |
|---|---|---|---|---|
| Concussion missile | 300 | 120 | 28.3 s | 9,216 / 65,536 of a circle |
| Proton torpedo | 1000 | 60 | 56.6 s | 6,144 |
| Advanced missile | 600 | 144 | 23.6 s | 18,432 |
| Advanced torpedo | 1500 | 72 | 47.2 s | 9,216 |
| Heavy rocket | 3500 | 42 | 56.6 s **(ours)** | 6,144 **(ours)** |

**Locking on:**
- The lock builds while the target is in your sights and in range, and drains at the same rate when it isn't. A full lock takes **4.72 s** (5 of the original's seconds).
- **Lock quality** is the whole seconds of lock, 0–6, and a full lock gives 5. It sets how hard the warhead can turn and how much speed it sheds when the target is outside that turn.
- A warhead never slows below 200 of the original's speed units. The heavy rocket, at 175, never slows at all.
- The heavy rocket's damage, speed and load (half a launcher's count) are the original's. Its burn time and steering aren't decoded, so it has the torpedo's **(ours)**.

**Lock range:**

| Target | Range |
|---|---|
| Fighters and shuttles | 356 (computer pilots) |
| **(ours)** Your missiles, fighters and shuttles | 500 |
| Transports, container transports, cargo ferries | 600 **(ours)** |
| Capital ships | 855 |
| **(ours)** Your torpedoes, any target | 855 |

**In the sights:** the target's centre must be within 3 × its apparent radius of your boresight. That cone is never tighter than about 2° (9/256 rad), or about 6° (0.1 rad) for transports and bigger **(ours)**, and never wider than about 21°.

**Too close to launch (ours):** nobody launches inside 50 units of a fighter or shuttle, or 150 of a transport or capital ship, measured to the target's hull. The original's player had no limit, and its AI broke off at about 18–57 units.

**Shooting warheads down:**
- Every warhead in flight can be shot down with one laser hit, or by a warhead launched at it.
- **(ours)** Turbolasers (capital ships' heavy guns) never hit a warhead: they are for ships. Otherwise a cruiser firing on the transports coming at it shot down every rocket they launched.
- **I** targets the nearest warhead homing on you, or else the nearest enemy warhead. This is the original's "Missile Warning! Key to Target?" (STRINGS.DAT 321).
- **Point defence:** a computer-flown craft on a flight plan (transports, shuttles and the like, never a starfighter: B-wings included, whatever their orders) carrying concussion or advanced missiles fires one at each warhead homing on it, between 40 and 400 units out, if no missile is already after it. It waits a third of a second between launches. Torpedoes are never used this way. This is the original's AI condition c08, which it runs only for the starship and wait orders, never a fighter's attack or dogfight orders: fighters don't shoot your warheads down.

**Who launches at what** (the original's AI, condition c30): computer pilots launch warheads only at **size class 3 and up** (corvettes, frigates, Star Destroyers, platforms). Everything else gets lasers. The exceptions:
- point defence, above;
- **your wingmen** may also torpedo the ships they're ordered to strike (Counter-Attack: the ferries, then the transports, then the shuttles).

A computer pilot on a warhead run flies at 75% throttle and launches a pair each pass, locking again each time.

**Threat warnings:**
- **LOCK** (amber, blinking, a slow beep): an enemy is locking a warhead on you. The original says "An enemy craft is attempting missile lock" (STRINGS.DAT 320). As computer pilots launch only at size class 3 and up, in a fighter you see it from mines, and when you fly something bigger.
- **MISSILE** (red, a fast beep): a warhead is homing on you. "Missile Warning!" (STRINGS.DAT 321): I targets it.
- **IN SIGHTS** (red, ours): an enemy fighter within its gun range (115) with its nose within 10° of you.
- **ON TAIL** (amber, ours): an enemy fighter within 290, within 45° of straight behind you, chasing you or with its nose within 30° of you.
- Each is marked on screen (a ring; a diamond for a warhead), or by an arrow at the edge. Code: `HUD/threatWarning.js`.

## Ending a mission

**The debrief's statistics.** As the original's debrief gave "Ships destroyed (by player)", "Ships lost" and "Ships captured" (TIETEXT 166–168), ours counts, for the mission: enemy craft destroyed (and by you), escaped (jumped out, or docked with their carrier), captured and disabled; friendly craft lost, by name; neutral craft destroyed; and per craft its kills (the craft that dealt the destroying hit, or ram; a collision with nothing to blame counts for no one), its hits landed (lasers and warheads) and its fate. Craft that never arrived aren't counted. Code: `scenes/campaign/MissionStats.js`, `missionBriefing/missionStatsView.js`.


- A mission's primary goals may include holding out: survive for a set time (the mission builder's SURVIVE, `objectives.surviveSeconds`), counted on the mission clock, with "YOU HAVE HELD OUT" once it is up; the other primary goals must still be met.
- **(ours)** If your mothership is destroyed there is nothing left to dock with: "YOU ARE STRANDED" shows for about 6 seconds and the mission ends in the debrief. Your craft isn't destroyed and doesn't count as lost, unless you are shot down in those seconds. A backup dock (Counter-Attack's Hammer) saves you from it.
- If you are destroyed, the message and the debrief say how: who shot you down and with what (laser, turbolaser or the kind of warhead), or the ship you ran into.
- Missions made in the mission builder (CUSTOM MISSIONS) play by these same rules, but count toward neither the campaign nor your record: no completed mission, award, kill score or flight stats.

- Once the primary goals are met, or the mission has failed, you end it by docking with your mothership: slow to docking speed (0.15) beside it and press **G**.
- A mission with no mothership (Battle 1's gunboat missions, as in the original: "remain and help … or hyperspace home") ends with a jump home instead: **G** at any speed, once the goals are met or the mission has failed.

## Sides

Battles are fought between sides, as the original's IFFs: the Empire, the Rebellion, and a battle's own sides. Battle 2's are the Dimok (blue in the CMD and on the target display, as the original's radio says: "coded blue in the CMD") and the Ripoblus (amber; the original's yellow, made warmer so it differs from neutral yellow), and Mission 3's refugees (violet, ours: the original's neutral side), whom both peoples hunt and we protect.

| Rule | Value | Source |
|---|---|---|
| Who fights whom | any two different sides, unless one is neutral | the original's IFFs |
| Truces | a mission may start two sides at peace, until something happens: Battle 2 Mission 1's Ripoblus until their escort shuttles come, Mission 2's Dimok the same. In Missions 4 and 5 the Dimok and Ripoblus are at peace with each other throughout | the original's IFF names: a leading 1 marks a hostile side, and the escort shuttles' attack orders |
| Orders over a truce | a battery ordered at a named craft fires on it even at peace (Epsilon's ion guns on the freighter Asbo) | the original's orders: disable, then board |
| Lasers and sounds | glowing streaks: the Empire's green, everyone else's red with the Rebels' sounds, ion cannons' blue | the Dimok and Ripoblus fly Rebel-built craft |
| Withdrawing | a side's flight groups break off and jump out once it has lost enough (Battle 2's Dimok once 7 of their 14 raiders are gone, the Ripoblus once 4 of 8); those still to come never do, and count as fled | ours, for the original's withdraw orders |
| Boarding for the cargo | Mission 4's transports take the leaders and leave the shuttle disabled, on its own side; destroying it before then fails the mission, after is allowed | the original's order: board to take cargo |
| Repairs | Mission 3's Epsilon gives the patrol craft Glas her systems back after 12 s alongside, each time she is disabled, until she has docked. Her enemies' shuttles go in one at a time and take 40 s to capture her | ours: the original's repair crew comes for the player's craft |
| "Must complete" | a craft that has to finish its run counts once aboard its mothership or away in hyperspace; Mission 5 needs 9 of the 12 TIE Advanced | the original's mission goals |
| "All but one" | a goal of driving a force off is met when all but one of it is destroyed or fled | the original's goal amount |

## Computer pilots

| Rule | Value | Source |
|---|---|---|
| Fire range | 115 units, from the firing ship's hull | the original's fire-range table, middle difficulty (86 / 115 / 143) |
| Break-off range | 18 units in a tail chase, 36 otherwise | the original's 0x1400 against small craft, doubled unless a tail chase |
| Bursts | 3 shots, then a 2–4 s pause; Imperial craft 1–2 s, so allied TIEs pull their weight (wingmen 0.4–0.8 s) | ours |
| Aiming | gunboats, dogfighters and wingmen fire only when the bolt would hit where the target will be; others fire inside a 37° cone | ours |
| Turrets | 115 units for light batteries; turbolasers 1600 | ours |
| Hold fire | wingmen and dogfighters hold fire with a friendly in the line of fire; AI bolts pass through their own side | ours |
| Breaking off a run | after *Breaks off after* hits on one pass (see [Craft](#craft)), turning away for 2–5 of the original's units of 236 ticks | the original's craft table, byte +0x14 |
| Turn, climb, roll | 140 / 120 / 170 degrees a second × skill × agility; skill is 0.6 unless the pilot has its own (see Pilot skill) | ours: the rates the missions were tuned with |
| Speed up / brake | 4 s to top speed, 1 s to halve | ours |
| Map edge | a move past the edge is refused, and the pilot turns back toward the middle for a second before taking up its goal again | ours |

**(ours)** Turret gunners aim with a spread of a share of the range, and never less than a set miss: the Escort Shuttle's rear gun fires every 1.6 s and misses by up to 5 units, else a TIE close on its tail was hit by every bolt and died in seconds.

### Pilot skill

How sharply a computer pilot turns: the share of the computer's turn, climb and roll rates (140 / 120 / 170) it flies with, before its craft's agility (`data/pilotSkill.js`). A ship config's `skill` picks a level. Without one, a pilot flies at the game's enemy skill, 60%, a veteran's. The names are the original's AI ranks (a flight group's byte +0x38), but what that byte changes in the original's code isn't traced, so the shares are **(ours)**.

| Skill | Share | X-wing turn | TIE Interceptor turn | Who |
|---|---|---|---|---|
| NOVICE | 40% | 45°/s | 60°/s | the combat exam's X-wings and Y-wings; Battle 1's Rebel and Mugaari fighters |
| OFFICER | 50% | 57°/s | 75°/s | Captain Skerris in the exam; one Rebel flight leader in each of Battle 1's missions (Red Leader, Blue 1, Red X 1, Red A 1, Blue A 1) |
| VETERAN | 60% | 68°/s | 90°/s | everyone else (the default) |
| ACE | 75% | 85°/s | 112°/s | |
| TOP_ACE | 90% | 102°/s | 134°/s | |

Your TIE Fighter turns at 80°/s.

**How each rank fights (ours).** Skill changes more than turning (`pilotSkill.js#COMBAT`; a pilot between ranks, as the F8 tuner's enemy skill can make one, fights in proportion between them). VETERAN, every pilot's default, fights as the computer pilots always have; the ranks scale down from it and up from it.

| Skill | Turn share | Shots a burst | Pause between bursts | Fires when | Accuracy (volley thrown off within) | Hits before breaking off a run | Jinks |
|---|---|---|---|---|---|---|---|
| NOVICE | 40% | 2 | × 1.5 (Imperial 1.5-3 s, others 3-6 s) | its bolts would strike | 1.5° | its craft's − 1 (at least 1) | no |
| OFFICER | 50% | 3 | × 1.25 | its bolts would strike | 0.8° | its craft's | no |
| VETERAN | 60% | 3 | × 1 (Imperial 1-2 s, others 2-4 s) | its bolts would strike | dead on | its craft's (a TIE 2, an X-wing 4, a gunboat 5) | no |
| ACE | 75% | 5 | × 0.4 | its bolts would strike | dead on | its craft's + 2 | yes, 60% |
| TOP_ACE | 90% | 8 | × 0.2 | the lead point is within 1.25 × the target's size | dead on | its craft's + 4 | yes, fully |

A pilot jinks (`ai/evasion.js`) while an enemy fighter within 200 has its nose within 20° of it: it weaves off its course, side to side and up and down, so that pilot's sure shot stops being sure. Computer pilots fire only on a strike, so a fighter flying straight with an enemy on its tail is hit with nearly every bolt. A wingman's own pause (0.4-0.8 s) and a ship's `weapons.burstPause` are scaled the same way. Turrets aren't pilots: they keep their own aim.

**The campaign gets harder battle by battle (ours).** Every enemy pilot without a rank of its own gets its battle's (`campaignMenu/enemyRanks.js`), and a flight's leader (designation ending `_1`) the leaders' rank. Ranks set in a mission always win: the academy's exam (NOVICE rebels, Captain Skerris an OFFICER) and Battle 1 (NOVICE Rebels and Mugaari, one OFFICER flight leader a mission). Your own side's pilots fly at the default, VETERAN. Custom missions take their ranks from the builder.

| Battle | Enemy pilots | Flight leaders |
|---|---|---|
| Prologue: Skystrike Academy | NOVICE | OFFICER |
| 1 The Aftermath of Hoth | NOVICE | OFFICER |
| 2 The Sepan Civil War | OFFICER | VETERAN |
| 3 Battle on the Frontier | OFFICER | VETERAN |
| 4 Conflict at Mylok IV | VETERAN | VETERAN |
| 5 Battle for Honor | VETERAN | ACE |
| 6 Arms Race | VETERAN | ACE |
| 7 Treachery at Ottega | VETERAN | ACE |
| 8 Strategic Warfare | ACE | ACE |
| 9 T/D Technology | ACE | TOP_ACE |
| 10 New Threats | ACE | TOP_ACE |
| 11 Hunt for Zaarin | ACE | TOP_ACE |
| 12 Prelude to Endor | TOP_ACE | TOP_ACE |
| 13 The Emperor's Will | TOP_ACE | TOP_ACE |


**Going home to dock (ours, after the original's go-home order for craft with no hyperdrive).** A fighter that withdraws (a mission's withdraw trigger) and has no hyperdrive (the TIE/ln, Interceptor and Bomber), or is ordered to dock (`dockHome`), flies to the hangar under its carrier, 18 below its hull, and goes aboard: the carrier it is ordered to (`dockAt`), else the one it launched from, else the nearest Star Destroyer, frigate or escort carrier of its side. It slows as it comes in (full speed, 60% within 200, 30% within 60). If its carrier is destroyed on the way it makes for the nearest other; with none left it jumps out as before. Docked, it has left the battle, like a craft that jumped out: it no longer has to be destroyed, and earns no kill.

**Carriers launching and recalling their fighters (ours).** A fighter can be set to launch from a named carrier (`arrival.from`), from under its hull, when its arrival trigger is met (the builder's default: 5 s after the carrier arrives). A carrier with a recall (`recall`, a trigger) calls every fighter it launched home when it is met: each withdraws and, if it has no hyperdrive (or is set to dock), docks with it; any not yet launched stay aboard. With `jumpWhenAboard` the carrier then jumps out, once every one of them is aboard or destroyed. A capital ship with no orders that is told to withdraw jumps out where it is.

**With nothing left to attack (ours):**
- Fighters on your side fly to your dock ship and hold station beside it, each in its own place in a ring.
- If the dock ship is gone, they go to the backup dock once it arrives, or else to a Star Destroyer of your side.
- Enemy craft making attack runs on ships jump out instead, if they have a hyperdrive, once whatever they came to attack is gone. Enemy dogfighters keep flying their patrol.

## Your flight handling

The default (`PRESETS.DEFAULT` in `handling.js`) is the original's handling at a quicker pace. Settings → DEVELOPER → FLIGHT TUNING (the hidden panel: click the SETTINGS title five times) turns on the F8 panel, with **DEFAULT** and **ORIGINAL** buttons.

| | DEFAULT | ORIGINAL |
|---|---|---|
| Pace (everything) | 1.5 | 0.43 |
| Turn left / right | 80°/s | 80°/s |
| Turn up / down | 67°/s | 67°/s |
| Roll (Q / E) | 160°/s | 160°/s |
| Stop to full speed | 14 s | 14 s |
| Time to halve speed | 3 s | 3 s |
| Steering eases in over | 0.25 s | 0.25 s |
| Ship banks into turns | fully | fully |
| View rolls with the ship | yes | yes |
| Ship leans into turns (looks only) | 60° | none |
| Enemy skill (pilots without their own, see [Pilot skill](#pilot-skill)) | 60% | 100% |

These rates are for a craft as agile as the TIE/ln, and scale with the craft's agility. The computer pilots don't use your rates: they use their own (see [Computer pilots](#computer-pilots)), and share only pace and skill.
