"use client";

import { useCallback, useSyncExternalStore } from "react";

const STORAGE_KEY = "grava-eu:sidebar-collapsed";
const listeners = new Set<() => void>();
function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}
function getCollapsed() {
  return typeof window !== "undefined" && window.localStorage.getItem(STORAGE_KEY) === "1";
}

/** Menu recolhido ou aberto (guardado no aparelho). */
export function useSidebarCollapsed() {
  const collapsed = useSyncExternalStore(subscribe, getCollapsed, () => false);
  const toggle = useCallback(() => {
    window.localStorage.setItem(STORAGE_KEY, getCollapsed() ? "0" : "1");
    listeners.forEach((l) => l());
  }, []);
  return { collapsed, toggle };
}
