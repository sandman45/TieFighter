// The mission builder's form pieces: small HTML fields bound to a path in an
// object (data-path, data-type), and the trigger editor. bind(container,
// root, changed) makes every field in the container write its value into
// root at its path when edited, and call changed(rerender).
//
// Types: text, number, bool (a checkbox: false leaves the key out), select,
// multi (a multiple select: a list of designations), list (comma separated),
// color (a colour picker kept as a number, as the configs have them), json
// (a textarea, written only when it parses) and degrees (a heading kept in
// radians). Empty values take the key out, so a config keeps only what is set.

import { TRIGGER_KINDS } from './missionDraft.js';

export const esc = text => String(text === undefined || text === null ? '' : text)
    .replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export function get(root, path) {
    return path.split('.').reduce((value, key) => (value === undefined || value === null ? undefined : value[key]), root);
}
export function set(root, path, value) {
    const keys = path.split('.');
    let node = root;
    keys.slice(0, -1).forEach((key, i) => {
        if (node[key] === undefined || node[key] === null || typeof node[key] !== 'object') node[key] = /^\d+$/.test(keys[i + 1]) ? [] : {};
        node = node[key];
    });
    const last = keys[keys.length - 1];
    if (value === undefined) delete node[last];
    else node[last] = value;
}

const hex = number => `#${(Number(number) || 0).toString(16).padStart(6, '0')}`;

// ── fields ───────────────────────────────────────────────────────────────
const row = (label, control, hint = '') => `<label class="mb-row"><span class="mb-label">${label}</span>${control}${hint ? `<span class="mb-hint">${hint}</span>` : ''}</label>`;

export const text = (label, path, root, hint) => row(label, `<input type="text" data-path="${path}" data-type="text" value="${esc(get(root, path))}">`, hint);
export const area = (label, path, root, rows = 3) => `<div class="mb-row mb-col"><span class="mb-label">${label}</span><textarea rows="${rows}" data-path="${path}" data-type="text">${esc(get(root, path))}</textarea></div>`;
// a number field with the game's own ▲ ▼ in place of the browser's (bind steps them)
export const spin = input => `<span class="mb-num">${input}<span class="mb-spin"><button type="button" data-step="1" tabindex="-1" aria-label="up">▲</button><button type="button" data-step="-1" tabindex="-1" aria-label="down">▼</button></span></span>`;
export const number = (label, path, root, { step = 1, min, max, hint } = {}) => row(label,
    spin(`<input type="number" step="${step}"${min !== undefined ? ` min="${min}"` : ''}${max !== undefined ? ` max="${max}"` : ''} data-path="${path}" data-type="number" value="${esc(get(root, path))}">`), hint);
export const degrees = (label, path, root) => row(label,
    spin(`<input type="number" step="5" data-path="${path}" data-type="degrees" value="${get(root, path) === undefined ? '' : Math.round(get(root, path) * 180 / Math.PI)}">`), '°');
export const bool = (label, path, root, hint) => row(label, `<input type="checkbox" data-path="${path}" data-type="bool"${get(root, path) ? ' checked' : ''}>`, hint);
export const color = (label, path, root) => row(label, `<input type="color" data-path="${path}" data-type="color" value="${hex(get(root, path))}">`);
export function select(label, path, root, options, { blank = '', type = 'select' } = {}) {
    const value = get(root, path);
    const opts = options.map(option => (typeof option === 'string' ? { value: option, label: option.replace(/_/g, ' ') } : option));
    return row(label, `<select data-path="${path}" data-type="${type}">${blank !== null ? `<option value="">${esc(blank)}</option>` : ''}${opts.map(o =>
        `<option value="${esc(o.value)}"${String(value) === String(o.value) ? ' selected' : ''}>${esc(o.label)}</option>`).join('')}</select>`);
}
export function multi(label, path, root, designations, size = 5) {
    const value = new Set([].concat(get(root, path) || []));
    return `<div class="mb-row mb-col"><span class="mb-label">${label}</span><select multiple size="${Math.min(size, Math.max(2, designations.length))}" data-path="${path}" data-type="multi">${designations.map(name =>
        `<option value="${esc(name)}"${value.has(name) ? ' selected' : ''}>${esc(name.replace(/_/g, ' '))}</option>`).join('')}</select></div>`;
}
export const json = (label, path, root, rows = 6) => `<div class="mb-row mb-col"><span class="mb-label">${label}</span><textarea rows="${rows}" class="mb-json" data-path="${path}" data-type="json">${esc(JSON.stringify(path ? get(root, path) : root, null, 1) || '')}</textarea></div>`;
export const button = (labelText, action, extra = '') => `<button type="button" class="mb-btn" data-action="${action}"${extra}>${labelText}</button>`;
export const section = (title, body, open = true) => `<details class="mb-section"${open ? ' open' : ''}><summary>${title}</summary>${body}</details>`;

// ── the trigger editor ───────────────────────────────────────────────────
// a trigger (missionTriggers.js) as one kind of event, the craft it names,
// how many of them, and a delay; anything more (any/all/not) as JSON
export function triggerKind(trigger) {
    if (!trigger) return '';
    // (a reached trigger's nav point and range belong to it)
    const own = trigger.reached ? ['delay', 'count', 'nav', 'range'] : ['delay', 'count'];
    const keys = Object.keys(trigger).filter(key => !own.includes(key));
    if (keys.length === 1 && keys[0] === 'at') return 'at';
    if (keys.length === 1 && keys[0] === 'objectivesMet') return 'objectivesMet';
    if (keys.length === 1 && TRIGGER_KINDS.includes(keys[0])) return keys[0];
    return 'advanced';
}
const KIND_LABELS = {
    at: 'AT A TIME', arrived: 'ARRIVED', destroyed: 'DESTROYED (OR FLED)', attacked: 'ATTACKED', inspected: 'INSPECTED',
    disabled: 'DISABLED', captured: 'CAPTURED', outOfWarheads: 'OUT OF WARHEADS', boarding: 'BOARDING', boarded: 'BOARDED',
    droppedOff: 'DROPPED OFF', badlyDamaged: 'HALF HULL GONE', shieldsDown: 'SHIELDS SHOT AWAY', reached: 'REACHED A NAV POINT', objectivesMet: 'PRIMARY GOALS MET', advanced: 'ADVANCED (JSON)',
};
export function trigger(label, path, root, designations, { none = 'NONE' } = {}) {
    const value = get(root, path);
    const kind = triggerKind(value);
    const options = ['at', ...TRIGGER_KINDS, 'objectivesMet', 'advanced'];
    let body = '';
    if (kind === 'at') body = number('SECONDS', `${path}.at`, root, { min: 0 });
    else if (TRIGGER_KINDS.includes(kind)) {
        body = multi('CRAFT', `${path}.${kind}`, root, designations)
            + number('AT LEAST', `${path}.count`, root, { min: 1, hint: 'of them (blank: all)' });
        // where they must get to: a nav buoy (or any craft), within a range; none: their route's end
        if (kind === 'reached') {
            const navs = designations.filter(name => /^NAV_/.test(name));
            body += select('NAV POINT', `${path}.nav`, root, [...navs, ...designations.filter(name => !navs.includes(name))], { blank: 'END OF ITS ROUTE' })
                + (get(root, `${path}.nav`) ? number('WITHIN', `${path}.range`, root, { min: 0, step: 25, hint: 'of its hull (blank: 250)' }) : '');
        }
    } else if (kind === 'advanced') body = json('TRIGGER', path, root, 4);
    if (kind) body += number('DELAY', `${path}.delay`, root, { min: 0, hint: 's after' });
    return `<div class="mb-trigger"><label class="mb-row"><span class="mb-label">${label}</span><select data-trigger="${path}">
        <option value="">${none}</option>${options.map(option => `<option value="${option}"${option === kind ? ' selected' : ''}>${KIND_LABELS[option] || option}</option>`).join('')}
        </select></label>${body}</div>`;
}
const freshTrigger = kind => {
    if (!kind) return undefined;
    if (kind === 'at') return { at: 0 };
    if (kind === 'objectivesMet') return { objectivesMet: true };
    if (kind === 'advanced') return { any: [{ at: 60 }, { destroyed: [] }] };
    return { [kind]: [] };
};

// ── binding ──────────────────────────────────────────────────────────────
function read(input) {
    const type = input.dataset.type;
    if (type === 'bool') return input.checked ? true : undefined;
    if (type === 'number') return input.value === '' ? undefined : Number(input.value);
    if (type === 'degrees') return input.value === '' ? undefined : Math.round(Number(input.value) * Math.PI / 180 * 1000) / 1000;
    if (type === 'color') return parseInt(input.value.slice(1), 16);
    if (type === 'multi') { const list = [...input.selectedOptions].map(option => option.value); return list.length ? list : undefined; }
    if (type === 'list') { const list = input.value.split(',').map(each => each.trim().toUpperCase().replace(/\s+/g, '_')).filter(Boolean); return list.length ? list : undefined; }
    if (type === 'json') return JSON.parse(input.value);
    return input.value === '' ? undefined : input.value;
}

export function bind(container, rootOf, changed) {
    // ▲ ▼ beside a number field: a step, as the browser's own arrows do
    container.addEventListener('click', event => {
        const button = event.target.closest('[data-step]');
        const input = button && button.closest('.mb-num') && button.closest('.mb-num').querySelector('input');
        if (!input) return;
        event.preventDefault();
        if (input.value === '') input.value = input.min !== '' ? input.min : 0;
        else if (button.dataset.step === '1') input.stepUp(); else input.stepDown();
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    container.addEventListener('change', event => {
        const input = event.target;
        const root = rootOf(input);
        if (!root) return;
        if (input.dataset.trigger !== undefined) {
            set(root, input.dataset.trigger, freshTrigger(input.value));
            changed(true);
            return;
        }
        const path = input.dataset.path;
        if (path === undefined) return;
        try {
            const value = read(input);
            if (input.dataset.type === 'json' && !path) {
                Object.keys(root).forEach(key => delete root[key]);
                Object.assign(root, value);
            } else set(root, path, value);
            input.classList.remove('mb-invalid');
            // a new trigger kind, a json box or a list: the form around it may change
            changed(['json', 'select', 'bool'].includes(input.dataset.type) || input.dataset.rerender !== undefined);
        } catch (error) {
            input.classList.add('mb-invalid');
        }
    });
}
