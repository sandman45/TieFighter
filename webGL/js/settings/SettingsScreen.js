import SettingsStore from "./SettingsStore.js";
import { updateVolumes, playSound } from "../utils/Audio.js";
import { useTuning } from "../HUD/flightTuner.js";
import { setAllMissionsOpen } from "../campaignMenu/campaignProgress.js";
import MissionBuilderScreen from "../missionBuilder/MissionBuilderScreen.js";
import { cutsceneList, cutsceneHere } from "../cutscene/cutscenes.js";
import { playCutscene } from "../cutscene/CutscenePlayer.js";

// the DEVELOPER panel is hidden until the SETTINGS title is clicked this many
// times, each within REVEAL_GAP of the last (and hidden again the same way)
const REVEAL_CLICKS = 5;
const REVEAL_GAP = 600;

// short, punchy SFX sample used to preview the current sound-effects volume —
// music doesn't need this since the already-playing track is its own live
// feedback as the slider moves, but SFX has nothing playing to reveal the
// level unless we trigger something
const SFX_PREVIEW_SOUND = "BLAST";

let built = false;

export function buildScreen() {
    if (built) return;
    built = true;

    const container = document.getElementById('settings-screen');
    container.innerHTML = `
        <div class="menu">
            <div class="menu-title" id="settingsTitle">SETTINGS</div>

            <div class="settings-panels">
                <div class="panel settings-panel" id="musicSettingsPanel">
                    <div class="panel-title">MUSIC</div>
                    <div class="settings-row">
                        <span class="settings-row-label">MUSIC</span>
                        <button id="musicToggleBtn" class="settings-toggle-btn"></button>
                    </div>
                    <div class="settings-row settings-row-slider">
                        <input type="range" id="musicVolumeSlider" class="settings-slider" min="0" max="100" step="1" />
                        <span class="settings-volume-readout" id="musicVolumeReadout"></span>
                    </div>
                </div>

                <div class="panel settings-panel" id="sfxSettingsPanel">
                    <div class="panel-title">SOUND EFFECTS</div>
                    <div class="settings-row">
                        <span class="settings-row-label">SOUND FX</span>
                        <button id="sfxToggleBtn" class="settings-toggle-btn"></button>
                    </div>
                    <div class="settings-row settings-row-slider">
                        <input type="range" id="sfxVolumeSlider" class="settings-slider" min="0" max="100" step="1" />
                        <span class="settings-volume-readout" id="sfxVolumeReadout"></span>
                    </div>
                </div>

                <div class="panel settings-panel settings-developer" id="developerSettingsPanel" data-enabled="true" hidden>
                    <div class="panel-title">DEVELOPER</div>
                    <div class="settings-row">
                        <span class="settings-row-label">ALL MISSIONS OPEN</span>
                        <button id="allMissionsOpenToggleBtn" class="settings-toggle-btn"></button>
                    </div>
                    <div class="settings-row settings-hint">EVERY BATTLE AND BUILT MISSION, IN ANY ORDER</div>
                    <div class="settings-row">
                        <span class="settings-row-label">FLIGHT TUNING</span>
                        <button id="flightTuningToggleBtn" class="settings-toggle-btn"></button>
                    </div>
                    <div class="settings-row settings-hint">F8 IN FLIGHT OPENS THE SLIDERS. OFF: STANDARD HANDLING</div>
                    <div class="settings-row">
                        <span class="settings-row-label">BRIEFING LAYOUT</span>
                        <button id="briefingLayoutBtn" class="settings-toggle-btn"></button>
                    </div>
                    <div class="settings-row settings-hint">WIDE: ALL THE TEXT AT ONCE. CLASSIC: A BIGGER MAP</div>
                    <div class="settings-row">
                        <span class="settings-row-label">MISSION BUILDER</span>
                        <button id="missionBuilderBtn" class="settings-toggle-btn">OPEN</button>
                    </div>
                    <div class="settings-row settings-hint">LAY OUT A MISSION AND SAVE IT AS A NEW ONE</div>
                    <div class="settings-row">
                        <span class="settings-row-label">CUTSCENE</span>
                        <select id="cutsceneSelect" class="settings-select">${cutsceneList().map(({ key, label }) => `<option value="${key}">${label}</option>`).join('')}</select>
                        <button id="cutscenePlayBtn" class="settings-toggle-btn">PLAY</button>
                    </div>
                    <div class="settings-row settings-hint" id="cutsceneHint"></div>
                </div>
            </div>

            <div class="settings-actions">
                <button id="settingsBackBtn" class="nav-btn launch sub-menu-item" name="back">BACK ►</button>
            </div>
        </div>
    `;

    document.getElementById('musicToggleBtn').addEventListener('click', () => {
        SettingsStore.setMusicEnabled(!SettingsStore.getSettings().musicEnabled);
        applySettings();
    });
    document.getElementById('sfxToggleBtn').addEventListener('click', () => {
        const nowEnabled = !SettingsStore.getSettings().sfxEnabled;
        SettingsStore.setSfxEnabled(nowEnabled);
        applySettings();
        if (nowEnabled) playSound(SFX_PREVIEW_SOUND, null);
    });
    document.getElementById('flightTuningToggleBtn').addEventListener('click', () => {
        const nowEnabled = !SettingsStore.getSettings().flightTuning;
        SettingsStore.setFlightTuning(nowEnabled);
        useTuning(nowEnabled);
        renderSettings();
    });
    document.getElementById('allMissionsOpenToggleBtn').addEventListener('click', () => {
        const nowOpen = !SettingsStore.getSettings().allMissionsOpen;
        SettingsStore.setAllMissionsOpen(nowOpen);
        setAllMissionsOpen(nowOpen);
        renderSettings();
    });
    let clicks = 0, lastClick = 0;
    document.getElementById('settingsTitle').addEventListener('click', () => {
        const now = Date.now();
        clicks = now - lastClick < REVEAL_GAP ? clicks + 1 : 1;
        lastClick = now;
        if (clicks < REVEAL_CLICKS) return;
        clicks = 0;
        SettingsStore.setDeveloper(!SettingsStore.getSettings().developer);
        renderSettings();
    });
    // the mission builder covers the settings; its BACK brings them back
    document.getElementById('missionBuilderBtn').addEventListener('click', () => {
        if (!MissionBuilderScreen.canOpen()) return;
        document.getElementById('settings-screen').style.visibility = 'hidden';
        MissionBuilderScreen.setHandlers({ back: () => { document.getElementById('settings-screen').style.visibility = 'visible'; } });
        MissionBuilderScreen.open();
    });
    document.getElementById('cutsceneSelect').addEventListener('change', showCutscene);
    document.getElementById('cutscenePlayBtn').addEventListener('click', async event => {
        if (!MissionBuilderScreen.canOpen()) return;     // not from a paused mission
        event.currentTarget.blur();
        await playCutscene(document.getElementById('cutsceneSelect').value);
    });
    document.getElementById('briefingLayoutBtn').addEventListener('click', () => {
        SettingsStore.setBriefingLayout(SettingsStore.getSettings().briefingLayout === 'wide' ? 'classic' : 'wide');
        renderSettings();
    });
    document.getElementById('musicVolumeSlider').addEventListener('input', (e) => {
        SettingsStore.setMusicVolumePct(Number(e.target.value));
        applySettings();
    });
    document.getElementById('sfxVolumeSlider').addEventListener('input', (e) => {
        SettingsStore.setSfxVolumePct(Number(e.target.value));
        applySettings();
    });
    // preview once per commit (mouse release / arrow-key press) rather than on
    // every 'input' tick, so dragging doesn't machine-gun the sample
    document.getElementById('sfxVolumeSlider').addEventListener('change', () => {
        if (SettingsStore.getSettings().sfxEnabled) playSound(SFX_PREVIEW_SOUND, null);
    });
}

function applySettings() {
    updateVolumes(SettingsStore.getAudioConfig());
    renderSettings();
}

// the picked cutscene: when the game shows it, and whether it can be played here
async function showCutscene() {
    const select = document.getElementById('cutsceneSelect'), key = select.value;
    const here = await cutsceneHere(key);
    if (select.value !== key) return;      // another picked meanwhile
    document.getElementById('cutscenePlayBtn').disabled = !here;
    document.getElementById('cutsceneHint').textContent = here ? cutsceneList().find(each => each.key === key).when
        : `NOT ON THIS COMPUTER: RUN TOOLS/CUTSCENE-FROM-ORIGINAL.PY ${key.toUpperCase()}`;
}

export function renderSettings() {
    const settings = SettingsStore.getSettings();

    setToggle('musicToggleBtn', settings.musicEnabled);
    setToggle('sfxToggleBtn', settings.sfxEnabled);
    setToggle('flightTuningToggleBtn', settings.flightTuning);
    setToggle('allMissionsOpenToggleBtn', settings.allMissionsOpen);
    document.getElementById('developerSettingsPanel').hidden = !settings.developer;
    if (settings.developer) showCutscene();

    document.getElementById('briefingLayoutBtn').textContent = settings.briefingLayout === 'classic' ? 'CLASSIC' : 'WIDE';

    document.getElementById('musicVolumeSlider').value = settings.musicVolumePct;
    document.getElementById('musicVolumeReadout').textContent = `${settings.musicVolumePct}%`;
    document.getElementById('sfxVolumeSlider').value = settings.sfxVolumePct;
    document.getElementById('sfxVolumeReadout').textContent = `${settings.sfxVolumePct}%`;

    document.getElementById('musicSettingsPanel').setAttribute('data-enabled', settings.musicEnabled);
    document.getElementById('sfxSettingsPanel').setAttribute('data-enabled', settings.sfxEnabled);
}

function setToggle(id, enabled) {
    const btn = document.getElementById(id);
    btn.textContent = enabled ? 'ON' : 'OFF';
    btn.classList.toggle('is-off', !enabled);
}

export default { buildScreen, renderSettings };
