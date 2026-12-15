// For page.addInitScript. Software rendering manages only a few frames per
// second, and game time advances at most 0.1 s per frame, so a test that plays
// a mission skips draw calls, except while it sets window.__draw (screenshots).
module.exports = function skipDrawing() {
    [window.WebGLRenderingContext, window.WebGL2RenderingContext].forEach(context => {
        ['drawElements', 'drawArrays'].forEach(name => {
            const draw = context.prototype[name];
            context.prototype[name] = function (...args) { if (window.__draw) draw.apply(this, args); };
        });
    });
};
