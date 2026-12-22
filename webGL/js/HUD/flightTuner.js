import { handling, PRESETS } from '../data/handling.js';
import SettingsStore from '../settings/SettingsStore.js';

// Sliders for the flight model, to find the right numbers by flying: F8 opens
// and closes them. Only while FLIGHT TUNING is on in Settings; off, the game
// flies with its own numbers (PRESETS.DEFAULT). The turn, roll and speed sliders
// are the player's only: computer pilots fly by COMPUTER_HANDLING.

const STORE = 'FLIGHT_TUNING';
const SLIDERS = [
    ['pace', 'Game speed (everything)', 0.3, 3, 0.05, value => `${value.toFixed(2)}x`],
    ['speed', 'Your top speed', 0.5, 2, 0.05, value => `${value.toFixed(2)}x`],
    ['turn', 'Turn left / right', 30, 200, 5, value => `${value}°/s`],
    ['climb', 'Turn up / down', 30, 200, 5, value => `${value}°/s`],
    ['roll', 'Roll (Q / E)', 30, 250, 5, value => `${value}°/s`],
    ['accelerate', 'Stop to full speed', 0, 15, 0.5, value => (value ? `${value} s` : 'instant')],
    ['brake', 'Braking: time to halve speed', 0, 4, 0.1, value => (value ? `${value} s` : 'instant')],
    ['ease', 'Steering eases in over', 0, 0.8, 0.05, value => (value ? `${value} s` : 'instant')],
    ['lean', 'Ship leans into turns (looks only)', 0, 60, 5, value => `${value}°`],
    ['bank', 'Ship really rolls as it turns', 0, 1, 0.1, value => `${Math.round(value * 100)}%`],
    ['viewRolls', 'View rolls with the ship', 0, 1, 1, value => (value ? 'yes' : 'no')],
    ['enemySkill', 'Enemy turning, against yours', 0.2, 1.2, 0.05, value => `${Math.round(value * 100)}%`],
];
// the game's own handling, and the original's (ARCADE stays for the tests)
const BUTTONS = [['DEFAULT', 'DEFAULT'], ['ORIGINAL', 'ORIGINAL']];

// puts numbers into use, ignoring anything that isn't one of the settings
export function applyHandling(values) {
    SLIDERS.forEach(([key, , low, high]) => {
        const value = values && values[key];
        if (typeof value === 'number' && Number.isFinite(value)) handling[key] = Math.min(high, Math.max(low, value));
    });
}

let panel = null;

// on: the numbers last set on the sliders; off: the game's own
export function useTuning(on) {
    Object.assign(handling, PRESETS.DEFAULT);
    if (on) {
        try {
            applyHandling(JSON.parse(window.localStorage.getItem(STORE)));
        } catch (err) {
            console.warn('Flight tuning not restored', err);
        }
    } else if (panel) {
        panel.style.display = 'none';
    }
    if (panel) panel.refresh();
}

export default function initFlightTuner() {
    useTuning(SettingsStore.getSettings().flightTuning);

    panel = document.createElement('div');
    panel.id = 'flight-tuner';
    panel.style.cssText = 'display:none; position:fixed; top:80px; right:16px; width:300px; z-index:2400; padding:14px;'
        + 'background:rgba(2,10,3,0.9); border:1px solid #1a5c20; color:#00cc44; font:12px "Share Tech Mono", monospace;';
    panel.innerHTML = '<div style="letter-spacing:2px; margin-bottom:10px;">FLIGHT TUNING (F8)</div>'
        + `<div style="display:flex; gap:6px; margin-bottom:10px;">${BUTTONS.map(([key, label]) =>
            `<button data-preset="${key}">${label}</button>`).join('')}</div>`
        + SLIDERS.map(([key, label, low, high, step]) =>
            `<label style="display:block; margin-bottom:6px;">${label} <span data-value="${key}" style="float:right;"></span>`
            + `<input type="range" data-key="${key}" min="${low}" max="${high}" step="${step}" style="width:100%;"></label>`).join('')
        + '<button data-copy>COPY NUMBERS</button>';
    panel.querySelectorAll('button').forEach(button => {
        button.style.cssText = 'flex:1; padding:6px; background:#040e05; border:1px solid #1a5c20; color:#00cc44; font:inherit; cursor:pointer;';
    });
    document.body.appendChild(panel);

    const inputs = [...panel.querySelectorAll('input')];
    function show() {
        inputs.forEach(input => { input.value = handling[input.dataset.key]; });
        SLIDERS.forEach(([key, , , , , format]) => {
            panel.querySelector(`[data-value="${key}"]`).textContent = format(handling[key]);
        });
    }
    function changed() {
        window.localStorage.setItem(STORE, JSON.stringify(handling));
        show();
    }

    inputs.forEach(input => {
        input.addEventListener('input', () => {
            handling[input.dataset.key] = Number(input.value);
            changed();
        });
        input.addEventListener('change', () => input.blur());   // the keys go back to flying
    });
    panel.querySelectorAll('[data-preset]').forEach(button => button.addEventListener('click', () => {
        Object.assign(handling, PRESETS[button.dataset.preset]);
        changed();
        button.blur();
    }));
    const copy = panel.querySelector('[data-copy]');
    copy.addEventListener('click', () => {
        navigator.clipboard.writeText(JSON.stringify(handling)).then(
            () => { copy.textContent = 'COPIED'; },
            () => { copy.textContent = 'COULD NOT COPY'; },
        );
        setTimeout(() => { copy.textContent = 'COPY NUMBERS'; }, 1500);
        copy.blur();
    });
    // the ship steers by where the mouse is: fly straight while it is in here
    panel.addEventListener('mouseenter', () => {
        const canvas = document.getElementById('canvas');
        const { left, top, width, height } = canvas.getBoundingClientRect();
        canvas.dispatchEvent(new MouseEvent('mousemove', { clientX: left + width / 2, clientY: top + height / 2 }));
    });
    window.addEventListener('keydown', event => {
        if (event.key !== 'F8' || !SettingsStore.getSettings().flightTuning) return;
        event.preventDefault();
        panel.style.display = panel.style.display === 'none' ? 'block' : 'none';
    });
    panel.refresh = show;
    show();
}
