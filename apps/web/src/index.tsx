import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { CanvasRoute } from "./features/canvas/canvas-route";
import { SetupRoute } from "./setup";
import "./styles.css";

const root = document.querySelector("#root");
if (root === null) throw new Error("web root is missing");
createRoot(root).render(
  <StrictMode>
    window.location.pathname === "/canvas" ? <CanvasRoute /> : <SetupRoute />
  </StrictMode>,
);
