// The mission builder's repo saves: /dev/missions/:key writes, lists and
// deletes webGL/missions/<key>.json and keeps missions/index.json (the list
// the game loads) in step, so a mission built in the browser can be
// committed and shipped.
//
// Off unless the server's .env sets MISSION_FILES=1, and then only for
// requests from this machine, from a page on this machine (the live server
// never sets it): everywhere else every route answers 403.

const express = require('express');
const fs = require('fs');
const path = require('path');

const KEY = /^missionCustom_[a-z0-9_]{1,40}$/;
const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]', '::1'];
const LOOPBACK = ['127.0.0.1', '::1', '::ffff:127.0.0.1'];

function fromThisMachine(req) {
    if (!LOOPBACK.includes(req.socket.remoteAddress)) return false;
    // a page elsewhere can't use a developer's local server
    const origin = req.headers.origin;
    if (!origin) return true;
    try {
        return LOCAL_HOSTS.includes(new URL(origin).hostname);
    } catch (error) {
        return false;
    }
}

function missionFiles(dir) {
    const router = express.Router();
    const indexFile = path.join(dir, 'index.json');
    const readIndex = () => {
        try {
            return JSON.parse(fs.readFileSync(indexFile, 'utf8')).missions || [];
        } catch (error) {
            return [];
        }
    };
    const writeIndex = keys => fs.writeFileSync(indexFile, JSON.stringify({ missions: [...new Set(keys)].sort() }, null, 2) + '\n');

    router.use((req, res, next) => {
        if (process.env.MISSION_FILES !== '1' || !fromThisMachine(req)) return res.status(403).json({ error: 'mission files are off' });
        next();
    });
    router.get('/', (req, res) => res.json({ missions: readIndex() }));
    router.put('/:key', express.json({ limit: '2mb' }), (req, res) => {
        const { key } = req.params;
        if (!KEY.test(key)) return res.status(400).json({ error: 'bad key' });
        if (!req.body || req.body.key !== key) return res.status(400).json({ error: 'the mission\'s key must match' });
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, `${key}.json`), JSON.stringify(req.body, null, 2) + '\n');
        writeIndex([...readIndex(), key]);
        res.json({ saved: key });
    });
    router.delete('/:key', (req, res) => {
        const { key } = req.params;
        if (!KEY.test(key)) return res.status(400).json({ error: 'bad key' });
        const file = path.join(dir, `${key}.json`);
        if (fs.existsSync(file)) fs.unlinkSync(file);
        writeIndex(readIndex().filter(each => each !== key));
        res.json({ removed: key });
    });
    return router;
}

module.exports = { missionFiles, KEY };
