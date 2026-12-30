import { describe, it, expect, beforeEach } from 'vitest';
import { getRegionColorMatch, getNcertInfo, REGION_COLOR_GROUPS } from '../src/data/ncert.js';
import {
  registerHistoryAdapter,
  recordAction,
  undo,
  redo,
  clearHistory,
  getHistoryState
} from '../src/state/history.js';

describe('NCERT regional color coding', () => {
  it('maps skull, ribs, vertebral column, upper limb, and lower limb accurately', () => {
    expect(getRegionColorMatch('Frontal bone')?.region).toBe('skull');
    expect(getRegionColorMatch('Mandible')?.region).toBe('skull');
    expect(getRegionColorMatch('Atlas (C1)')?.group.id).toBe('cervical_atlas');
    expect(getRegionColorMatch('Axis (C2)')?.group.id).toBe('cervical_axis');
    expect(getRegionColorMatch('Vertebra C4')?.group.id).toBe('cervical_rest');
    expect(getRegionColorMatch('Vertebra T6')?.group.id).toBe('thoracic_spine');
    expect(getRegionColorMatch('Vertebra L3')?.group.id).toBe('lumbar_spine');
    expect(getRegionColorMatch('Sacrum')?.group.id).toBe('sacrum');
    expect(getRegionColorMatch('Coccyx')?.group.id).toBe('coccyx');
    expect(getRegionColorMatch('Manubrium of sternum')?.group.id).toBe('sternum_manubrium');
    expect(getRegionColorMatch('Body of sternum')?.group.id).toBe('sternum_body');
    expect(getRegionColorMatch('First rib.l')?.group.id).toBe('true_ribs');
    expect(getRegionColorMatch('Ninth rib.r')?.group.id).toBe('false_ribs');
    expect(getRegionColorMatch('Twelfth rib.l')?.group.id).toBe('floating_ribs');
    expect(getRegionColorMatch('Costal cartilage of fifth rib.r')?.group.id).toBe('costal_cartilage');

    expect(getRegionColorMatch('Clavicle.r')?.region).toBe('upper');
    expect(getRegionColorMatch('Scapula.l')?.region).toBe('upper');
    expect(getRegionColorMatch('Humerus.r')?.region).toBe('upper');
    expect(getRegionColorMatch('Radius.l')?.region).toBe('upper');
    expect(getRegionColorMatch('Ulna.r')?.region).toBe('upper');
    expect(getRegionColorMatch('Trapezium bone.r')?.group.id).toBe('carpals');
    expect(getRegionColorMatch('First metacarpal bone.l')?.group.id).toBe('metacarpals');
    expect(getRegionColorMatch('Proximal phalanx of first finger of hand.r')?.group.id).toBe('hand_phalanges');

    expect(getRegionColorMatch('Hip bone.r')?.region).toBe('lower');
    expect(getRegionColorMatch('Femur.l')?.region).toBe('lower');
    expect(getRegionColorMatch('Patella.r')?.region).toBe('lower');
    expect(getRegionColorMatch('Tibia.l')?.region).toBe('lower');
    expect(getRegionColorMatch('Fibula.r')?.region).toBe('lower');
    expect(getRegionColorMatch('Calcaneus.r')?.group.id).toBe('tarsals');
    expect(getRegionColorMatch('First metatarsal bone.r')?.group.id).toBe('metatarsals');
    expect(getRegionColorMatch('Distal phalanx of second finger of foot.l')?.group.id).toBe('foot_phalanges');
  });

  it('attaches region & swatch color inside getNcertInfo for ribs, spine, and limbs', () => {
    const rib = getNcertInfo('Twelfth rib.r');
    expect(rib?.region).toBe('thorax');
    expect(rib?.color).toMatch(/^#/);

    const femur = getNcertInfo('Femur.r');
    expect(femur?.region).toBe('lower');
    expect(femur?.color).toMatch(/^#/);

    expect(Object.keys(REGION_COLOR_GROUPS)).toEqual(['skull', 'thorax', 'upper', 'lower']);
  });
});

describe('history Undo / Redo manager', () => {
  let value = 0;

  beforeEach(() => {
    value = 0;
    clearHistory();
    registerHistoryAdapter({
      capture: () => ({ value }),
      apply: snap => { value = snap.value; }
    });
  });

  it('supports undo, redo, and invalidating redo on a new action', () => {
    recordAction('Step 1');
    value = 1;
    recordAction('Step 2');
    value = 2;

    expect(getHistoryState().canUndo).toBe(true);
    expect(getHistoryState().undoLabel).toBe('Step 2');

    expect(undo()).toBe(true);
    expect(value).toBe(1);
    expect(getHistoryState().canRedo).toBe(true);
    expect(getHistoryState().redoLabel).toBe('Step 2');

    expect(redo()).toBe(true);
    expect(value).toBe(2);

    expect(undo()).toBe(true);
    expect(value).toBe(1);
    recordAction('Branch');
    value = 99;
    expect(getHistoryState().canRedo).toBe(false);
    expect(redo()).toBe(false);
  });
});

import fs from 'node:fs';
import { MOVEMENTS_1000, searchMovements } from '../src/data/movements1000.js';

describe('1,000 movements catalog & TA2 dataset', () => {
  it('contains exactly 1,000 unique named movements with valid recipes', () => {
    expect(MOVEMENTS_1000.length).toBe(1000);
    const ids = new Set(MOVEMENTS_1000.map(m => m.id));
    const names = new Set(MOVEMENTS_1000.map(m => m.name));
    expect(ids.size).toBe(1000);
    expect(names.size).toBe(1000);
    expect(MOVEMENTS_1000.every(m => m.recipe && m.recipe.mode)).toBe(true);
  });

  it('finds Yes movement, No movement, reflexes, walk, and run via search', () => {
    expect(searchMovements('yes').total).toBeGreaterThan(5);
    expect(searchMovements('no ').total).toBeGreaterThan(1);
    expect(searchMovements('no movement').total).toBeGreaterThanOrEqual(1);
    expect(searchMovements('knee-jerk', 'reflex').total).toBeGreaterThanOrEqual(2);
    expect(searchMovements('sneeze', 'reflex').total).toBeGreaterThanOrEqual(1);
    expect(searchMovements('walk', 'locomotion').total).toBeGreaterThan(10);
    expect(searchMovements('run', 'locomotion').total).toBeGreaterThan(5);
  });

  it('ships complete Z-Anatomy TA2 terminology dataset (>7,000 entries)', () => {
    const ta2 = JSON.parse(fs.readFileSync('public/data/ta2.json', 'utf8'));
    expect(Array.isArray(ta2)).toBe(true);
    expect(ta2.length).toBeGreaterThan(7000);
    expect(ta2[0].length).toBe(3);
  });
});
