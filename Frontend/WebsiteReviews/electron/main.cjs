const { app, BrowserWindow, ipcMain, screen } = require('electron')
const path = require('node:path')
const fs = require('node:fs')
const http = require('node:http')
const crypto = require('node:crypto')

// Set by electron/dev.cjs once the Vite dev server is up.
const DEV_SERVER_URL = process.env.ELECTRON_START_URL

const preload = path.join(__dirname, 'preload.cjs')

// --- Local receiver: Tampermonkey -> Electron -> hosted backend ------------
// The userscript posts to http://127.0.0.1:<LOCAL_PORT>/receive; we add this
// install's identity (v_uuid) and forward to the backend's /receive.
const LOCAL_PORT = Number(process.env.WEBREVIEWS_LOCAL_PORT) || 8787
const BACKEND = process.env.WEBREVIEWS_BACKEND || 'http://127.0.0.1:8000'

// This install's identity. Prefer an explicit override, otherwise generate one
// on first run and persist it so the overlay and the backend stay in sync.
let V_UUID = process.env.WEBREVIEWS_V_UUID || ''

let overlayWindow = null

function loadOrCreateVUuid() {
  const file = path.join(app.getPath('userData'), 'identity.json')

  try {
    const existing = JSON.parse(fs.readFileSync(file, 'utf8'))
    if (typeof existing?.v_uuid === 'string' && existing.v_uuid) {
      return existing.v_uuid
    }
  } catch {
    // Missing or unreadable file: fall through and create a new id.
  }

  const v_uuid = crypto.randomUUID()

  try {
    fs.writeFileSync(file, JSON.stringify({ v_uuid }, null, 2))
  } catch (err) {
    console.error('Could not persist v_uuid:', err)
  }

  return v_uuid
}

function readBody(req, limit = 10_000) {
  return new Promise((resolve, reject) => {
    let raw = ''
    req.on('data', (chunk) => {
      raw += chunk
      if (raw.length > limit) {
        reject(new Error('body too large'))
        req.destroy()
      }
    })
    req.on('end', () => resolve(raw))
    req.on('error', reject)
  })
}

function sendJson(res, code, body) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify(body))
}

const receiver = http.createServer(async (req, res) => {
  if (req.method !== 'POST' || req.url !== '/receive') {
    res.writeHead(404).end()
    return
  }

  try {
    const raw = await readBody(req)
    const data = JSON.parse(raw)

    if (!data || typeof data !== 'object' || typeof data.domain !== 'string' || !data.domain) {
      sendJson(res, 400, { status: 'error', message: 'No JSON data received' })
      return
    }

    console.log('Received data:', data)

    if (!V_UUID) {
      console.error('No v_uuid available; cannot forward to backend')
    } else {
      // Fire-and-forget forward with this install's identity.
      fetch(`${BACKEND}/receive`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ domain: data.domain, v_uuid: V_UUID }),
      }).catch((err) => console.error('Forward to backend failed:', err))
    }

    // Return 2xx immediately so the userscript doesn't retry while the
    // backend is momentarily unavailable.
    sendJson(res, 200, {
      status: 'success',
      message: 'Data received successfully',
      received: data,
    })
  } catch (e) {
    sendJson(res, 500, { status: 'error', message: String(e) })
  }
})

receiver.on('error', (err) => {
  console.error(`Local receiver failed on port ${LOCAL_PORT}:`, err.message)
})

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

// The renderer asks for the identity so it can subscribe to its own stream.
ipcMain.handle('identity:get', () => ({ v_uuid: V_UUID }))

// The overlay is click-through by default; the renderer turns that off while
// the cursor is over the drag handle so the handle can receive pointer events.
ipcMain.on('overlay:set-ignore-mouse', (event, ignore) => {
  if (overlayWindow && event.sender === overlayWindow.webContents) {
    overlayWindow.setIgnoreMouseEvents(Boolean(ignore), { forward: true })
  }
})

app.whenReady().then(() => {
  if (!V_UUID) {
    V_UUID = loadOrCreateVUuid()
    console.log('Using v_uuid:', V_UUID)
  }

  receiver.listen(LOCAL_PORT, '127.0.0.1', () => {
    console.log(`Local receiver on http://127.0.0.1:${LOCAL_PORT}/receive`)
  })

  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('will-quit', () => {
  receiver.close()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
