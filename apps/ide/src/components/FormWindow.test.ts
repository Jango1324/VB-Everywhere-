import { describe, expect, it } from 'vitest';
import { clampToCanvas } from './FormWindow';

describe('clampToCanvas', () => {
  it('leaves a position that already fits untouched', () => {
    expect(clampToCanvas(40, 40, 120, 60, 480, 360)).toEqual({ x: 40, y: 40 });
  });

  it('clamps a negative position to the top-left origin', () => {
    expect(clampToCanvas(-50, -20, 120, 60, 480, 360)).toEqual({ x: 0, y: 0 });
  });

  it('clamps so the control box stays fully inside a grid-unaligned canvas', () => {
    const { x, y } = clampToCanvas(1000, 1000, 120, 60, 500, 350);
    expect(x + 120).toBeLessThanOrEqual(500);
    expect(y + 60).toBeLessThanOrEqual(350);
  });

  it('never goes negative when the control is bigger than the canvas', () => {
    expect(clampToCanvas(1000, 1000, 600, 600, 480, 360)).toEqual({ x: 0, y: 0 });
  });
});
