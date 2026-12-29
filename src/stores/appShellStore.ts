import { create } from 'zustand'

import type { Mode, View } from '../features/build/buildTypes'

type AppShellState = {
  view: View
  mode: Mode
  settingsOpen: boolean
  setView: (view: View) => void
  setMode: (mode: Mode) => void
  setSettingsOpen: (open: boolean) => void
}

export const useAppShellStore = create<AppShellState>((set) => ({
  view: 'home',
  mode: 'build',
  settingsOpen: false,
  setView: (view) => set({ view }),
  setMode: (mode) => set({ mode }),
  setSettingsOpen: (settingsOpen) => set({ settingsOpen }),
}))
