// The enemy pilots' ranks rise battle by battle (campaignMenu/enemyRanks.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import campaign from '../webGL/js/campaignMenu/campaign.js';
import { BATTLE_RANKS, ranksFor } from '../webGL/js/campaignMenu/enemyRanks.js';
import { SKILLS } from '../webGL/js/data/pilotSkill.js';
import { hostile } from '../webGL/js/data/sides.js';

const ships = mission => [...(mission.imperials || []), ...(mission.rebels || [])];

test('the ranks never fall from one battle to the next, from the prologue to Battle 13', () => {
    for (let n = 1; n <= 13; n++) {
        assert.ok(SKILLS[BATTLE_RANKS[n].pilots] >= SKILLS[BATTLE_RANKS[n - 1].pilots], `battle ${n} pilots`);
        assert.ok(SKILLS[BATTLE_RANKS[n].leads] >= SKILLS[BATTLE_RANKS[n].pilots], `battle ${n} leads`);
    }
});

test('every enemy pilot in the campaign has a rank; allies and the missions\' own ranks are left alone', () => {
    // Battle 2's Dimok and Ripoblus: officers, their flight leaders veterans
    const sos = campaign.missionRespondSOS;
    const enemies = ships(sos).filter(ship => hostile('IMPERIAL', ship.faction) && !ship.playerName);
    assert.ok(enemies.length > 0);
    enemies.forEach(ship => assert.ok(['OFFICER', 'VETERAN'].includes(ship.skill), `${ship.designation} ${ship.skill}`));
    assert.ok(enemies.some(ship => /_1$/.test(ship.designation) && ship.skill === 'VETERAN'));
    // the exam keeps its own: novices and Skerris an officer
    assert.equal(ships(campaign.missionAcademyExam).find(ship => ship.designation === 'SKERRIS').skill, 'OFFICER');
    // Battle 1's Rebels: novices, with their one officer lead a mission
    assert.deepEqual(ranksFor('missionRedAlert'), BATTLE_RANKS[1]);
    const red = ships(campaign.missionRedAlert).filter(ship => ship.faction === 'REBELLION' && ship.skill);
    assert.ok(red.every(ship => ['NOVICE', 'OFFICER'].includes(ship.skill)));
    // our own side flies at the default
    [campaign.missionRespondSOS, campaign.missionInterceptAttack].forEach(mission => ships(mission)
        .filter(ship => ship.faction === 'IMPERIAL')
        .forEach(ship => assert.equal(ship.skill, undefined, ship.designation)));
    // and a mission that is no battle's has none
    assert.equal(ranksFor('missionCustom_anything'), null);
});
