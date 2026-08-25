import {
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from "react";

export const MIN_ZOOM = 0.05;
export const MAX_ZOOM = 5;
export const MAX_VIEWPORT_VALUE = 1_000_000_000;

export type CanvasPoint = Readonly<{ x: number; y: number }>;
export type CanvasSize = Readonly<{ width: number; height: number }>;
export type ViewportTransform = Readonly<{
  x: number;
  y: number;
  k: number;
}>;
const bounded = (value: number, fallback: number): number => {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(Math.max(value, -MAX_VIEWPORT_VALUE), MAX_VIEWPORT_VALUE);
};

const boundedZoom = (value: number): number => {
  if (!Number.isFinite(value)) return 1;
  return Math.min(Math.max(value, MIN_ZOOM), MAX_ZOOM);
};

export const normalizeViewport = (
  viewport: ViewportTransform,
): ViewportTransform => ({
  x: bounded(viewport.x, 0),
  y: bounded(viewport.y, 0),
  k: boundedZoom(viewport.k),
});

export const worldToScreen = (
  point: CanvasPoint,
  viewport: ViewportTransform,
): CanvasPoint => {
  const normalized = normalizeViewport(viewport);
  return {
    x: bounded(point.x * normalized.k + normalized.x, normalized.x),
    y: bounded(point.y * normalized.k + normalized.y, normalized.y),
  };
};

export const screenToWorld = (
  point: CanvasPoint,
  viewport: ViewportTransform,
): CanvasPoint => {
  const normalized = normalizeViewport(viewport);
  return {
    x: bounded((point.x - normalized.x) / normalized.k, 0),
    y: bounded((point.y - normalized.y) / normalized.k, 0),
  };
};

export const zoomAt = (
  viewport: ViewportTransform,
  screenPoint: CanvasPoint,
  nextZoom: number,
): ViewportTransform => {
  const normalized = normalizeViewport(viewport);
  const worldPoint = screenToWorld(screenPoint, normalized);
  const k = boundedZoom(nextZoom);
  return normalizeViewport({
    x: screenPoint.x - worldPoint.x * k,
    y: screenPoint.y - worldPoint.y * k,
    k,
  });
};

export const panBy = (
  viewport: ViewportTransform,
  delta: CanvasPoint,
): ViewportTransform =>
  normalizeViewport({
    x: viewport.x + delta.x,
    y: viewport.y + delta.y,
    k: viewport.k,
  });

export const viewportTransformStyle = (
  viewport: ViewportTransform,
): CSSProperties => {
  const normalized = normalizeViewport(viewport);
  return {
    transform: `translate3d(${normalized.x}px, ${normalized.y}px, 0) scale(${normalized.k})`,
    transformOrigin: "0 0",
  };
};

export type CanvasViewportProps = Readonly<{
  viewport: ViewportTransform;
  onViewportChange: (viewport: ViewportTransform) => void;
  children: ReactNode;
  connectionLayer?: ReactNode;
  containerRef?: RefObject<HTMLDivElement | null>;
  className?: string;
  style?: CSSProperties;
  tool?: "select" | "pan";
  onContextMenu?: (event: ReactMouseEvent<HTMLDivElement>) => void;
}>;

type PanSession = Readonly<{
  pointerId: number;
  start: CanvasPoint;
  initialViewport: ViewportTransform;
}>;

const isBlockedTarget = (target: EventTarget | null): boolean => {
  if (!(target instanceof Element)) return false;
  return (
    target.closest(
      "[data-canvas-no-pan], [data-canvas-no-zoom], input, textarea, select, [contenteditable='true']",
    ) !== null
  );
};

export const CanvasViewport = ({
  viewport,
  onViewportChange,
  children,
  connectionLayer,
  containerRef,
  className,
  style,
  tool = "select",
  onContextMenu,
}: CanvasViewportProps): ReactNode => {
  const localContainerRef = useRef<HTMLDivElement | null>(null);
  const rootRef = containerRef ?? localContainerRef;
  const panSession = useRef<PanSession | null>(null);
  const [isPanning, setIsPanning] = useState(false);
  const activeTool = tool;

  useEffect(() => {
    const root = rootRef.current;
    if (root === null) return;
    const preventPageScroll = (event: WheelEvent): void => {
      if (!isBlockedTarget(event.target)) event.preventDefault();
    };
    root.addEventListener("wheel", preventPageScroll, { passive: false });
    return () => root.removeEventListener("wheel", preventPageScroll);
  }, [rootRef]);

  const handleWheel = (event: React.WheelEvent<HTMLDivElement>): void => {
    if (isBlockedTarget(event.target)) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const screenPoint = {
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
    };
    const factor = 1.1 ** (-event.deltaY / 100);
    onViewportChange(zoomAt(viewport, screenPoint, viewport.k * factor));
  };

  const handlePointerDown = (
    event: ReactPointerEvent<HTMLDivElement>,
  ): void => {
    const shouldPan =
      event.button === 1 || (event.button === 0 && activeTool === "pan");
    if (!shouldPan || (event.button === 0 && isBlockedTarget(event.target)))
      return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    panSession.current = {
      pointerId: event.pointerId,
      start: { x: event.clientX, y: event.clientY },
      initialViewport: normalizeViewport(viewport),
    };
    setIsPanning(true);
  };

  const handlePointerMove = (
    event: ReactPointerEvent<HTMLDivElement>,
  ): void => {
    const session = panSession.current;
    if (session === null || session.pointerId !== event.pointerId) return;
    onViewportChange(
      panBy(session.initialViewport, {
        x: event.clientX - session.start.x,
        y: event.clientY - session.start.y,
      }),
    );
  };

  const endPan = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (panSession.current?.pointerId !== event.pointerId) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
    panSession.current = null;
    setIsPanning(false);
  };

  const rootStyle: CSSProperties = {
    position: "relative",
    width: "100%",
    height: "100%",
    overflow: "hidden",
    touchAction: "none",
    cursor: isPanning ? "grabbing" : activeTool === "pan" ? "grab" : undefined,
    ...style,
  };

  return (
    <div
      aria-label="Infinite canvas"
      ref={rootRef}
      role="application"
      className={className}
      data-canvas-viewport="true"
      style={rootStyle}
      onContextMenu={onContextMenu}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={endPan}
      onPointerCancel={endPan}
      onWheel={handleWheel}
    >
      {connectionLayer}
      <div
        data-canvas-world="true"
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          minWidth: 1,
          minHeight: 1,
          ...viewportTransformStyle(viewport),
        }}
      >
        {children}
      </div>
    </div>
  );
};

export const InfiniteCanvas = CanvasViewport;
