const { app, BrowserWindow, ipcMain, screen } = require('electron')
const path = require('node:path')

// Set by electron/dev.cjs once the Vite dev server is up.
const DEV_SERVER_URL = process.env.ELECTRON_START_URL

const preload = path.join(__dirname, 'preload.cjs')

let overlayWindow = null

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    webPreferences: {
      preload,
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  if (DEV_SERVER_URL) {
    win.loadURL(DEV_SERVER_URL)
  } else {
    win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'))
  }
}

// Transparent, borderless, always-on-top window that clicks pass through.
// It shows the Vue app at the /overlay route on whichever display the cursor is on.
function createOverlayWindow() {
  const { bounds } = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())

  overlayWindow = new BrowserWindow({
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    focusable: false,
    show: false,
    webPreferences: {
      preload,
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  overlayWindow.setAlwaysOnTop(true, 'screen-saver')
  overlayWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
  // Let mouse clicks reach the apps underneath.
  overlayWindow.setIgnoreMouseEvents(true, { forward: true })

  if (DEV_SERVER_URL) {
    overlayWindow.loadURL(`${DEV_SERVER_URL}/#/overlay`)
  } else {
    overlayWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'), {
      hash: '/overlay',
    })
  }

  overlayWindow.once('ready-to-show', () => overlayWindow?.showInactive())
  overlayWindow.on('closed', () => {
    overlayWindow = null
  })
}

function showOverlay() {
  if (!overlayWindow) {
    createOverlayWindow()
  } else {
    overlayWindow.showInactive()
  }
}

function hideOverlay() {
  if (overlayWindow) overlayWindow.hide()
}

function toggleOverlay() {
  if (overlayWindow?.isVisible()) {
    hideOverlay()
  } else {
    showOverlay()
  }
}

ipcMain.handle('overlay:show', showOverlay)
ipcMain.handle('overlay:hide', hideOverlay)
ipcMain.handle('overlay:toggle', toggleOverlay)

// The overlay is click-through by default; the renderer turns that off while
// the cursor is over the drag handle so the handle can receive pointer events.
ipcMain.on('overlay:set-ignore-mouse', (event, ignore) => {
  if (overlayWindow && event.sender === overlayWindow.webContents) {
    overlayWindow.setIgnoreMouseEvents(Boolean(ignore), { forward: true })
  }
})

app.whenReady().then(() => {
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
