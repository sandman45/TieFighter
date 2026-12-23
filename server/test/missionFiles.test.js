// The mission builder's repo saves (src/missionFiles.js): off unless the
// server is started with MISSION_FILES=1; then it writes, lists and deletes
// missions as JSON files beside an index. Two real servers, one each way, the
// one that writes given a scratch folder (MISSION_DIR) so the repo's own
// webGL/missions is never touched.
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const SERVER_SRC_DIR = path.join(__dirname, '..', 'src');
const OFF = 3051, ON = 3052;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'missions-'));
const servers = [];

function start(port, env) {
    const server = spawn(process.execPath, ['main.js'], {
        cwd: SERVER_SRC_DIR,
        env: { ...process.env, WEB_SERVER: String(port), ...env },
        stdio: 'pipe',
    });
    servers.push(server);
    return waitFor(`http://localhost:${port}/`, 15000);
}

async function waitFor(url, timeoutMs) {
    const started = Date.now();
    while (Date.now() - started < timeoutMs) {
        try {
            if ((await fetch(url)).ok) return;
        } catch (error) { /* not up yet */ }
        await new Promise(resolve => setTimeout(resolve, 200));
    }
    throw new Error(`no server at ${url}`);
}

before(() => Promise.all([
    start(OFF, { MISSION_FILES: '0' }),
    start(ON, { MISSION_FILES: '1', MISSION_DIR: dir }),
]));

after(() => {
    servers.forEach(server => server.kill());
    fs.rmSync(dir, { recursive: true, force: true });
});

const mission = { key: 'missionCustom_test_run', title: 'Test Run', imperials: [], rebels: [] };
const put = (port, key, body) => fetch(`http://localhost:${port}/dev/missions/${key}`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
});

test('without MISSION_FILES, every mission route says no', async () => {
    assert.strictEqual((await fetch(`http://localhost:${OFF}/dev/missions`)).status, 403);
    assert.strictEqual((await put(OFF, mission.key, mission)).status, 403);
});

test('with it, a mission is written beside the index, listed, and deleted', async () => {
    const saved = await put(ON, mission.key, mission);
    assert.strictEqual(saved.status, 200);
    assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(dir, `${mission.key}.json`), 'utf8')), mission);
    assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8')), { missions: [mission.key] });
    assert.deepStrictEqual(await (await fetch(`http://localhost:${ON}/dev/missions`)).json(), { missions: [mission.key] });
    const removed = await fetch(`http://localhost:${ON}/dev/missions/${mission.key}`, { method: 'DELETE' });
    assert.strictEqual(removed.status, 200);
    assert.ok(!fs.existsSync(path.join(dir, `${mission.key}.json`)));
    assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8')), { missions: [] });
});

test('keys outside missionCustom_ names, and a body for another key, are refused', async () => {
    assert.strictEqual((await put(ON, 'missionOne', { ...mission, key: 'missionOne' })).status, 400);
    assert.strictEqual((await put(ON, 'missionCustom_..%2F..%2Fx', mission)).status, 400);
    assert.strictEqual((await put(ON, 'missionCustom_other', mission)).status, 400);
});

test('a page from another site can\'t use a developer\'s server', async () => {
    const response = await fetch(`http://localhost:${ON}/dev/missions`, { headers: { Origin: 'https://example.com' } });
    assert.strictEqual(response.status, 403);
});
