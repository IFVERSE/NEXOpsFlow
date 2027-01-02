'use client';

import { useEffect } from 'react';

// All Material components load through the core barrel. Importing each component
// separately made Turbopack emit an async chunk group per component and duplicate
// the Lit runtime and shared Material styles into each of them.
type MaterialCore = typeof import('./material/core');

let corePromise: Promise<MaterialCore> | undefined;
let dialogPromise: Promise<unknown> | undefined;
let linearProgressPromise: Promise<unknown> | undefined;
let tabsPromise: Promise<unknown> | undefined;
let inputsPromise: Promise<unknown> | undefined;
let chipsPromise: Promise<unknown> | undefined;
let menuPromise: Promise<unknown> | undefined;

export function loadMaterialCore() {
  return corePromise ??= import('./material/core');
}

export function loadMaterialDialog() {
  return dialogPromise ??= loadMaterialCore().then((core) => core.loadDialog());
}

export function loadMaterialOverview() {
  return linearProgressPromise ??= loadMaterialCore().then((core) => core.loadLinearProgress());
}

export function loadMaterialTour() {
  return Promise.all([loadMaterialDialog(), loadMaterialOverview()]);
}

export function loadMaterialTabs() {
  return tabsPromise ??= loadMaterialCore().then((core) => core.loadTabs());
}

export function loadMaterialInputs() {
  return inputsPromise ??= loadMaterialCore().then((core) => core.loadInputs());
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
    chipsPromise ??= loadMaterialCore().then((core) => core.loadChips()),
    loadMaterialDialog(),
  ]);
}

export function loadMaterialTaskDetail() {
  return loadMaterialInputs();
}

export function loadMaterialMenu() {
  return menuPromise ??= loadMaterialCore().then((core) => core.loadMenu());
}

export function loadMaterialWorkspace() {
  return Promise.all([loadMaterialTasks(), loadMaterialMenu()]);
}

export function MaterialWebLoader() {
  useEffect(() => {
    void loadMaterialCore();
  }, []);

  return null;
}
