import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  CanvasConnections,
  type CanvasNodeGeometry,
  CanvasViewport,
} from "../packages/canvas-renderer/src/index";

const nodes = new Map<string, CanvasNodeGeometry>([
  [
    "source",
    { position: { x: 80, y: 140 }, size: { width: 180, height: 100 } },
  ],
  [
    "target",
    { position: { x: 440, y: 280 }, size: { width: 180, height: 100 } },
  ],
]);

const connections = [
  { id: "edge-1", sourceNodeId: "source", targetNodeId: "target" },
] as const;

const EditableNode = (): React.ReactElement => {
  const elementRef = useRef<HTMLDivElement | null>(null);
  const mountCount = useRef(0);
  useEffect(() => {
    mountCount.current += 1;
    elementRef.current?.setAttribute(
      "data-mount-count",
      String(mountCount.current),
    );
  }, []);
  return (
    <div
      ref={elementRef}
      data-node-id="source"
      style={{
        position: "absolute",
        left: 80,
        top: 140,
        width: 180,
        height: 100,
        padding: 16,
        background: "white",
        border: "1px solid #dedbd7",
      }}
    >
      <label>
        Editable DOM
        <input
          aria-label="Editable node"
          data-editable-node
          defaultValue="keep me"
        />
      </label>
    </div>
  );
};

const PluginNode = (): React.ReactElement => (
  <div
    data-node-id="target"
    data-plugin-node="true"
    style={{
      position: "absolute",
      left: 440,
      top: 280,
      width: 180,
      height: 100,
      padding: 16,
      background: "#f4f7fb",
      border: "1px solid #b8c6d9",
    }}
  >
    Plugin content
  </div>
);

const ViewportFixture = (): React.ReactElement => {
  const [viewport, setViewport] = useState({ x: 24, y: 18, k: 1 });
  const [selectedConnection, setSelectedConnection] = useState("");
  return (
    <main style={{ width: "100vw", height: "100vh", margin: 0 }}>
      <p data-testid="selection-status">{selectedConnection}</p>
      <CanvasViewport
        className="fixture-viewport"
        onViewportChange={setViewport}
        tool="pan"
        viewport={viewport}
        connectionLayer={
          <CanvasConnections
            connections={connections}
            nodes={nodes}
            onSelectConnection={setSelectedConnection}
            viewport={viewport}
          />
        }
      >
        <EditableNode />
        <PluginNode />
      </CanvasViewport>
    </main>
  );
};

const root = document.querySelector("#root");
if (root === null) throw new Error("viewport fixture root is missing");
createRoot(root).render(<ViewportFixture />);
