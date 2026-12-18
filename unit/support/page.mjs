// Just enough of a web page for the game's modules to run: elements that
// remember what was put in them. Nothing is laid out or drawn.

class Element {
    constructor(id = '') {
        this.id = id;
        this.textContent = '';
        this.style = {};
        this.dataset = {};
        this.children = [];
        this.listeners = {};
        const names = new Set();
        this.classList = {
            add: (...all) => all.forEach(name => names.add(name)),
            remove: (...all) => all.forEach(name => names.delete(name)),
            contains: name => names.has(name),
            toggle: (name, on = !names.has(name)) => { if (on) names.add(name); else names.delete(name); return on; },
        };
    }
    get firstChild() { return this.children[0]; }
    get innerHTML() { return this.html || ''; }
    set innerHTML(html) { this.html = html; if (html === '') this.children = []; }
    appendChild(child) { this.children.push(child); return child; }
    removeChild(child) { this.children.splice(this.children.indexOf(child), 1); }
    querySelectorAll() { return this.children; }
    setAttribute() {}
    focus() {}
    addEventListener(type, listener) { (this.listeners[type] = this.listeners[type] || []).push(listener); }
    removeEventListener(type, listener) { this.listeners[type] = (this.listeners[type] || []).filter(other => other !== listener); }
    getContext() { return new Proxy({}, { get: () => () => {} }); }
}

const elements = new Map();
const stored = new Map();

export function installPage() {
    // a message's timer should not keep a finished test file waiting
    const { setTimeout } = globalThis;
    globalThis.setTimeout = (...args) => setTimeout(...args).unref();
    globalThis.window = globalThis;
    globalThis.addEventListener = () => {};
    globalThis.removeEventListener = () => {};
    globalThis.document = {
        createElement: () => new Element(),
        // every id exists, so tests can read what the game wrote there
        getElementById: id => {
            if (!elements.has(id)) elements.set(id, new Element(id));
            return elements.get(id);
        },
    };
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
        getItem: key => (stored.has(key) ? stored.get(key) : null),
        setItem: (key, value) => stored.set(key, String(value)),
        removeItem: key => stored.delete(key),
        clear: () => stored.clear(),
    } });
}

export const element = id => document.getElementById(id);
export const newElement = () => new Element();
// a HUD bar with its ten segments; litSegments() counts the ones switched on
export function bar(id) {
    const found = element(id);
    found.children = Array.from({ length: 10 }, () => new Element());
    return found;
}
export const litSegments = id => element(id).children.filter(segment => segment.classList.contains('active')).length;
export const logLines = () => element('message-log-entries').children.map(entry => entry.innerHTML.replace(/^<span.*<\/span>/, ''));
