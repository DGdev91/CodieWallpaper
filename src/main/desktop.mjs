// Places a window behind the desktop icons (WorkerW technique).
// Windows 10 / 11 < 24H2: WorkerW is a top-level window, sibling of the one that
// contains SHELLDLL_DefView. Windows 11 24H2+: WorkerW is a child of Progman,
// placed below SHELLDLL_DefView.
// HWNDs are handled as integers (intptr): simpler and without koffi pointer type
// conversions.
import koffi from 'koffi';

// Windows only: on Linux, stubs that are never called (see main.mjs).
const user32 = process.platform === 'win32' ? koffi.load('user32.dll') : { func: () => () => 0 };
const FindWindowW = user32.func('intptr __stdcall FindWindowW(str16 cls, str16 name)');
const FindWindowExW = user32.func('intptr __stdcall FindWindowExW(intptr parent, intptr after, str16 cls, str16 name)');
const SendMessageTimeoutW = user32.func('intptr __stdcall SendMessageTimeoutW(intptr h, uint32 msg, uintptr w, intptr l, uint32 flags, uint32 timeout, _Out_ uintptr *result)');
const SetParent = user32.func('intptr __stdcall SetParent(intptr child, intptr parent)');
const EnumWindowsProc = koffi.proto('bool __stdcall EnumWindowsProc(intptr h, intptr l)');
const EnumWindows = user32.func('bool __stdcall EnumWindows(EnumWindowsProc *cb, intptr l)');
const SetWindowPos = user32.func('bool __stdcall SetWindowPos(intptr h, intptr after, int x, int y, int cx, int cy, uint32 flags)');
const GetWindowLongPtrW = user32.func('intptr __stdcall GetWindowLongPtrW(intptr h, int idx)');
const SetWindowLongPtrW = user32.func('intptr __stdcall SetWindowLongPtrW(intptr h, int idx, intptr v)');
const SetWindowRgn = user32.func('int __stdcall SetWindowRgn(intptr h, intptr rgn, bool redraw)');
const GetAncestor = user32.func('intptr __stdcall GetAncestor(intptr h, uint32 flags)');
const GetDesktopWindow = user32.func('intptr __stdcall GetDesktopWindow()');
const IsWindow = user32.func('bool __stdcall IsWindow(intptr h)');
const IsWindowVisible = user32.func('bool __stdcall IsWindowVisible(intptr h)');
const SystemParametersInfoW = user32.func('bool __stdcall SystemParametersInfoW(uint32 a, uint32 p, _Out_ uint16 *buf, uint32 w)');

// Windows 11 rounds the corners of frameless windows: this is disabled
// (DWMWA_WINDOW_CORNER_PREFERENCE = 33, DWMWCP_DONOTROUND = 1).
let DwmSetWindowAttribute = null;
try {
  DwmSetWindowAttribute = koffi.load('dwmapi.dll').func('int32 __stdcall DwmSetWindowAttribute(intptr h, uint32 attr, _In_ uint32 *val, uint32 size)');
} catch { /* dwmapi missing: nothing to do */ }
function disableRoundedCorners(h) {
  try { DwmSetWindowAttribute?.(h, 33, [1], 4); } catch { /* Windows 10: unknown attribute, no effect */ }
}
// Once a child of the desktop, Chromium clips the window with a region with
// rounded corners: it is removed to keep a full-screen rectangle.
function clearWindowRegion(h) { SetWindowRgn(h, 0, true); }
// To be called again after showing: Chromium restores its region at show time.
export function squareCorners(win) { clearWindowRegion(hwndOf(win)); }

const GWL_STYLE = -16;
const WS_CHILD = 0x40000000n, WS_POPUP = 0x80000000n;
const SWP_NOZORDER = 0x4, SWP_NOACTIVATE = 0x10, SWP_SHOWWINDOW = 0x40;

const big = v => BigInt(v);
const hwndOf = win => {
  const buf = win.getNativeWindowHandle();
  return buf.length >= 8 ? buf.readBigUInt64LE(0) : BigInt(buf.readUInt32LE(0));
};

export function findWallpaperHost() {
  const progman = FindWindowW('Progman', null);
  if (!progman) return null;
  // Asks Explorer to create the WorkerW behind the icons.
  SendMessageTimeoutW(progman, 0x052C, 0xD, 0x1, 0, 1000, [0]);
  SendMessageTimeoutW(progman, 0x052C, 0, 0, 0, 1000, [0]);

  return currentHost(progman);
}

// Current host, without asking Explorer for anything.
function currentHost(progman) {
  // 24H2: child of Progman.
  const child = FindWindowExW(progman, 0, 'WorkerW', null);
  if (child) return { host: child, mode: 'progman-child' };

  let host = 0;
  const cb = koffi.register(h => {
    if (FindWindowExW(h, 0, 'SHELLDLL_DefView', null)) host = FindWindowExW(0, h, 'WorkerW', null);
    return true;
  }, koffi.pointer(EnumWindowsProc));
  try { EnumWindows(cb, 0); } finally { koffi.unregister(cb); }
  if (host) return { host, mode: 'workerw-sibling' };
  return { host: progman, mode: 'progman' };
}

function setChildStyle(h, child) {
  let style = big(GetWindowLongPtrW(h, GWL_STYLE)) & 0xFFFFFFFFn;
  style = child ? (style & ~WS_POPUP) | WS_CHILD : (style & ~WS_CHILD) | WS_POPUP;
  SetWindowLongPtrW(h, GWL_STYLE, style);
}

// bounds in physical pixels, relative to the top-left corner of the virtual screen.
const watched = new WeakSet();
export function attachToDesktop(win, bounds, found = findWallpaperHost()) {
  if (!found) throw new Error('Progman introuvable : Explorer ne tourne pas ?');
  const h = hwndOf(win);
  disableRoundedCorners(h);
  setChildStyle(h, true);
  if (!SetParent(h, found.host)) throw new Error('SetParent a échoué');
  if (bounds) SetWindowPos(h, 0, bounds.x, bounds.y, bounds.width, bounds.height, SWP_NOZORDER | SWP_NOACTIVATE | SWP_SHOWWINDOW);
  clearWindowRegion(h);
  // Chromium may restore its region after a resize: it is removed again.
  if (!watched.has(win)) { watched.add(win); win.on('resize', () => clearWindowRegion(h)); }
  return found.mode;
}

// State of the window on the desktop (see desktop-watch.mjs). Read only.
export function desktopStatus(win) {
  const progman = FindWindowW('Progman', null);
  const explorer = !!progman && !!(FindWindowExW(progman, 0, 'SHELLDLL_DefView', null) || currentHost(progman).mode === 'workerw-sibling');
  const h = win && !win.isDestroyed() ? hwndOf(win) : 0;
  if (!h || !IsWindow(h)) return { explorer, alive: false };
  const parent = GetAncestor(h, 1); // GA_PARENT; the desktop itself = not attached
  return {
    explorer, alive: true, parent: parent === GetDesktopWindow() ? 0 : parent,
    host: explorer ? currentHost(progman).host : 0, visible: IsWindowVisible(h),
  };
}

export function detachFromDesktop(win) {
  const h = hwndOf(win);
  SetParent(h, 0);
  setChildStyle(h, false);
}

export function moveInDesktop(win, b) {
  const h = hwndOf(win);
  SetWindowPos(h, 0, b.x, b.y, b.width, b.height, SWP_NOZORDER | SWP_NOACTIVATE);
  clearWindowRegion(h);
}

// Path of the current Windows wallpaper (SPI_GETDESKWALLPAPER).
export function currentWallpaperPath() {
  const buf = new Uint16Array(520);
  if (!SystemParametersInfoW(0x0073, buf.length, buf, 0)) return null;
  const end = buf.indexOf(0);
  return String.fromCharCode(...buf.subarray(0, end < 0 ? buf.length : end)) || null;
}
