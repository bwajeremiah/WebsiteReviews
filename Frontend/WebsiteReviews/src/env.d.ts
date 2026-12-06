/// <reference types="vite/client" />

interface Window {
  desktop?: {
    showOverlay: () => Promise<void>
    hideOverlay: () => Promise<void>
    toggleOverlay: () => Promise<void>
    getIdentity: () => Promise<{ v_uuid: string }>
    setIgnoreMouseEvents: (ignore: boolean) => void
  }
}

declare module '*.vue' {
  import type { DefineComponent } from 'vue'
  const component: DefineComponent<{}, {}, any>
  export default component
}
