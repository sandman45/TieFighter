// The service record: ranks by battles (never score), wings, battle medals,
// mission pins, the Secret Order, craft certifications, and the secondary and
// bonus goals that feed them.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { logLines } from './support/page.mjs';
import bus from '../webGL/js/eventBus/EventBus.js';
import events from '../webGL/js/eventBus/events.js';
import battles from '../webGL/js/campaignMenu/battles.js';
import campaign from '../webGL/js/campaignMenu/campaign.js';
import pilots from '../webGL/js/pilot/PilotStore.js';
import { serviceRecord, newAwards, secretOrderLine, RANKS, MEDALS } from '../webGL/js/pilot/awards.js';
import MissionGoals, { missionGoalResults, goalsBriefing } from '../webGL/js/scenes/campaign/MissionGoals.js';

beforeEach(() => localStorage.clear());

const ACADEMY = battles[0].missions.map(mission => mission.key);
// Battle 1's missions made so far
// (the playable ones: a coming-soon mission has its key, but can't be flown yet)
const BATTLE_1 = battles[1].missions.filter(mission => mission.key && !mission.comingSoon).map(mission => mission.key);
const cert = (record, name) => record.certs.find(c => c.name === name);

// a small campaign: the academy, then numbered battles of one mission each
const fakeBattles = (count, { comingSoon = false } = {}) => [
    { prologue: true, number: null, name: 'PROLOGUE', title: 'ACADEMY', missions: [{ key: 'missionA', craft: 'TIE FIGHTER', title: 'A' }] },
    ...Array.from({ length: count }, (_, i) => ({
        number: i + 1, name: `BATTLE ${i + 1}`, title: `B${i + 1}`,
        missions: [{ key: `mission${i + 1}`, craft: 'TIE BOMBER', title: `M${i + 1}` }, ...(comingSoon ? [{ title: 'COMING SOON', craft: 'TIE BOMBER' }] : [])],
    })),
];
const throughBattle = n => ['missionA', ...Array.from({ length: n }, (_, i) => `mission${i + 1}`)];

test('a new pilot is a cadet with nothing yet', () => {
    const record = serviceRecord({});
    assert.equal(record.rankName, 'FLT. CADET');
    assert.equal(record.wings, false);
    assert.equal(record.distinguished, false);
    assert.equal(record.medals.length, 13);
    assert.deepEqual(record.medals.map(m => m.name), MEDALS);
    assert.ok(record.medals.every(m => !m.earned));
    assert.ok(record.certs.every(c => !c.patch && !c.medallion));
    assert.equal(record.secretOrder.level, 0);
    assert.deepEqual(record.nextPromotion, { battle: 0, rank: 1 });
});

test('graduating the academy gives wings, FLT. OFFICER and the craft certifications', () => {
    const record = serviceRecord({ completedMissions: ACADEMY });
    assert.equal(record.rankName, 'FLT. OFFICER');
    assert.equal(record.wings, true);
    // five exercises in the TIE/ln, one in the bomber
    assert.deepEqual([cert(record, 'TIE FIGHTER').missions, cert(record, 'TIE FIGHTER').patch, cert(record, 'TIE FIGHTER').medallion], [5, true, 'BRONZE']);
    assert.deepEqual([cert(record, 'TIE BOMBER').patch, cert(record, 'TIE BOMBER').medallion], [true, null]);
    assert.equal(cert(record, 'TIE INTERCEPTOR').patch, false);
});

test('a battle\'s medal comes when all its missions are done, and shows how far along it is', () => {
    const halfway = serviceRecord({ completedMissions: [...ACADEMY, 'missionOne'] }).medals[0];
    assert.deepEqual([halfway.done, halfway.earned], [1, false]);
    // every mission of Battle 1 flown: its medal (none while some are still to come)
    const record = serviceRecord({ completedMissions: [...ACADEMY, ...BATTLE_1] });
    const first = record.medals[0];
    assert.deepEqual([first.battle, first.name, first.done], [1, 'MEDAL OF REDEMPTION', BATTLE_1.length]);
    assert.equal(first.missions, battles[1].missions.length);
    assert.equal(first.earned, BATTLE_1.length === battles[1].missions.length);
    assert.equal(record.medals[1].earned, false);
    assert.equal(cert(record, 'TIE FIGHTER').medallion, 'SILVER');   // seven TIE/ln missions

    const whole = fakeBattles(2), unfinished = fakeBattles(2, { comingSoon: true });
    assert.equal(serviceRecord({ completedMissions: throughBattle(1) }, whole).medals[0].earned, true);
    assert.equal(serviceRecord({ completedMissions: throughBattle(1) }, unfinished).medals[0].earned, false);
    // nor a promotion: battle 2 done, but not all of it made
    assert.equal(serviceRecord({ completedMissions: throughBattle(2) }, unfinished).rankName, 'FLT. OFFICER');
    assert.equal(serviceRecord({ completedMissions: throughBattle(2) }, whole).rankName, 'LIEUTENANT');
});

test('promotions come after battles 2, 5, 9 and 13, never from score', () => {
    const list = fakeBattles(13);
    const rankAfter = n => serviceRecord({ completedMissions: throughBattle(n), score: 1e9 }, list).rankName;
    assert.equal(serviceRecord({ score: 1e9 }, list).rankName, 'FLT. CADET');
    assert.deepEqual([0, 1, 2, 4, 5, 8, 9, 12, 13].map(rankAfter),
        ['FLT. OFFICER', 'FLT. OFFICER', 'LIEUTENANT', 'LIEUTENANT', 'CAPTAIN', 'CAPTAIN', 'COMMANDER', 'COMMANDER', 'GENERAL']);
    assert.equal(RANKS.length, 6);
    assert.equal(serviceRecord({ completedMissions: throughBattle(13) }, list).nextPromotion, null);
});

test('mission pins and the Secret Order come from secondary and bonus goals', () => {
    const list = fakeBattles(6);
    const goals = (n, bonus) => Object.fromEntries(throughBattle(n).slice(1).map(key => [key, { secondary: true, bonus }]));
    const none = serviceRecord({ completedMissions: throughBattle(6), missionGoals: goals(6, false) }, list);
    assert.equal(none.pins.length, 6);
    assert.ok(none.pins.every(pin => pin.secondary && !pin.bonus));
    assert.equal(none.secretOrder.level, 0);
    const levelAt = n => serviceRecord({ completedMissions: throughBattle(n), missionGoals: goals(n, true) }, list).secretOrder;
    assert.deepEqual([levelAt(1).title, levelAt(3).title, levelAt(6).title], ['FIRST INITIATE', 'SECOND CIRCLE', 'THIRD CIRCLE']);
    assert.deepEqual(levelAt(1).next, { title: 'SECOND CIRCLE', bonuses: 3 });
    // goals of a mission not completed don't count
    assert.equal(serviceRecord({ completedMissions: [], missionGoals: goals(3, true) }, list).pins.length, 0);
    assert.equal(secretOrderLine(1, 'FIRST INITIATE'), 'You are a First Initiate of the Secret Order of the Emperor.');
    assert.equal(secretOrderLine(2, 'SECOND CIRCLE'), 'You are in the Second Circle of the Secret Order of the Emperor.');
    assert.equal(secretOrderLine(6, "EMPEROR'S HAND"), "You are the Emperor's Hand in the Secret Order of the Emperor.");
});

test('the debrief is told what a mission earned, with the original\'s lines', () => {
    const before = serviceRecord({ completedMissions: ACADEMY.slice(0, 5) });
    const after = serviceRecord({ completedMissions: ACADEMY, missionGoals: { missionAcademyExam: { secondary: true, bonus: true } } });
    const awards = newAwards(before, after);
    const kinds = awards.map(a => a.kind);
    assert.deepEqual(kinds, ['rank', 'wings', 'pin', 'pin']);   // an academy bonus is no step in the Secret Order
    assert.equal(awards[0].text, 'You advanced to FLT. OFFICER.');

    const one = newAwards(serviceRecord({ completedMissions: [] }), serviceRecord({ completedMissions: ['missionAcademyCourse'] }));
    assert.deepEqual(one.map(a => [a.kind, a.text]), [['patch', 'You received a training patch!']]);
    const medallion = newAwards(after, serviceRecord({ completedMissions: [...ACADEMY, ...BATTLE_1] }));
    // (all of Battle 1 flown: its medal; its TIE missions a medallion; the Interceptor's and
    // the gunboat's missions their training patches)
    assert.deepEqual(medallion.map(a => a.kind), ['medal', 'medallion', 'patch', 'patch']);
    assert.equal(medallion[1].text, 'You received a new medallion!');
    assert.equal(medallion[1].medallion, 'SILVER');
    const list = fakeBattles(2);
    const medal = newAwards(serviceRecord({ completedMissions: ['missionA'] }, list), serviceRecord({ completedMissions: throughBattle(1) }, list));
    assert.deepEqual(medal.map(a => [a.kind, a.text]), [['medal', 'You received a medal!'], ['patch', 'You received a training patch!']]);
    assert.deepEqual(newAwards(after, after), []);
});

test('the pilot store keeps the best goals of each mission and adds up the career', () => {
    pilots.completeMission('missionAcademyCourse');
    pilots.recordMissionGoals('missionAcademyCourse', { secondary: true, bonus: false });
    pilots.recordMissionGoals('missionAcademyCourse', { secondary: false, bonus: true });
    assert.deepEqual(pilots.getActivePilot().missionGoals.missionAcademyCourse, { secondary: true, bonus: true });
    pilots.recordFlightStats({ laserShots: 10, laserHits: 4, craftLost: 1 });
    pilots.recordFlightStats({ laserShots: 6, laserHits: 2, warheadsFired: 2, warheadsHit: 1 });
    pilots.awardKillScore();
    const record = pilots.getServiceRecord();
    assert.deepEqual(record.career, { laserShots: 16, laserHits: 6, craftLost: 1, warheadsFired: 2, warheadsHit: 1, kills: 1 });
    assert.equal(record.pins[0].bonus, true);
    assert.equal(record.secretOrder.level, 0);   // an academy mission's
    assert.equal(pilots.getActivePilot().rank, 'FLT. CADET');
});

test('every academy bonus goal makes a Distinguished Graduate; the Secret Order waits for Battle 1', () => {
    const allBonus = keys => Object.fromEntries(keys.map(key => [key, { secondary: false, bonus: true }]));
    const academy = serviceRecord({ completedMissions: ACADEMY, missionGoals: allBonus(ACADEMY) });
    assert.deepEqual([academy.wings, academy.distinguished, academy.secretOrder.level, academy.secretOrder.bonuses], [true, true, 0, 0]);
    // one academy bonus short, or not yet graduated: not yet
    assert.equal(serviceRecord({ completedMissions: ACADEMY, missionGoals: allBonus(ACADEMY.slice(1)) }).distinguished, false);
    assert.equal(serviceRecord({ completedMissions: ACADEMY.slice(1), missionGoals: allBonus(ACADEMY) }).distinguished, false);

    const before = serviceRecord({ completedMissions: ACADEMY, missionGoals: allBonus(ACADEMY.slice(1)) });
    const awards = newAwards(before, academy);
    assert.deepEqual(awards.map(a => [a.kind, a.name, a.text]), [
        ['distinguished', 'DISTINGUISHED GRADUATE', 'You graduated with distinction!'],
        ['pin', battles[0].missions[0].title, 'All Bonus goals completed'],
    ]);

    // a battle's bonus is the first step in the Order
    const battle = serviceRecord({ completedMissions: [...ACADEMY, 'missionOne'], missionGoals: allBonus([...ACADEMY, 'missionOne']) });
    assert.deepEqual([battle.secretOrder.title, battle.secretOrder.bonuses], ['FIRST INITIATE', 1]);
    assert.deepEqual(newAwards(academy, battle).map(a => a.kind), ['pin', 'medallion', 'secretOrder']);
});

test('secondary and bonus goals are judged from the mission\'s events', () => {
    const goals = MissionGoals({
        playerUserId: 'me',
        config: {
            secondary: [
                { text: 'look', inspect: ['T1', 'T2'] },
                { text: 'aim', accuracy: 50 },
            ],
            bonus: [
                { text: 'fast', within: 60 },
                { text: 'mine', killedByPlayer: ['ACE'], survive: ['WING'] },
                { text: 'clean', noDamage: true },
            ],
        },
    });
    goals.update(100);
    bus.post(events.TARGET_IDENTIFIED, { designation: 'T1' });
    assert.equal(missionGoalResults().secondary, false);
    bus.post(events.TARGET_IDENTIFIED, { designation: 'T2' });
    assert.ok(logLines().some(line => line.includes('SECONDARY GOAL COMPLETE — LOOK')));

    bus.post(events.PLAYER_FIRED, { weapon: 'laser', shots: 2 });
    bus.post(events.PLAYER_FIRED, { weapon: 'laser', shots: 2 });
    bus.post(events.SHOT_HIT, { shooterId: 'me', warhead: false });
    bus.post(events.SHOT_HIT, { shooterId: 'someone else', warhead: false });
    assert.equal(missionGoalResults().goals[1].met, false);   // 1 of 4
    bus.post(events.SHOT_HIT, { shooterId: 'me', warhead: false });
    assert.equal(missionGoalResults().secondary, true);       // 2 of 4

    bus.post(events.SHIP_DESTROYED, { designation: 'ACE', killedBy: 'wingman' });
    assert.equal(missionGoalResults().goals[3].met, false);
    bus.post(events.SHIP_DESTROYED, { designation: 'ACE', killedBy: 'me' });
    goals.update(150);
    bus.post(events.MISSION_OBJECTIVES_MET);
    let result = missionGoalResults();
    assert.deepEqual(result.goals.map(g => g.met), [true, true, true, true, true]);
    assert.equal(result.bonus, true);
    assert.deepEqual(result.stats, { laserShots: 4, laserHits: 2, warheadsFired: 0, warheadsHit: 0 });

    bus.post(events.PLAYER_DAMAGED, { hull: 90, maxHull: 100 });
    bus.post(events.SHIP_DESTROYED, { designation: 'WING' });
    result = missionGoalResults();
    assert.deepEqual([result.goals[3].met, result.goals[4].met, result.bonus], [false, false, false]);
});

test('objectives met too late miss a time goal; a mission without goals has none to meet', () => {
    const goals = MissionGoals({ playerUserId: 'me', config: { bonus: [{ text: 'fast', within: 30 }] } });
    goals.update(0);
    goals.update(31);
    bus.post(events.MISSION_OBJECTIVES_MET);
    assert.deepEqual([missionGoalResults().secondary, missionGoalResults().bonus], [null, false]);
    MissionGoals({ playerUserId: 'me', config: {} });
    assert.deepEqual([missionGoalResults().secondary, missionGoalResults().bonus], [null, null]);
});

// (secondary goals only where the original has them: Counter-Attack has none)
test('every playable mission has bonus goals, and secondary ones where the original does; they make the briefing page', () => {
    const keys = battles.flatMap(b => b.missions.map(m => m.key)).filter(Boolean);
    for (const key of keys) {
        const { secondary = [], bonus } = campaign[key].objectives;
        assert.ok(bonus.length, key);
        for (const goal of [...secondary, ...bonus]) assert.ok(goal.text && Object.keys(goal).length > 1, key);
        const html = goalsBriefing(campaign[key].objectives);
        assert.ok(html.includes('BONUS GOALS') && html.includes(bonus[0].text), key);
        if (secondary.length) assert.ok(html.includes(secondary[0].text), key);
    }
    assert.equal(campaign.missionCounterAttack.objectives.secondary, undefined);
    assert.ok(!goalsBriefing(campaign.missionCounterAttack.objectives).includes('◆'));   // no secondary goal's marker
});
