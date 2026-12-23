const { defineConfig } = require('@playwright/test');

// Scratch port so this doesn't collide with a server you already have running locally.
const PORT = process.env.E2E_WEB_SERVER_PORT || 3060;

// The menus, in a real browser. The game itself is covered by unit/.
module.exports = defineConfig({
    testDir: './e2e',
    timeout: 30000,
    fullyParallel: false,
    workers: process.env.CI ? 2 : 4,
    reporter: 'list',
    webServer: {
        command: 'node main.js',
        cwd: 'server/src',
        url: `http://localhost:${PORT}/`,
        // MISSION_FILES off whatever server/src/.env says: the mission builder's
        // tests save in the browser, never into webGL/missions
        env: { WEB_SERVER: String(PORT), MISSION_FILES: '0' },
        reuseExistingServer: !process.env.CI,
        timeout: 15000
    },
    use: {
        baseURL: `http://localhost:${PORT}`,
        screenshot: 'only-on-failure',
        launchOptions: {
            // headless chromium needs a software GL fallback to create a WebGL context
            args: ['--use-gl=angle', '--use-angle=swiftshader', '--ignore-gpu-blocklist']
        }
    }
});
