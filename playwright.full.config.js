// npm run test:e2e:full: every test, with the real models drawn on this
// machine's graphics card. Needs Chrome installed. Not run by CI.
process.env.E2E_FULL = '1';   // read by e2e/game.js

const fast = require('./playwright.config.js');

module.exports = {
    ...fast,
    grepInvert: undefined,
    workers: 2,
    use: {
        ...fast.use,
        launchOptions: { channel: 'chrome', args: ['--enable-gpu', '--ignore-gpu-blocklist'] }
    }
};
