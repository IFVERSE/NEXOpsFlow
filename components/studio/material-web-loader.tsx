'use client';

import { useEffect } from 'react';

let tabsPromise: ReturnType<typeof Promise.all> | undefined;
let inputsPromise: ReturnType<typeof Promise.all> | undefined;
let dialogPromise: Promise<unknown> | undefined;
let linearProgressPromise: Promise<unknown> | undefined;

export function loadMaterialDialog() {
  return dialogPromise ??= import('@material/web/dialog/dialog.js');
}

export function loadMaterialOverview() {
  return linearProgressPromise ??= import('@material/web/progress/linear-progress.js');
}

export function loadMaterialTour() {
  return Promise.all([loadMaterialDialog(), loadMaterialOverview()]);
}

export function loadMaterialTabs() {
  return tabsPromise ??= Promise.all([
    import('@material/web/tabs/primary-tab.js'),
    import('@material/web/tabs/tabs.js'),
  ]);
}

export function loadMaterialInputs() {
  return inputsPromise ??= Promise.all([
    import('@material/web/select/outlined-select.js'),
    import('@material/web/select/select-option.js'),
    import('@material/web/textfield/outlined-text-field.js'),
  ]);
}

export function loadMaterialRequests() {
  return Promise.all([
    loadMaterialTabs(),
    loadMaterialInputs(),
    loadMaterialOverview(),
  ]);
}

export function loadMaterialTasks() {
  return Promise.all([
    loadMaterialRequests(),
    import('@material/web/chips/chip-set.js'),
    import('@material/web/chips/filter-chip.js'),
    loadMaterialDialog(),
  ]);
}

export function loadMaterialTaskDetail() {
  return loadMaterialInputs();
}

export function loadMaterialWorkspace() {
  return Promise.all([
    loadMaterialTasks(),
    import('@material/web/menu/menu.js'),
    import('@material/web/menu/menu-item.js'),
  ]);
}

export function loadMaterialMenu() {
  return Promise.all([
    import('@material/web/menu/menu.js'),
    import('@material/web/menu/menu-item.js'),
  ]);
}


export function MaterialWebLoader() {
  useEffect(() => {
    void Promise.all([
      import('@material/web/button/filled-button.js'),
      import('@material/web/button/filled-tonal-button.js'),
      import('@material/web/button/outlined-button.js'),
      import('@material/web/button/text-button.js'),
      import('@material/web/divider/divider.js'),
      import('@material/web/focus/md-focus-ring.js'),
      import('@material/web/icon/icon.js'),
      import('@material/web/iconbutton/icon-button.js'),
      import('@material/web/progress/circular-progress.js'),
      import('@material/web/ripple/ripple.js'),
    ]);
  }, []);

  return null;
}
