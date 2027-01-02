// Components used by the shell and every studio route, grouped behind one dynamic
// import so Turbopack emits a single chunk group for them.
import '@material/web/button/filled-button.js';
import '@material/web/button/filled-tonal-button.js';
import '@material/web/button/outlined-button.js';
import '@material/web/button/text-button.js';
import '@material/web/divider/divider.js';
import '@material/web/focus/md-focus-ring.js';
import '@material/web/icon/icon.js';
import '@material/web/iconbutton/icon-button.js';
import '@material/web/progress/circular-progress.js';
import '@material/web/ripple/ripple.js';

// Feature groups are imported from here, not from the loader, so their async chunk
// groups have this chunk as parent. Turbopack then treats Lit and the shared
// Material base classes as already loaded instead of bundling a copy per group.
export const loadDialog = () => import('./dialog');
export const loadLinearProgress = () => import('./linear-progress');
export const loadTabs = () => import('./tabs');
export const loadInputs = () => import('./inputs');
export const loadChips = () => import('./chips');
export const loadMenu = () => import('./menu');
