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
  MOVEMENTS_1000,
  MOVEMENT_CATEGORIES,
  searchMovements
} from '../data/movements1000.js';
import { SYSTEM_IDS } from '../data/anatomy.js';
import { loadTa2Data, searchTa2 } from '../data/ta2.js';
import {
  startMovement,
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
import { showSystem, hideSystem, setPartVisibility, setPartTransparency, clearGhost } from '../viewer/visibility.js';
import { state, batchPartStates, notify, getPartState, setPartState, getSystemParts } from '../state/store.js';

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
      <button type="button" class="ncert-tab" data-ncert-tab="move" role="tab">Move 1K</button>
      <button type="button" class="ncert-tab" data-ncert-tab="bones" role="tab">Data</button>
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

      <!-- TAB: MOVE (1,000 MOVEMENTS & REFLEXES) -->
      <div class="ncert-tab-panel hidden" data-ncert-panel="move">
        <div class="ncert-controls-box">
          <div id="ncertActiveMoveCard" class="ncert-active-move">
            <strong>Select any movement below</strong>
            <span>1,000 playable actions: Yes/No nod, knee-jerk & reflexes, walk, run, limbs, spine, breathing, sports & ADL.</span>
          </div>
          <div class="ncert-move-btns">
            <button type="button" class="ncert-pill" id="ncertMovePrevBtn" title="Previous movement">‹</button>
            <button type="button" class="ncert-pill" id="ncertAnimPlayBtn" disabled>Play</button>
            <button type="button" class="ncert-pill" id="ncertMoveNextBtn" title="Next movement">›</button>
            <button type="button" class="ncert-pill" id="ncertMoveRandBtn" title="Random movement">🎲</button>
            <button type="button" class="ncert-pill" id="ncertAnimResetBtn" title="Reset pose">Reset</button>
          </div>
          <label class="ncert-slider-label">
            <span>Speed <strong id="ncertSpeedVal">1.0×</strong></span>
            <input type="range" id="ncertSpeedRange" min="0.25" max="2.5" step="0.05" value="1" />
          </label>
          <input type="text" id="ncertMoveSearch" class="ncert-input" placeholder="Search 1,000 (yes, no, reflex, sneeze, walk...)" />
          <div class="ncert-cat-row" id="ncertMoveCats">
            ${MOVEMENT_CATEGORIES.map((c, i) => `
              <button type="button" class="ncert-cat-pill${i === 0 ? ' is-active' : ''}" data-move-cat="${c.id}">${esc(c.label)}</button>
            `).join('')}
          </div>
        </div>
        <div class="ncert-section-title" id="ncertMoveCount">Showing 36 of 1,000 movements</div>
        <div class="ncert-move-list" id="ncertAnimGrid"></div>
        <button type="button" class="ncert-pill" id="ncertMoveMoreBtn">Show more movements</button>
      </div>

      <!-- TAB: DATA (ALL 7 Z-ANATOMY SYSTEMS + 7,297 TA2 TERMS + NCERT BONES) -->
      <div class="ncert-tab-panel hidden" data-ncert-panel="bones">
        <div class="ncert-controls-box">
          <div class="ncert-section-title">All 7 Z-Anatomy Systems (2,827 Meshes)</div>
          <div class="ncert-toggle-row">
            <button type="button" class="ncert-pill is-accent" id="ncertLoadAllSysBtn">Load All 7</button>
            <button type="button" class="ncert-pill" id="ncertSkeletonOnlyBtn">Skeleton Only</button>
          </div>
          <div id="ncertSysStatusMsg" class="ncert-hint">19 MB Draco-compressed medical scans (CC BY-NC-SA 4.0).</div>
          <div id="ncertSysList" class="ncert-sys-list"></div>
        </div>

        <details class="ncert-accordion" open>
          <summary>TA2 Terminology Index (7,297) <span class="ncert-focus-link">Z-Anatomy</span></summary>
          <input type="text" id="ncertTa2Search" class="ncert-input" placeholder="Search English, Latin or TA2 ID..." style="margin-bottom:6px;" />
          <div id="ncertTa2Results" class="ncert-ta2-list">
            <div class="ncert-hint">Opening TA2 index from official Z-Anatomy TA2.csv...</div>
          </div>
        </details>

        <details class="ncert-accordion">
          <summary>High-Yield NCERT Class 11 Bones</summary>
          <div class="ncert-quick-list" id="ncertQuickList">
            ${NCERT_QUICK_LIST.map(item => `
              <button type="button" class="ncert-quick-btn" data-ncert-part="${esc(item.id)}" data-ncert-action="${esc(item.action || '')}">
                ${esc(item.label)}
              </button>
            `).join('')}
          </div>
        </details>

        <div class="ncert-hint">
          Desktop Blender sources (<code>Z-Anatomy.zip</code>, <code>Z-Biomechanics.7z</code>) are linked on
          <a href="https://github.com/Z-Anatomy/Models-of-human-anatomy" target="_blank" rel="noopener" style="color:var(--accent);">Z-Anatomy GitHub</a>.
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
    const card = drawer.querySelector('#ncertActiveMoveCard');
    if (card) {
      if (s.activeMovement) {
        card.innerHTML = `<strong>${esc(s.activeMovement.icon)} ${esc(s.activeMovement.name)}</strong><span><b>${esc(s.activeMovement.joint)}</b> — ${esc(s.activeMovement.note)}</span>`;
      } else {
        card.innerHTML = `<strong>Select any movement below</strong><span>1,000 playable actions: Yes/No nod, knee-jerk & reflexes, walk, run, limbs, spine, breathing, sports & ADL.</span>`;
      }
    }
    drawer.querySelectorAll('[data-anim-id]').forEach(btn => {
      btn.classList.toggle('is-active', btn.dataset.animId === s.activeAnim);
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

  // --- MOVE 1,000 TAB LOGIC ---
  let moveQuery = '';
  let moveCat = 'all';
  let moveLimit = 36;
  let lastMoveItems = [];

  async function playMoveObj(m) {
    if (!m) return;
    await ensureSkeletalLoaded();
    clearGhost();
    const wasActive = getAnimationState().activeAnim;
    if (!wasActive) focusRegion('all', viewer);
    startMovement(m, viewer);
  }

  function renderMoveList() {
    const { items, total } = searchMovements(moveQuery, moveCat, moveLimit);
    lastMoveItems = items;
    const countEl = drawer.querySelector('#ncertMoveCount');
    if (countEl) {
      countEl.textContent = `Showing ${items.length} of ${total} movement${total === 1 ? '' : 's'}`;
    }
    const grid = drawer.querySelector('#ncertAnimGrid');
    const activeId = getAnimationState().activeAnim;
    if (grid) {
      if (items.length === 0) {
        grid.innerHTML = `<div class="ncert-empty">No movements matched "${esc(moveQuery)}".</div>`;
      } else {
        grid.innerHTML = items.map(m => `
          <button type="button" class="ncert-move-row${m.id === activeId ? ' is-active' : ''}" data-anim-id="${esc(m.id)}" title="${esc(m.note)}">
            <span class="ncert-move-icon">${m.icon}</span>
            <span class="ncert-move-text">
              <strong>${esc(m.name)}</strong>
              <small>${esc(m.joint)}</small>
            </span>
          </button>
        `).join('');
        grid.querySelectorAll('[data-anim-id]').forEach(btn => {
          btn.addEventListener('click', () => {
            const m = MOVEMENTS_1000.find(x => x.id === btn.dataset.animId);
            playMoveObj(m);
          });
        });
      }
    }
    const moreBtn = drawer.querySelector('#ncertMoveMoreBtn');
    if (moreBtn) {
      moreBtn.classList.toggle('hidden', items.length >= total);
      moreBtn.textContent = `Show more (${total - items.length} left)`;
    }
  }

  drawer.querySelector('#ncertMoveSearch').addEventListener('input', e => {
    moveQuery = e.target.value;
    moveLimit = 36;
    renderMoveList();
  });
  drawer.querySelectorAll('[data-move-cat]').forEach(pill => {
    pill.addEventListener('click', () => {
      moveCat = pill.dataset.moveCat;
      moveLimit = 36;
      drawer.querySelectorAll('[data-move-cat]').forEach(p => p.classList.toggle('is-active', p === pill));
      renderMoveList();
    });
  });
  drawer.querySelector('#ncertMoveMoreBtn').addEventListener('click', () => {
    moveLimit += 60;
    renderMoveList();
  });
  drawer.querySelector('#ncertMovePrevBtn').addEventListener('click', () => {
    const cur = getAnimationState().activeAnim;
    const idx = Math.max(0, MOVEMENTS_1000.findIndex(m => m.id === cur));
    playMoveObj(MOVEMENTS_1000[(idx - 1 + MOVEMENTS_1000.length) % MOVEMENTS_1000.length]);
  });
  drawer.querySelector('#ncertMoveNextBtn').addEventListener('click', () => {
    const cur = getAnimationState().activeAnim;
    const idx = MOVEMENTS_1000.findIndex(m => m.id === cur);
    playMoveObj(MOVEMENTS_1000[(idx + 1) % MOVEMENTS_1000.length]);
  });
  drawer.querySelector('#ncertMoveRandBtn').addEventListener('click', () => {
    const pool = lastMoveItems.length > 0 && moveQuery ? lastMoveItems : MOVEMENTS_1000;
    playMoveObj(pool[Math.floor(Math.random() * pool.length)]);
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

  // --- ALL 7 Z-ANATOMY SYSTEMS & TA2 (7,297) DATA TAB ---
  const SYS_META = {
    skeletal: 'Skeletal',
    joints: 'Joints',
    muscular: 'Muscular',
    cardiovascular: 'Cardiovascular',
    lymphatic: 'Lymphatic',
    nervous: 'Nervous & Sense',
    visceral: 'Visceral Organs'
  };

  function renderSysList() {
    const wrap = drawer.querySelector('#ncertSysList');
    if (!wrap) return;
    wrap.innerHTML = SYSTEM_IDS.map(sysId => {
      const count = getSystemParts(sysId).length;
      const loaded = state.loadedSystems.includes(sysId);
      return `
        <button type="button" class="ncert-sys-row${loaded ? ' is-loaded' : ''}" data-load-sys="${sysId}">
          <span>${esc(SYS_META[sysId] || sysId)} <small>(${count})</small></span>
          <em>${loaded ? 'Loaded' : 'Load'}</em>
        </button>
      `;
    }).join('');
    wrap.querySelectorAll('[data-load-sys]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const sysId = btn.dataset.loadSys;
        const msg = drawer.querySelector('#ncertSysStatusMsg');
        if (msg) msg.textContent = `Loading ${SYS_META[sysId] || sysId}...`;
        await loadModel(sysId, viewer);
        showSystem(sysId);
        const cb = document.querySelector(`#systemsList [data-system-checkbox="${sysId}"]`);
        if (cb) cb.checked = true;
        renderSysList();
        if (msg) msg.textContent = `${state.loadedSystems.length} / 7 systems loaded (${getMeshRegistry().size} structures).`;
      });
    });
  }

  drawer.querySelector('#ncertLoadAllSysBtn').addEventListener('click', async () => {
    const msg = drawer.querySelector('#ncertSysStatusMsg');
    const btn = drawer.querySelector('#ncertLoadAllSysBtn');
    if (btn) btn.disabled = true;
    try {
      let done = 0;
      for (const sysId of SYSTEM_IDS) {
        if (msg) msg.textContent = `Loading ${SYS_META[sysId] || sysId} (${done + 1}/7)...`;
        await loadModel(sysId, viewer);
        showSystem(sysId);
        const cb = document.querySelector(`#systemsList [data-system-checkbox="${sysId}"]`);
        if (cb) cb.checked = true;
        done++;
        renderSysList();
      }
      focusRegion('all', viewer);
      if (msg) msg.textContent = `All 7 Z-Anatomy systems loaded (${getMeshRegistry().size} real meshes)!`;
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  drawer.querySelector('#ncertSkeletonOnlyBtn').addEventListener('click', async () => {
    await ensureSkeletalLoaded();
    SYSTEM_IDS.forEach(sysId => {
      if (sysId === 'skeletal') {
        showSystem(sysId);
      } else if (state.loadedSystems.includes(sysId)) {
        hideSystem(sysId);
      }
      const cb = document.querySelector(`#systemsList [data-system-checkbox="${sysId}"]`);
      if (cb) cb.checked = sysId === 'skeletal';
    });
    renderSysList();
    const msg = drawer.querySelector('#ncertSysStatusMsg');
    if (msg) msg.textContent = 'Showing Skeletal system only (all others hidden).';
  });

  let ta2Loaded = false;
  async function renderTa2(query = '') {
    const box = drawer.querySelector('#ncertTa2Results');
    if (!box) return;
    const rows = await loadTa2Data();
    ta2Loaded = true;
    const matches = searchTa2(query, 50, rows);
    if (!matches.length) {
      box.innerHTML = `<div class="ncert-hint">No TA2 matches for "${esc(query)}".</div>`;
      return;
    }
    box.innerHTML = matches.map(r => `
      <div class="ncert-ta2-row">
        <span class="ncert-ta2-id">TA2 ${esc(r[0])}</span>
        <div><strong>${esc(r[1])}</strong><small>${esc(r[2])}</small></div>
      </div>
    `).join('');
  }
  drawer.querySelector('#ncertTa2Search').addEventListener('input', e => renderTa2(e.target.value));
  drawer.querySelector('[data-ncert-tab="bones"]').addEventListener('click', () => {
    renderSysList();
    if (!ta2Loaded) renderTa2('');
  });

  renderMoveList();
  renderSysList();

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
