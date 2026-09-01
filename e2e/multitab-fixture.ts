import { createCanvasLeader } from "../apps/web/src/cache/leadership";

const tabId = new URLSearchParams(window.location.search).get("tab") ?? "tab-a";
const leader = createCanvasLeader({
  canvasId: "browser-canvas",
  tabId,
  leaseMs: 100,
  heartbeatMs: 20,
  claimWindowMs: 5,
});
const status = document.querySelector<HTMLElement>(
  "[data-testid='leader-status']",
);
const connection = document.querySelector<HTMLElement>(
  "[data-testid='connection-status']",
);

const render = (): void => {
  if (status === null || connection === null) return;
  status.textContent = leader.isLeader() ? "leader" : "follower";
  status.dataset.leader = String(leader.isLeader());
  connection.textContent = leader.connectionAllowed() ? "open" : "closed";
};

await leader.acquire();
render();
const timer = window.setInterval(render, 20);
window.addEventListener("beforeunload", () => {
  window.clearInterval(timer);
  leader.close();
});
