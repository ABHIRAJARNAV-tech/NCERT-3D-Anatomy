// NCERT Class 11 Overlay — Color-Coded Skull toggle, Skull Explode slider,
// Interactive Bone Legend, Quick NCERT Bone jumps, and Light/Dark studio toggle.
import { SKULL_COLOR_GROUPS, NCERT_QUICK_LIST } from '../data/ncert.js';
import { setSkullColorMode, isSkullColorMode, setSkullExplode, focusSkull } from '../viewer/skullColors.js';
import { setSceneBackground } from '../viewer/createScene.js';
import { selectPartById } from '../viewer/selection.js';
import { focusOnMesh } from '../viewer/camera.js';
import { getMeshRegistry, loadModel } from '../viewer/loadModel.js';
import { showSystem } from '../viewer/visibility.js';
import { state } from '../state/store.js';

let isLightStudio = true;
let drawerOpen = false;

export function initNcertOverlay(viewer) {
  const headerRight = document.querySelector('.header-right');
  const viewerContainer = document.getElementById('viewerContainer');
  if (!headerRight || !viewerContainer) return;

  // Apply crisp light medical-poster theme by default
  document.documentElement.dataset.ncertTheme = 'light';
  setSceneBackground(viewer.scene, 0xf7f5f0);

  // Header buttons: Color Skull | NCERT 11 | Studio Theme
  const colorBtn = document.createElement('button');
  colorBtn.id = 'ncertColorSkullBtn';
  colorBtn.type = 'button';
  colorBtn.className = 'ncert-header-btn';
  colorBtn.title = 'Color-code every real skull bone (Frontal, Parietal, Temporal, Occipital, Sphenoid, etc.)';
  colorBtn.innerHTML = `<span class="ncert-wheel"></span><span class="ncert-btn-label">Color Skull</span>`;

  const drawerBtn = document.createElement('button');
  drawerBtn.id = 'ncertDrawerBtn';
  drawerBtn.type = 'button';
  drawerBtn.className = 'ncert-header-btn';
  drawerBtn.title = 'NCERT Class 11 Bone Guide & Skull Legend';
  drawerBtn.innerHTML = `<span class="ncert-btn-label">NCERT 11</span>`;

  const themeBtn = document.createElement('button');
  themeBtn.id = 'ncertThemeBtn';
  themeBtn.type = 'button';
  themeBtn.className = 'btn-icon';
  themeBtn.title = 'Toggle Light / Dark studio background';
  themeBtn.textContent = '🌙';

  headerRight.prepend(themeBtn);
  headerRight.prepend(drawerBtn);
  headerRight.prepend(colorBtn);

  // Floating NCERT & Color-Coded Skull Drawer
  const drawer = document.createElement('aside');
  drawer.id = 'ncertDrawer';
  drawer.className = 'ncert-drawer hidden';
  drawer.innerHTML = `
    <div class="ncert-drawer-head">
      <div>
        <h3>NCERT Class 11 Atlas</h3>
        <div class="ncert-sub">Axial (80) + Appendicular (126) = 206 Bones</div>
      </div>
      <button type="button" class="ncert-close" id="ncertDrawerClose" aria-label="Close">×</button>
    </div>

    <div class="ncert-drawer-body">
      <div class="ncert-controls-box">
        <div class="ncert-toggle-row">
          <button type="button" class="ncert-pill" id="ncertSkullModeToggle">Color-Code Skull</button>
          <button type="button" class="ncert-pill" id="ncertSkullFocusBtn">Focus Head</button>
        </div>
        <label class="ncert-slider-label">
          <span>Separate Skull Bones <strong id="ncertExplodeVal">0%</strong></span>
          <input type="range" id="ncertExplodeRange" min="0" max="100" value="0" />
        </label>
      </div>

      <div class="ncert-section-title">Color-Coded Skull Bones (29)</div>
      <div class="ncert-chip-grid" id="ncertSkullGrid">
        ${SKULL_COLOR_GROUPS.map(g => `
          <button type="button" class="ncert-bone-chip" data-skull-part="${g.primaryId}" title="${g.division}">
            <span class="ncert-swatch" style="background:${g.color}"></span>
            <span>${g.label}</span>
          </button>
        `).join('')}
      </div>

      <div class="ncert-section-title">High-Yield NCERT Class 11 Bones</div>
      <div class="ncert-quick-list" id="ncertQuickList">
        ${NCERT_QUICK_LIST.map(item => `
          <button type="button" class="ncert-quick-btn" data-ncert-part="${item.id}" data-ncert-action="${item.action || ''}">
            ${item.label}
          </button>
        `).join('')}
      </div>
    </div>
  `;
  viewerContainer.appendChild(drawer);

  function syncUI() {
    const on = isSkullColorMode();
    colorBtn.classList.toggle('is-active', on);
    const pill = drawer.querySelector('#ncertSkullModeToggle');
    if (pill) {
      pill.classList.toggle('is-active', on);
      pill.textContent = on ? 'Actual Bone Color' : 'Color-Code Skull';
    }
  }

  async function ensureSkeletalLoaded() {
    if (!state.loadedSystems.includes('skeletal')) {
      await loadModel('skeletal', viewer);
    }
    showSystem('skeletal');
  }

  async function toggleSkullColor(forceOn = null, focus = true) {
    await ensureSkeletalLoaded();
    const next = forceOn === null ? !isSkullColorMode() : !!forceOn;
    setSkullColorMode(next, viewer, next && focus);
    if (next) {
      drawerOpen = true;
      drawer.classList.remove('hidden');
    } else {
      const range = drawer.querySelector('#ncertExplodeRange');
      const val = drawer.querySelector('#ncertExplodeVal');
      if (range) range.value = '0';
      if (val) val.textContent = '0%';
    }
    syncUI();
  }

  colorBtn.addEventListener('click', () => toggleSkullColor(null, true));
  drawer.querySelector('#ncertSkullModeToggle').addEventListener('click', () => toggleSkullColor(null, true));
  drawer.querySelector('#ncertSkullFocusBtn').addEventListener('click', async () => {
    await ensureSkeletalLoaded();
    focusSkull(viewer);
  });

  drawerBtn.addEventListener('click', () => {
    drawerOpen = !drawerOpen;
    drawer.classList.toggle('hidden', !drawerOpen);
  });
  drawer.querySelector('#ncertDrawerClose').addEventListener('click', () => {
    drawerOpen = false;
    drawer.classList.add('hidden');
  });

  drawer.querySelector('#ncertExplodeRange').addEventListener('input', async (e) => {
    await ensureSkeletalLoaded();
    const pct = Number(e.target.value);
    drawer.querySelector('#ncertExplodeVal').textContent = `${pct}%`;
    if (pct > 0 && !isSkullColorMode()) {
      setSkullColorMode(true, viewer, false);
      syncUI();
    }
    setSkullExplode(pct / 100, viewer);
  });

  // Clicking a skull chip focuses & selects that REAL bone mesh!
  drawer.querySelectorAll('[data-skull-part]').forEach(btn => {
    btn.addEventListener('click', async () => {
      await ensureSkeletalLoaded();
      const id = btn.dataset.skullPart;
      if (!isSkullColorMode()) {
        setSkullColorMode(true, viewer, false);
        syncUI();
      }
      selectPartById(id, viewer);
      const mesh = getMeshRegistry().get(id);
      if (mesh) focusOnMesh(mesh, viewer, true, 3.0);
    });
  });

  drawer.querySelectorAll('[data-ncert-part]').forEach(btn => {
    btn.addEventListener('click', async () => {
      await ensureSkeletalLoaded();
      const id = btn.dataset.ncertPart;
      if (btn.dataset.ncertAction === 'skull') {
        await toggleSkullColor(true, true);
        return;
      }
      selectPartById(id, viewer);
      const mesh = getMeshRegistry().get(id);
      if (mesh) focusOnMesh(mesh, viewer, true, 2.8);
    });
  });

  // Light medical-poster / Dark studio toggle
  themeBtn.addEventListener('click', () => {
    isLightStudio = !isLightStudio;
    document.documentElement.dataset.ncertTheme = isLightStudio ? 'light' : 'dark';
    setSceneBackground(viewer.scene, isLightStudio ? 0xf7f5f0 : 0x0d1117);
    themeBtn.textContent = isLightStudio ? '🌙' : '☀️';
    viewer.render();
  });

  // Event hook from Info Panel button ("Color-Code All Skull Bones")
  window.addEventListener('ncert:toggle-skull-color', e => {
    const { forceOn, focus } = e.detail || {};
    toggleSkullColor(forceOn ?? null, focus ?? true);
  });

  syncUI();
}
