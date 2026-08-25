import { describe, expect, test } from "bun:test";
import {
  buildConnectionPath,
  normalizeViewport,
  screenToWorld,
  worldToScreen,
  zoomAt,
} from "../../packages/canvas-renderer/src/index";

describe("canvas viewport and connection geometry", () => {
  test("Given a finite viewport and world point, when converted twice, then coordinates round trip", () => {
    // Given
    const viewport = { x: 120, y: -40, k: 1.75 } as const;
    const world = { x: 240, y: 80 } as const;

    // When
    const screen = worldToScreen(world, viewport);
    const roundTrip = screenToWorld(screen, viewport);

    // Then
    expect(roundTrip.x).toBeCloseTo(world.x);
    expect(roundTrip.y).toBeCloseTo(world.y);
  });

  test("Given a screen anchor, when zooming at that anchor, then its world point stays fixed", () => {
    // Given
    const viewport = { x: 80, y: 32, k: 1 } as const;
    const anchor = { x: 400, y: 240 } as const;
    const worldBefore = screenToWorld(anchor, viewport);

    // When
    const zoomed = zoomAt(viewport, anchor, 2);

    // Then
    expect(screenToWorld(anchor, zoomed).x).toBeCloseTo(worldBefore.x);
    expect(screenToWorld(anchor, zoomed).y).toBeCloseTo(worldBefore.y);
  });

  test("Given extreme viewport input, when normalized, then every transform value is finite and bounded", () => {
    // Given / When
    const normalized = normalizeViewport({
      x: Number.POSITIVE_INFINITY,
      y: Number.NEGATIVE_INFINITY,
      k: Number.MAX_VALUE,
    });

    // Then
    expect(Number.isFinite(normalized.x)).toBe(true);
    expect(Number.isFinite(normalized.y)).toBe(true);
    expect(Number.isFinite(normalized.k)).toBe(true);
    expect(normalized.k).toBe(5);
  });

  test("Given valid endpoints, when a connection path is built, then the path has deterministic cubic geometry", () => {
    // Given
    const from = {
      position: { x: 40, y: 80 },
      size: { width: 120, height: 60 },
    } as const;
    const to = {
      position: { x: 360, y: 180 },
      size: { width: 160, height: 80 },
    } as const;

    // When
    const path = buildConnectionPath(from, to);

    // Then
    expect(path).toBe("M 160 110 C 260 110, 260 220, 360 220");
  });

  test("Given an invalid endpoint, when a connection path is built, then no SVG geometry is emitted", () => {
    // Given / When
    const path = buildConnectionPath(
      {
        position: { x: Number.NaN, y: 0 },
        size: { width: 120, height: 60 },
      },
      {
        position: { x: 360, y: 180 },
        size: { width: 160, height: 80 },
      },
    );

    // Then
    expect(path).toBeNull();
  });
});
