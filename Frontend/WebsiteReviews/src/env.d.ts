/// <reference types="vite/client" />

interface Window {
  desktop?: {
    showOverlay: () => Promise<void>
    hideOverlay: () => Promise<void>
    toggleOverlay: () => Promise<void>
    setIgnoreMouseEvents: (ignore: boolean) => void
  }
}

declare module '*.vue' {
  import type { DefineComponent } from 'vue'
  const component: DefineComponent<{}, {}, any>
  export default component
}
