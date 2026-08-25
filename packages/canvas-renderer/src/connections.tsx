import type {
  KeyboardEvent as ReactKeyboardEvent,
  MouseEvent as ReactMouseEvent,
  ReactNode,
} from "react";
import {
  type CanvasPoint,
  type CanvasSize,
  type ViewportTransform,
  viewportTransformStyle,
} from "./viewport";

export type CanvasNodeGeometry = Readonly<{
  position: CanvasPoint;
  size: CanvasSize;
}>;
export type CanvasConnection = Readonly<{
  id: string;
  sourceNodeId: string;
  targetNodeId: string;
}>;

type ConnectionEndpoint = Readonly<{
  start: CanvasPoint;
  end: CanvasPoint;
}>;

const finiteGeometry = (node: CanvasNodeGeometry): boolean =>
  Number.isFinite(node.position.x) &&
  Number.isFinite(node.position.y) &&
  Number.isFinite(node.size.width) &&
  Number.isFinite(node.size.height) &&
  node.size.width > 0 &&
  node.size.height > 0;

const endpoints = (
  from: CanvasNodeGeometry,
  to: CanvasNodeGeometry,
): ConnectionEndpoint | null => {
  if (!finiteGeometry(from) || !finiteGeometry(to)) return null;
  return {
    start: {
      x: from.position.x + from.size.width,
      y: from.position.y + from.size.height / 2,
    },
    end: {
      x: to.position.x,
      y: to.position.y + to.size.height / 2,
    },
  };
};

export const buildConnectionPath = (
  from: CanvasNodeGeometry,
  to: CanvasNodeGeometry,
): string | null => {
  const points = endpoints(from, to);
  if (points === null) return null;
  const distance = Math.abs(points.end.x - points.start.x);
  const curvature = Math.max(distance * 0.5, 50);
  const controlStart = {
    x: points.start.x + curvature,
    y: points.start.y,
  };
  const controlEnd = {
    x: points.end.x - curvature,
    y: points.end.y,
  };
  const values = [
    points.start.x,
    points.start.y,
    controlStart.x,
    controlStart.y,
    controlEnd.x,
    controlEnd.y,
    points.end.x,
    points.end.y,
  ];
  if (!values.every(Number.isFinite)) return null;
  return `M ${points.start.x} ${points.start.y} C ${controlStart.x} ${controlStart.y}, ${controlEnd.x} ${controlEnd.y}, ${points.end.x} ${points.end.y}`;
};

export type ConnectionPathProps = Readonly<{
  connection: CanvasConnection;
  from: CanvasNodeGeometry;
  to: CanvasNodeGeometry;
  active?: boolean;
  label?: string;
  onSelect?: () => void;
  onContextMenu?: (event: ReactMouseEvent<HTMLAnchorElement>) => void;
  hitStrokeWidth?: number;
}>;

const activate = (
  event: ReactKeyboardEvent<HTMLAnchorElement>,
  onSelect: (() => void) | undefined,
): void => {
  if (onSelect === undefined || (event.key !== "Enter" && event.key !== " "))
    return;
  event.preventDefault();
  event.stopPropagation();
  onSelect();
};

export const ConnectionPath = ({
  connection,
  from,
  to,
  active = false,
  label,
  onSelect,
  onContextMenu,
  hitStrokeWidth = 16,
}: ConnectionPathProps): ReactNode => {
  const path = buildConnectionPath(from, to);
  if (path === null) return null;
  return (
    <g data-connection-group={connection.id}>
      <a
        aria-label={label ?? `Connection ${connection.id}`}
        href={`#connection-${connection.id}`}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          onSelect?.();
        }}
        onContextMenu={(event) => {
          event.preventDefault();
          event.stopPropagation();
          onContextMenu?.(event);
        }}
        onKeyDown={(event) => activate(event, onSelect)}
      >
        <path
          d={path}
          data-canvas-no-pan="true"
          data-canvas-no-zoom="true"
          data-connection-id={connection.id}
          fill="none"
          stroke="transparent"
          strokeWidth={hitStrokeWidth}
          style={{ cursor: "pointer", pointerEvents: "stroke" }}
        />
      </a>
      <path
        d={path}
        fill="none"
        pointerEvents="none"
        stroke="currentColor"
        strokeOpacity={active ? 1 : 0.72}
        strokeWidth={active ? 3 : 2}
      />
    </g>
  );
};

type NodeLookup = ReadonlyMap<string, CanvasNodeGeometry>;

const findNode = (
  nodes: NodeLookup,
  nodeId: string,
): CanvasNodeGeometry | undefined => {
  return nodes.get(nodeId);
};

export type CanvasConnectionsProps = Readonly<{
  viewport: ViewportTransform;
  connections: readonly CanvasConnection[];
  nodes: NodeLookup;
  activeConnectionId?: string;
  onSelectConnection?: (connectionId: string) => void;
  onContextMenu?: (
    event: ReactMouseEvent<HTMLAnchorElement>,
    connection: CanvasConnection,
  ) => void;
  className?: string;
}>;

export const CanvasConnections = ({
  viewport,
  connections,
  nodes,
  activeConnectionId,
  onSelectConnection,
  onContextMenu,
  className,
}: CanvasConnectionsProps): ReactNode => (
  <svg
    aria-label="Canvas connections"
    className={className}
    data-canvas-connections="true"
    height="100%"
    style={{
      position: "absolute",
      inset: 0,
      overflow: "visible",
      pointerEvents: "none",
      zIndex: 0,
      ...viewportTransformStyle(viewport),
    }}
    width="100%"
  >
    <title>Canvas connections</title>
    {connections.map((connection) => {
      const from = findNode(nodes, connection.sourceNodeId);
      const to = findNode(nodes, connection.targetNodeId);
      if (from === undefined || to === undefined) return null;
      return (
        <ConnectionPath
          key={connection.id}
          active={activeConnectionId === connection.id}
          connection={connection}
          from={from}
          hitStrokeWidth={16 / viewport.k}
          onContextMenu={(event) => onContextMenu?.(event, connection)}
          onSelect={() => onSelectConnection?.(connection.id)}
          to={to}
        />
      );
    })}
  </svg>
);
