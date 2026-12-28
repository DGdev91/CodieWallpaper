// Open windows on Linux: on Wayland, only the compositor knows them.
// The KWin script sends them here every second; elsewhere the list stays empty.
let windows = [], at = 0;
export function setWindows(list) { windows = Array.isArray(list) ? list : []; at = Date.now(); }
export const openWindows = () => (Date.now() - at < 5000 ? windows : []);
