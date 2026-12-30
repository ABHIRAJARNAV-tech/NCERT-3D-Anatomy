// NCERT Class 11 Overlay — Regional Color Coding (Skull, Ribs & Spine, Upper & Lower Limbs),
// Undo / Redo controls, Multi-Bone Grouping, Walk/Run/Motion Animations, Quick NCERT Jumps,
// and Light/Dark medical-poster studio theme.
import {
  SKULL_COLOR_GROUPS,
  THORAX_SPINE_COLOR_GROUPS,
  UPPER_LIMB_COLOR_GROUPS,
  LOWER_LIMB_COLOR_GROUPS,
  NCERT_QUICK_LIST
} from '../data/ncert.js';
import {
  setRegionColorMode,
  setRegionColorStates,
  setAllRegionColors,
  isRegionColorActive,
  areAllRegionsColored,
  getRegionColorStates,
  setSkullExplode,
  getSkullExplode,
  focusRegion
} from '../viewer/skullColors.js';
import {
  GROUP_COLORS,
  isMultiSelectMode,
  setMultiSelectMode,
  getMultiSelected,
  setMultiSelectedParts,
  clearMultiSelection,
  getBoneGroups,
  setBoneGroups,
  createBoneGroup,
  deleteBoneGroup,
  renameBoneGroup,
  toggleBoneGroupColor,
  setBoneGroupColor,
  toggleBoneGroupVisibility,
  selectBoneGroup,
  isolatePartsList,
  hidePartsList,
  subscribeBoneGroups,
  syncGroupColorsToViewer
} from '../viewer/boneGroups.js';
import {
  ANIMATION_LIST,
  startAnimation,
  toggleAnimationPlay,
  setAnimationSpeed,
  stopAndResetAnimation,
  getAnimationState,
  subscribeAnimation
} from '../viewer/animations.js';
import {
  registerHistoryAdapter,
  subscribeHistory,
  recordAction,
  undo,
  redo,
  initHistoryShortcuts
} from '../state/history.js';
import { setSceneBackground } from '../viewer/createScene.js';
import { selectPartById, deselectPart } from '../viewer/selection.js';
import { focusOnMesh } from '../viewer/camera.js';
import { getMeshRegistry, loadModel } from '../viewer/loadModel.js';
import { showSystem, setPartVisibility, setPartTransparency, clearGhost } from '../viewer/visibility.js';
import { state, batchPartStates, notify, getPartState, setPartState } from '../state/store.js';

let isLightStudio = true;
let drawerOpen = false;
let activeTab = 'colors';
let pendingGroupColor = GROUP_COLORS[0];
let explodeStartSnapshot = null;

function esc(str) {
  const div = document.createElement('div');
  div.textContent = String(str ?? '');
  return div.innerHTML;
}

function renderLegendChips(groups, region) {
  return groups.map(g => `
    <button type="button" class="ncert-bone-chip" data-region-chip="${region}" data-part-id="${esc(g.primaryId)}" title="${esc(g.division)} — ${esc(g.note || '')}">
      <span class="ncert-swatch" style="background:${g.color}"></span>
      <span>${esc(g.label)}</span>
    </button>
  `).join('');
}

export function initNcertOverlay(viewer) {
  const headerRight = document.querySelector('.header-right');
  const viewerContainer = document.getElementById('viewerContainer');
  if (!headerRight || !viewerContainer) return;

  // Apply crisp light medical-poster theme by default
  document.documentElement.dataset.ncertTheme = 'light';
  setSceneBackground(viewer.scene, 0xf7f5f0);

  // Register Undo/Redo adapter capturing full interactive scene state
  registerHistoryAdapter({
    capture() {
      const transparent = [];
      state.transparentParts.forEach(id => {
        transparent.push([id, getPartState(id)?.opacity ?? 1]);
      });
      return {
        hiddenParts: Array.from(state.hiddenParts),
        transparentParts: transparent,
        isolatedPart: state.isolatedPart,
        selectedPartId: state.selectedPart?.id || null,
        multiSelected: getMultiSelected(),
        colorRegions: getRegionColorStates(),
        skullExplode: getSkullExplode(),
        groups: getBoneGroups()
      };
    },
    apply(snap) {
      if (!snap) return;
      stopAndResetAnimation(viewer);
      clearGhost();

      // Restore visibility & transparency
      const hiddenSet = new Set(snap.hiddenParts || []);
      const transMap = new Map(snap.transparentParts || []);
      batchPartStates(() => {
        getMeshRegistry().forEach((_, id) => {
          const vis = !hiddenSet.has(id);
          setPartVisibility(id, vis);
          const targetOp = transMap.has(id) ? transMap.get(id) : 1;
          if ((getPartState(id)?.opacity ?? 1) !== targetOp) {
            setPartTransparency(id, targetOp);
          }
          setPartState(id, { selected: id === snap.selectedPartId });
        });
      });
      state.isolatedPart = snap.isolatedPart || null;
      notify('partStates', state.partStates);

      // Restore groups + colors + explode
      setBoneGroups(snap.groups || [], viewer);
      setRegionColorStates(snap.colorRegions, viewer);
      setSkullExplode(snap.skullExplode || 0, viewer);

      // Restore selection
      if (snap.multiSelected?.length) {
        setMultiSelectedParts(snap.multiSelected, viewer);
      } else {
        clearMultiSelection(viewer);
      }
      if (snap.selectedPartId) {
        selectPartById(snap.selectedPartId, viewer);
      } else {
        deselectPart();
      }
      syncUI();
      viewer.render();
    }
  });
  initHistoryShortcuts();

  // Header controls: Undo | Redo | Colors | Move | NCERT 11 | Theme
  const undoBtn = document.createElement('button');
  undoBtn.id = 'ncertUndoBtn';
  undoBtn.type = 'button';
  undoBtn.className = 'btn-icon ncert-undo-btn';
  undoBtn.title = 'Undo (Ctrl+Z)';
  undoBtn.setAttribute('aria-label', 'Undo');
  undoBtn.textContent = '↶';

  const redoBtn = document.createElement('button');
  redoBtn.id = 'ncertRedoBtn';
  redoBtn.type = 'button';
  redoBtn.className = 'btn-icon ncert-undo-btn';
  redoBtn.title = 'Redo (Ctrl+Y)';
  redoBtn.setAttribute('aria-label', 'Redo');
  redoBtn.textContent = '↷';

  const colorBtn = document.createElement('button');
  colorBtn.id = 'ncertColorSkullBtn';
  colorBtn.type = 'button';
  colorBtn.className = 'ncert-header-btn';
  colorBtn.title = 'Color-code Skull, Ribs & Spine, Upper Limb & Lower Limb';
  colorBtn.innerHTML = `<span class="ncert-wheel"></span><span class="ncert-btn-label">Color Atlas</span>`;

  const moveBtn = document.createElement('button');
  moveBtn.id = 'ncertMoveBtn';
  moveBtn.type = 'button';
  moveBtn.className = 'ncert-header-btn';
  moveBtn.title = 'Walk, Run & Joint Movement Animations';
  moveBtn.innerHTML = `<span class="ncert-btn-label">Move</span>`;

  const drawerBtn = document.createElement('button');
  drawerBtn.id = 'ncertDrawerBtn';
  drawerBtn.type = 'button';
  drawerBtn.className = 'ncert-header-btn';
  drawerBtn.title = 'NCERT Class 11 Atlas (Colors, Groups, Move, Bones)';
  drawerBtn.innerHTML = `<span class="ncert-btn-label">NCERT 11</span>`;

  const themeBtn = document.createElement('button');
  themeBtn.id = 'ncertThemeBtn';
  themeBtn.type = 'button';
  themeBtn.className = 'btn-icon';
  themeBtn.title = 'Toggle Light / Dark studio background';
  themeBtn.textContent = '🌙';

  headerRight.prepend(themeBtn);
  headerRight.prepend(drawerBtn);
  headerRight.prepend(moveBtn);
  headerRight.prepend(colorBtn);
  headerRight.prepend(redoBtn);
  headerRight.prepend(undoBtn);

  // Floating tabbed NCERT Class 11 Atlas Drawer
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

    <div class="ncert-tabs" role="tablist">
      <button type="button" class="ncert-tab is-active" data-ncert-tab="colors" role="tab">Colors</button>
      <button type="button" class="ncert-tab" data-ncert-tab="groups" role="tab">Groups</button>
      <button type="button" class="ncert-tab" data-ncert-tab="move" role="tab">Move</button>
      <button type="button" class="ncert-tab" data-ncert-tab="bones" role="tab">Bones</button>
    </div>

    <div class="ncert-drawer-body">
      <!-- TAB: COLORS -->
      <div class="ncert-tab-panel" data-ncert-panel="colors">
        <div class="ncert-controls-box">
          <div class="ncert-toggle-row">
            <button type="button" class="ncert-pill" id="ncertColorAllBtn">Color All Body</button>
            <button type="button" class="ncert-pill" id="ncertActualColorBtn">Actual Color</button>
          </div>
          <div class="ncert-toggle-row">
            <button type="button" class="ncert-pill" data-toggle-region="skull">Skull (29)</button>
            <button type="button" class="ncert-pill" data-toggle-region="thorax">Ribs & Spine</button>
          </div>
          <div class="ncert-toggle-row">
            <button type="button" class="ncert-pill" data-toggle-region="upper">Upper Limb</button>
            <button type="button" class="ncert-pill" data-toggle-region="lower">Lower Limb</button>
          </div>
          <label class="ncert-slider-label">
            <span>Separate Skull Bones <strong id="ncertExplodeVal">0%</strong></span>
            <input type="range" id="ncertExplodeRange" min="0" max="100" value="0" />
          </label>
        </div>

        <details class="ncert-accordion" open>
          <summary>Skull Bones (29) <span class="ncert-focus-link" data-focus-region="skull">Focus</span></summary>
          <div class="ncert-chip-grid">${renderLegendChips(SKULL_COLOR_GROUPS, 'skull')}</div>
        </details>

        <details class="ncert-accordion" open>
          <summary>Ribs & Vertebral Column <span class="ncert-focus-link" data-focus-region="thorax">Focus</span></summary>
          <div class="ncert-chip-grid">${renderLegendChips(THORAX_SPINE_COLOR_GROUPS, 'thorax')}</div>
        </details>

        <details class="ncert-accordion">
          <summary>Upper Limb & Pectoral Girdle <span class="ncert-focus-link" data-focus-region="upper">Focus</span></summary>
          <div class="ncert-chip-grid">${renderLegendChips(UPPER_LIMB_COLOR_GROUPS, 'upper')}</div>
        </details>

        <details class="ncert-accordion">
          <summary>Lower Limb & Pelvic Girdle <span class="ncert-focus-link" data-focus-region="lower">Focus</span></summary>
          <div class="ncert-chip-grid">${renderLegendChips(LOWER_LIMB_COLOR_GROUPS, 'lower')}</div>
        </details>
      </div>

      <!-- TAB: GROUPS -->
      <div class="ncert-tab-panel hidden" data-ncert-panel="groups">
        <div class="ncert-controls-box">
          <div class="ncert-toggle-row">
            <button type="button" class="ncert-pill" id="ncertMultiModeBtn">Multi-Select: OFF</button>
            <button type="button" class="ncert-pill" id="ncertMultiClearBtn">Clear Selection</button>
          </div>
          <div class="ncert-hint">Tip: Toggle Multi-Select ON or hold <kbd>Shift</kbd> + Click bones on the 3D model to combine them.</div>
          <div id="ncertMultiSummary" class="ncert-multi-summary">0 bones selected</div>
          <div id="ncertMultiChips" class="ncert-selected-chips"></div>
          <input type="text" id="ncertGroupNameInput" class="ncert-input" placeholder="Group name (e.g. Right Arm Joint)" maxlength="48" />
          <div class="ncert-swatch-picker" id="ncertGroupColorPicker">
            ${GROUP_COLORS.map((c, i) => `
              <button type="button" class="ncert-color-dot${i === 0 ? ' is-active' : ''}" data-group-color="${c}" style="background:${c}" aria-label="Color ${c}"></button>
            `).join('')}
          </div>
          <div class="ncert-toggle-row">
            <button type="button" class="ncert-pill is-accent" id="ncertCreateGroupBtn">Create Group</button>
            <button type="button" class="ncert-pill" id="ncertIsolateMultiBtn">Isolate Selected</button>
          </div>
          <button type="button" class="ncert-pill" id="ncertHideMultiBtn">Hide Selected Bones</button>
        </div>

        <div class="ncert-section-title">Saved Bone Groups (<span id="ncertGroupCount">0</span>)</div>
        <div id="ncertSavedGroupsList" class="ncert-groups-list"></div>
      </div>

      <!-- TAB: MOVE -->
      <div class="ncert-tab-panel hidden" data-ncert-panel="move">
        <div class="ncert-controls-box">
          <div class="ncert-toggle-row">
            <button type="button" class="ncert-pill" id="ncertAnimPlayBtn" disabled>Play / Pause</button>
            <button type="button" class="ncert-pill" id="ncertAnimResetBtn">Reset Pose</button>
          </div>
          <label class="ncert-slider-label">
            <span>Speed <strong id="ncertSpeedVal">1.0×</strong></span>
            <input type="range" id="ncertSpeedRange" min="0.25" max="2.5" step="0.05" value="1" />
          </label>
          <div class="ncert-hint">Real procedural joint pivot rig on genuine Z-Anatomy bone meshes (Hip, Knee, Ankle, Shoulder, Elbow, Wrist, Neck & Ribcage).</div>
        </div>
        <div class="ncert-anim-grid" id="ncertAnimGrid">
          ${ANIMATION_LIST.map(a => `
            <button type="button" class="ncert-anim-card" data-anim-id="${a.id}" title="${esc(a.desc)}">
              <span class="ncert-anim-icon">${a.icon}</span>
              <span class="ncert-anim-label">${esc(a.label)}</span>
            </button>
          `).join('')}
        </div>
      </div>

      <!-- TAB: BONES -->
      <div class="ncert-tab-panel hidden" data-ncert-panel="bones">
        <div class="ncert-section-title">High-Yield NCERT Class 11 Bones</div>
        <div class="ncert-quick-list" id="ncertQuickList">
          ${NCERT_QUICK_LIST.map(item => `
            <button type="button" class="ncert-quick-btn" data-ncert-part="${esc(item.id)}" data-ncert-action="${esc(item.action || '')}">
              ${esc(item.label)}
            </button>
          `).join('')}
        </div>
      </div>
    </div>
  `;
  viewerContainer.appendChild(drawer);

  // Sync saved groups' custom colors once skeletal finishes loading
  syncGroupColorsToViewer(viewer);

  function openDrawer(tab = null) {
    drawerOpen = true;
    drawer.classList.remove('hidden');
    if (tab) switchTab(tab);
  }

  function switchTab(tab) {
    activeTab = tab;
    drawer.querySelectorAll('[data-ncert-tab]').forEach(btn => {
      btn.classList.toggle('is-active', btn.dataset.ncertTab === tab);
    });
    drawer.querySelectorAll('[data-ncert-panel]').forEach(panel => {
      panel.classList.toggle('hidden', panel.dataset.ncertPanel !== tab);
    });
  }

  function syncHistoryUI(h) {
    undoBtn.disabled = !h.canUndo;
    redoBtn.disabled = !h.canRedo;
    undoBtn.title = h.canUndo ? `Undo: ${h.undoLabel} (Ctrl+Z)` : 'Undo (Ctrl+Z)';
    redoBtn.title = h.canRedo ? `Redo: ${h.redoLabel} (Ctrl+Y)` : 'Redo (Ctrl+Y)';
  }

  function syncGroupsUI() {
    const multiOn = isMultiSelectMode();
    const multiBtn = drawer.querySelector('#ncertMultiModeBtn');
    if (multiBtn) {
      multiBtn.classList.toggle('is-active', multiOn);
      multiBtn.textContent = multiOn ? 'Multi-Select: ON' : 'Multi-Select: OFF';
    }

    const sel = getMultiSelected();
    const summary = drawer.querySelector('#ncertMultiSummary');
    if (summary) {
      summary.textContent = `${sel.length} bone${sel.length === 1 ? '' : 's'} selected`;
    }
    const createBtn = drawer.querySelector('#ncertCreateGroupBtn');
    const isoBtn = drawer.querySelector('#ncertIsolateMultiBtn');
    const hideBtn = drawer.querySelector('#ncertHideMultiBtn');
    if (createBtn) createBtn.disabled = sel.length === 0;
    if (isoBtn) isoBtn.disabled = sel.length === 0;
    if (hideBtn) hideBtn.disabled = sel.length === 0;

    const chips = drawer.querySelector('#ncertMultiChips');
    if (chips) {
      chips.innerHTML = sel.map(id => `
        <span class="ncert-sel-chip">
          ${esc(id)}
          <button type="button" data-unselect-part="${esc(id)}" aria-label="Remove">×</button>
        </span>
      `).join('');
      chips.querySelectorAll('[data-unselect-part]').forEach(btn => {
        btn.addEventListener('click', () => {
          recordAction('Remove from multi-selection');
          const next = getMultiSelected().filter(x => x !== btn.dataset.unselectPart);
          setMultiSelectedParts(next, viewer);
        });
      });
    }

    const list = getBoneGroups();
    const countEl = drawer.querySelector('#ncertGroupCount');
    if (countEl) countEl.textContent = String(list.length);

    const wrap = drawer.querySelector('#ncertSavedGroupsList');
    if (!wrap) return;
    if (list.length === 0) {
      wrap.innerHTML = `<div class="ncert-empty">No saved groups yet. Select 2+ bones above and click <strong>Create Group</strong>.</div>`;
      return;
    }

    wrap.innerHTML = list.map(g => `
      <div class="ncert-group-card" data-group-id="${esc(g.id)}">
        <div class="ncert-group-head">
          <span class="ncert-swatch" style="background:${esc(g.color)}"></span>
          <strong class="ncert-group-name">${esc(g.name)}</strong>
          <span class="ncert-group-badge">${g.parts.length}</span>
        </div>
        <div class="ncert-group-actions">
          <button type="button" data-grp-act="select">Select</button>
          <button type="button" data-grp-act="isolate">Isolate</button>
          <button type="button" data-grp-act="vis">${g.visible ? 'Hide' : 'Show'}</button>
          <button type="button" data-grp-act="color" class="${g.colorized ? 'is-on' : ''}">Color</button>
          <button type="button" data-grp-act="rename">Rename</button>
          <button type="button" data-grp-act="delete" class="is-danger">Delete</button>
        </div>
      </div>
    `).join('');

    wrap.querySelectorAll('.ncert-group-card').forEach(card => {
      const gid = card.dataset.groupId;
      const g = list.find(item => item.id === gid);
      if (!g) return;
      card.querySelectorAll('[data-grp-act]').forEach(btn => {
        btn.addEventListener('click', async () => {
          await ensureSkeletalLoaded();
          const act = btn.dataset.grpAct;
          if (act === 'select') {
            recordAction(`Select group ${g.name}`);
            selectBoneGroup(gid, viewer, true);
          } else if (act === 'isolate') {
            recordAction(`Isolate group ${g.name}`);
            isolatePartsList(g.parts, viewer);
          } else if (act === 'vis') {
            recordAction(`${g.visible ? 'Hide' : 'Show'} group ${g.name}`);
            toggleBoneGroupVisibility(gid, viewer);
          } else if (act === 'color') {
            recordAction(`Toggle color for ${g.name}`);
            toggleBoneGroupColor(gid, viewer);
          } else if (act === 'rename') {
            const nextName = window.prompt('Rename bone group:', g.name);
            if (nextName && nextName.trim()) {
              recordAction(`Rename group ${g.name}`);
              renameBoneGroup(gid, nextName);
            }
          } else if (act === 'delete') {
            recordAction(`Delete group ${g.name}`);
            deleteBoneGroup(gid, viewer);
          }
        });
      });
    });
  }

  function syncAnimUI(s) {
    const playBtn = drawer.querySelector('#ncertAnimPlayBtn');
    if (playBtn) {
      playBtn.disabled = !s.activeAnim;
      playBtn.textContent = s.playing ? 'Pause' : 'Play';
      playBtn.classList.toggle('is-active', s.playing);
    }
    moveBtn.classList.toggle('is-active', !!s.activeAnim && s.playing);
    drawer.querySelectorAll('[data-anim-id]').forEach(card => {
      card.classList.toggle('is-active', card.dataset.animId === s.activeAnim);
    });
  }

  function syncUI() {
    const states = getRegionColorStates();
    const anyOn = states.skull || states.thorax || states.upper || states.lower;
    colorBtn.classList.toggle('is-active', anyOn);

    const allBtn = drawer.querySelector('#ncertColorAllBtn');
    if (allBtn) allBtn.classList.toggle('is-active', areAllRegionsColored());
    const actualBtn = drawer.querySelector('#ncertActualColorBtn');
    if (actualBtn) actualBtn.classList.toggle('is-active', !anyOn);

    drawer.querySelectorAll('[data-toggle-region]').forEach(btn => {
      btn.classList.toggle('is-active', isRegionColorActive(btn.dataset.toggleRegion));
    });

    const pct = Math.round(getSkullExplode() * 100);
    const range = drawer.querySelector('#ncertExplodeRange');
    const val = drawer.querySelector('#ncertExplodeVal');
    if (range) range.value = String(pct);
    if (val) val.textContent = `${pct}%`;

    syncGroupsUI();
    syncAnimUI(getAnimationState());
  }

  async function ensureSkeletalLoaded() {
    if (!state.loadedSystems.includes('skeletal')) {
      await loadModel('skeletal', viewer);
    }
    showSystem('skeletal');
  }

  async function toggleRegionColor(region, forceOn = null, focus = true) {
    await ensureSkeletalLoaded();
    const next = forceOn === null ? !isRegionColorActive(region) : !!forceOn;
    recordAction(`${next ? 'Color' : 'Uncolor'} ${region}`);
    setRegionColorMode(region, next, viewer, next && focus);
    if (next) openDrawer('colors');
    syncUI();
  }

  // Header buttons
  undoBtn.addEventListener('click', () => undo());
  redoBtn.addEventListener('click', () => redo());

  colorBtn.addEventListener('click', async () => {
    if (drawerOpen && activeTab === 'colors') {
      drawerOpen = false;
      drawer.classList.add('hidden');
      return;
    }
    await ensureSkeletalLoaded();
    const states = getRegionColorStates();
    if (!states.skull && !states.thorax && !states.upper && !states.lower) {
      recordAction('Color all body regions');
      setAllRegionColors(true, viewer);
      focusRegion('all', viewer);
    }
    openDrawer('colors');
    syncUI();
  });

  moveBtn.addEventListener('click', () => {
    if (drawerOpen && activeTab === 'move') {
      drawerOpen = false;
      drawer.classList.add('hidden');
      return;
    }
    openDrawer('move');
  });

  drawerBtn.addEventListener('click', () => {
    drawerOpen = !drawerOpen;
    drawer.classList.toggle('hidden', !drawerOpen);
  });

  drawer.querySelector('#ncertDrawerClose').addEventListener('click', () => {
    drawerOpen = false;
    drawer.classList.add('hidden');
  });

  // Tabs
  drawer.querySelectorAll('[data-ncert-tab]').forEach(tabBtn => {
    tabBtn.addEventListener('click', () => switchTab(tabBtn.dataset.ncertTab));
  });

  // Colors tab actions
  drawer.querySelector('#ncertColorAllBtn').addEventListener('click', async () => {
    await ensureSkeletalLoaded();
    recordAction('Color all body regions');
    setAllRegionColors(true, viewer);
    focusRegion('all', viewer);
    syncUI();
  });

  drawer.querySelector('#ncertActualColorBtn').addEventListener('click', async () => {
    await ensureSkeletalLoaded();
    recordAction('Reset to actual bone color');
    setAllRegionColors(false, viewer);
    syncUI();
  });

  drawer.querySelectorAll('[data-toggle-region]').forEach(btn => {
    btn.addEventListener('click', () => toggleRegionColor(btn.dataset.toggleRegion, null, true));
  });

  drawer.querySelectorAll('[data-focus-region]').forEach(el => {
    el.addEventListener('click', async e => {
      e.preventDefault();
      e.stopPropagation();
      await ensureSkeletalLoaded();
      focusRegion(el.dataset.focusRegion, viewer);
    });
  });

  const explodeRange = drawer.querySelector('#ncertExplodeRange');
  explodeRange.addEventListener('pointerdown', () => {
    explodeStartSnapshot = {
      hiddenParts: Array.from(state.hiddenParts),
      transparentParts: Array.from(state.transparentParts).map(id => [id, getPartState(id)?.opacity ?? 1]),
      isolatedPart: state.isolatedPart,
      selectedPartId: state.selectedPart?.id || null,
      multiSelected: getMultiSelected(),
      colorRegions: getRegionColorStates(),
      skullExplode: getSkullExplode(),
      groups: getBoneGroups()
    };
  });
  explodeRange.addEventListener('input', async e => {
    await ensureSkeletalLoaded();
    stopAndResetAnimation(viewer);
    const pct = Number(e.target.value);
    drawer.querySelector('#ncertExplodeVal').textContent = `${pct}%`;
    if (pct > 0 && !isRegionColorActive('skull')) {
      setRegionColorMode('skull', true, viewer, false);
      syncUI();
    }
    setSkullExplode(pct / 100, viewer);
  });
  explodeRange.addEventListener('change', () => {
    if (explodeStartSnapshot) {
      recordAction('Explode skull bones', explodeStartSnapshot);
      explodeStartSnapshot = null;
    }
  });

  drawer.querySelectorAll('[data-region-chip]').forEach(btn => {
    btn.addEventListener('click', async () => {
      await ensureSkeletalLoaded();
      const region = btn.dataset.regionChip;
      const id = btn.dataset.partId;
      if (!isRegionColorActive(region)) {
        recordAction(`Color ${region}`);
        setRegionColorMode(region, true, viewer, false);
        syncUI();
      }
      selectPartById(id, viewer);
      const mesh = getMeshRegistry().get(id);
      if (mesh) focusOnMesh(mesh, viewer, true, 2.8);
    });
  });

  // Groups tab actions
  drawer.querySelector('#ncertMultiModeBtn').addEventListener('click', () => {
    setMultiSelectMode(!isMultiSelectMode(), viewer);
  });
  drawer.querySelector('#ncertMultiClearBtn').addEventListener('click', () => {
    if (getMultiSelected().length === 0) return;
    recordAction('Clear multi-selection');
    clearMultiSelection(viewer);
  });
  drawer.querySelectorAll('[data-group-color]').forEach(dot => {
    dot.addEventListener('click', () => {
      pendingGroupColor = dot.dataset.groupColor;
      drawer.querySelectorAll('[data-group-color]').forEach(d => d.classList.toggle('is-active', d === dot));
      // Also allow recoloring latest group if user wants? Keep simple: applies to new groups.
      void setBoneGroupColor;
    });
  });
  drawer.querySelector('#ncertCreateGroupBtn').addEventListener('click', () => {
    const input = drawer.querySelector('#ncertGroupNameInput');
    if (getMultiSelected().length === 0) return;
    recordAction('Create bone group');
    createBoneGroup(input?.value, pendingGroupColor, viewer);
    if (input) input.value = '';
  });
  drawer.querySelector('#ncertIsolateMultiBtn').addEventListener('click', () => {
    const sel = getMultiSelected();
    if (!sel.length) return;
    recordAction('Isolate selected bones');
    isolatePartsList(sel, viewer);
  });
  drawer.querySelector('#ncertHideMultiBtn').addEventListener('click', () => {
    const sel = getMultiSelected();
    if (!sel.length) return;
    recordAction('Hide selected bones');
    hidePartsList(sel);
    clearMultiSelection(viewer);
  });

  // Move tab actions
  drawer.querySelectorAll('[data-anim-id]').forEach(card => {
    card.addEventListener('click', async () => {
      await ensureSkeletalLoaded();
      const animId = card.dataset.animId;
      clearGhost();
      const wasActive = getAnimationState().activeAnim;
      if (!wasActive) focusRegion('all', viewer);
      startAnimation(animId, viewer);
    });
  });
  drawer.querySelector('#ncertAnimPlayBtn').addEventListener('click', () => {
    toggleAnimationPlay(viewer);
  });
  drawer.querySelector('#ncertAnimResetBtn').addEventListener('click', () => {
    stopAndResetAnimation(viewer);
    focusRegion('all', viewer);
  });
  drawer.querySelector('#ncertSpeedRange').addEventListener('input', e => {
    const s = Number(e.target.value);
    drawer.querySelector('#ncertSpeedVal').textContent = `${s.toFixed(1)}×`;
    setAnimationSpeed(s);
  });

  // Quick Bones tab actions
  drawer.querySelectorAll('[data-ncert-part]').forEach(btn => {
    btn.addEventListener('click', async () => {
      await ensureSkeletalLoaded();
      const id = btn.dataset.ncertPart;
      if (btn.dataset.ncertAction === 'skull') {
        await toggleRegionColor('skull', true, true);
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

  // Custom event hooks
  window.addEventListener('ncert:toggle-skull-color', e => {
    const { forceOn, focus } = e.detail || {};
    toggleRegionColor('skull', forceOn ?? null, focus ?? true);
  });
  window.addEventListener('ncert:toggle-region-color', e => {
    const { region, forceOn, focus } = e.detail || {};
    if (region) toggleRegionColor(region, forceOn ?? null, focus ?? true);
  });
  window.addEventListener('ncert:open-groups-tab', () => {
    if (!drawerOpen) openDrawer('groups');
    else switchTab('groups');
  });

  subscribeHistory(syncHistoryUI);
  subscribeBoneGroups(syncGroupsUI);
  subscribeAnimation(syncAnimUI);
  syncUI();
}
