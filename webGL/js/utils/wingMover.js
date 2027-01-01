import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';

// Moves a craft's wings by its model's clip: the first half opens them (an
// X-wing's S-foils, a shuttle's wings coming down), the second closes them.
// Where they stop is told by the clip's own time, which runs on the game's
// clock: a timer on the page's would stop them part way when the game is slow
// or paused, or too late when it is fast.
export default (mixer, clip) => {
    const action = mixer.clipAction(clip);
    const half = clip.duration / 2;
    let stopAt = null;
    let isOpen = false;     // open, or on the way there

    function move(from, to) {
        action.stop();
        action.reset();
        action.timeScale = 1;
        action.loop = THREE.LoopOnce;
        action.clampWhenFinished = true;
        action.time = from;
        stopAt = to;
        action.play();
    }

    return {
        // (told to turn back part way, they go back from where they are: the
        // clip's second half is its first run backwards)
        open() {
            if (!isOpen) move(stopAt === null ? 0 : clip.duration - action.time, half);
            isOpen = true;
        },
        close() {
            if (isOpen) move(stopAt === null ? half : clip.duration - action.time, clip.duration);
            isOpen = false;
        },
        // closed, and done moving
        closed: () => !isOpen && stopAt === null,
        // open at once, with no movement
        setOpen() {
            move(half, half);
            isOpen = true;
            this.update(0);
        },
        update(seconds) {
            mixer.update(seconds);
            if (stopAt === null || action.time < stopAt - 1e-6) return;
            action.time = stopAt;   // (a long step may have gone past it)
            action.paused = true;
            stopAt = null;
            mixer.update(0);
        },
    };
};
