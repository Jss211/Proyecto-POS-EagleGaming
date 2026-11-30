import { DEFAULT_SETTINGS, type StoreSettings } from "./settings-model"

const STORAGE_KEY = "eaglegaming-store-settings-v1"

export function loadStoreSettings(): StoreSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(DEFAULT_SETTINGS))
      return DEFAULT_SETTINGS
    }
    return JSON.parse(raw) as StoreSettings
  } catch {
    return DEFAULT_SETTINGS
  }
}

export function saveStoreSettings(settings: StoreSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings))
  } catch {
    // Memoria
  }
}
