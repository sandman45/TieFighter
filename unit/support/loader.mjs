// The game imports three.js by web address: give it the same version from npm.
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const WEB = /^https:\/\/threejsfundamentals\.org\/threejs\/resources\/threejs\/r119\//;
const THREE = new URL('../../node_modules/three/', import.meta.url).href;
const GAME = new URL('../../webGL/', import.meta.url).href;

export function resolve(specifier, context, next) {
    if (WEB.test(specifier)) return { url: specifier.replace(WEB, THREE), format: 'module', shortCircuit: true };
    return next(specifier, context);
}

// both are ES modules in .js files, which Node would otherwise have to guess
export async function load(url, context, next) {
    if (url.endsWith('.js') && (url.startsWith(THREE) || url.startsWith(GAME))) {
        return { format: 'module', source: await readFile(fileURLToPath(url), 'utf8'), shortCircuit: true };
    }
    return next(url, context);
}
