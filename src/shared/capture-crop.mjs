// Cropping of a screen capture to the window of a game (pure computation, tested: test/game-capture.test.mjs).

// Part of the window `rect` (physical pixels of the virtual screen) visible on a
// screen of origin `origin` and size `full` (physical pixels), and capture size to
// request so that this part is at most `maxSide` pixels on a side. Pure function (tested).
export function cropPlan(rect, origin, full, maxSide = 1600) {
  const left = Math.max(rect.x - origin.x, 0);
  const top = Math.max(rect.y - origin.y, 0);
  const right = Math.min(rect.x - origin.x + rect.width, full.width);
  const bottom = Math.min(rect.y - origin.y + rect.height, full.height);
  const w = right - left, h = bottom - top;
  if (w < 16 || h < 16) return null;
  const k = Math.min(1, maxSide / Math.max(w, h));
  return { left, top, width: w, height: h, request: { width: Math.max(1, Math.round(full.width * k)), height: Math.max(1, Math.round(full.height * k)) } };
}
// Crop rectangle in a screen capture received at size `got`.
export function scaleCrop(plan, full, got) {
  const k = got.width / full.width;
  const x = Math.min(got.width - 1, Math.floor(plan.left * k)), y = Math.min(got.height - 1, Math.floor(plan.top * k));
  return { x, y, width: Math.max(1, Math.min(Math.round(plan.width * k), got.width - x)), height: Math.max(1, Math.min(Math.round(plan.height * k), got.height - y)) };
}
