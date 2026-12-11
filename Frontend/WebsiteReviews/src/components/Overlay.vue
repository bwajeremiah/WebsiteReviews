
<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import StarRatingModule from 'vue-star-rating'

const StarRating = (StarRatingModule as any).default ?? StarRatingModule

const currentUrl = ref<string | null>(null)
const averageRating = ref<number | null>(null)
const position = ref({ x: 0, y: 24 })
const dragging = ref(false)
const overlay = ref<HTMLElement | null>(null)

let dragOffset = { x: 0, y: 0 }
let lastPointer = { x: 0, y: 0 }
let socket: WebSocket | null = null
let reconnectTimer: number | undefined
let closedByUs = false
let vUuid: string | null = null

// Receive domain and rating from the backend
function grabUrl(payload: unknown) {
  if (!payload || typeof payload !== 'object') return

  const data = payload as {
    domain?: unknown
    hostname?: unknown
    url?: unknown
    averageRating?: unknown
  }

  const site =
    typeof data.domain === 'string' ? data.domain :
    typeof data.hostname === 'string' ? data.hostname :
    typeof data.url === 'string' ? data.url : null

  if (!site) return

  currentUrl.value = site

  // Reset on every payload so one site's rating never carries over to another.
  averageRating.value =
    typeof data.averageRating === 'number' && Number.isFinite(data.averageRating)
      ? data.averageRating
      : null
}

// The overlay subscribes to its own stream using the install's v_uuid.
async function getVUuid(): Promise<string | null> {
  if (vUuid) return vUuid

  try {
    const identity = await window.desktop?.getIdentity?.()
    vUuid = identity?.v_uuid ?? null
  } catch {
    vUuid = null
  }

  return vUuid
}

// WebSocket
async function connect() {
  if (closedByUs) return

  const id = await getVUuid()
  if (closedByUs) return

  if (!id) {
    // No identity yet (e.g. running outside Electron) - retry shortly.
    console.error('No v_uuid available for the overlay')
    reconnectTimer = window.setTimeout(connect, 1000)
    return
  }

  socket = new WebSocket(
    `ws://127.0.0.1:8000/ws?v_uuid=${encodeURIComponent(id)}`
  )

  socket.onmessage = (event) => {
    try {
      grabUrl(JSON.parse(event.data))
    } catch {
      console.error('Invalid message')
    }
  }

  socket.onclose = () => {
    socket = null
    if (!closedByUs) {
      reconnectTimer = window.setTimeout(connect, 1000)
    }
  }
}

// Center at top
function centerOverlay() {
  if (!overlay.value) return

  position.value.x =
    (window.innerWidth - overlay.value.offsetWidth) / 2
}

// The overlay window is click-through by default. Turn that off only while
// the cursor is over the handle so the handle can be clicked and dragged.
let ignoringMouse = true

function setClickThrough(ignore: boolean) {
  if (ignore === ignoringMouse) return
  ignoringMouse = ignore
  window.desktop?.setIgnoreMouseEvents(ignore)
}

function onHandleEnter() {
  setClickThrough(false)
}

function onHandleLeave() {
  if (!dragging.value) setClickThrough(true)
}

// Safety net: forwarded mousemove events let us hit-test the handle even while
// the window is ignoring mouse input.
function onMouseMove(event: MouseEvent) {
  if (dragging.value) return
  const el = document.elementFromPoint(event.clientX, event.clientY)
  setClickThrough(!el?.closest('.drag-handle'))
}

// Drag handle
function startDrag(event: PointerEvent) {
  if (event.button !== 0) return

  event.preventDefault()
  event.stopPropagation()

  setClickThrough(false)
  dragging.value = true
  lastPointer = { x: event.clientX, y: event.clientY }

  dragOffset = {
    x: event.clientX - position.value.x,
    y: event.clientY - position.value.y
  }

  window.addEventListener('pointermove', onDrag)
  window.addEventListener('pointerup', stopDrag)
  window.addEventListener('pointercancel', stopDrag)
}

function onDrag(event: PointerEvent) {
  if (!dragging.value || !overlay.value) return

  lastPointer = { x: event.clientX, y: event.clientY }

  const width = overlay.value.offsetWidth
  const height = overlay.value.offsetHeight

  position.value = {
    x: Math.max(0, Math.min(
      window.innerWidth - width,
      event.clientX - dragOffset.x
    )),
    y: Math.max(0, Math.min(
      window.innerHeight - height,
      event.clientY - dragOffset.y
    ))
  }
}

function stopDrag() {
  dragging.value = false

  window.removeEventListener('pointermove', onDrag)
  window.removeEventListener('pointerup', stopDrag)
  window.removeEventListener('pointercancel', stopDrag)

  // If the drag ended away from the handle, go back to click-through.
  const underPointer = document.elementFromPoint(lastPointer.x, lastPointer.y)
  if (!underPointer?.closest('.drag-handle')) {
    setClickThrough(true)
  }
}

onMounted(() => {
  setClickThrough(true)
  connect()
  requestAnimationFrame(centerOverlay)
  window.addEventListener('resize', centerOverlay)
  window.addEventListener('mousemove', onMouseMove)
})

onBeforeUnmount(() => {
  closedByUs = true
  window.clearTimeout(reconnectTimer)
  window.removeEventListener('resize', centerOverlay)
  window.removeEventListener('mousemove', onMouseMove)
  socket?.close()
  stopDrag()
  setClickThrough(true)
})
</script>

<template>
  <Teleport to="body">
    <div
      ref="overlay"
      class="overlay-root"
      :class="{ dragging }"
      :style="{
        left: position.x + 'px',
        top: position.y + 'px'
      }"
    >
      <button
        class="drag-handle"
        title="Drag overlay"
        @pointerdown="startDrag"
        @mouseenter="onHandleEnter"
        @mouseleave="onHandleLeave"
        @click.stop
      >
        <svg viewBox="0 0 24 24" width="20" height="20"
          fill="none" stroke="currentColor"
          stroke-width="2.5" stroke-linecap="round">
          <path d="M12 3v18M7 8l5-5 5 5M7 16l5 5 5-5"/>
        </svg>
      </button>

      <p class="overlay-note">
        <span class="overlay-site">
          {{ currentUrl ?? 'Waiting for a site…' }}
        </span>

        <template v-if="currentUrl">
          <template v-if="averageRating !== null">
            <star-rating
              :rating="averageRating"
              :read-only="true"
              :max-rating="5"
              :increment="0.5"
              :show-rating="false"
              :star-size="16"
            />
            <span class="overlay-rating-value">
              {{ averageRating.toFixed(1) }}
            </span>
          </template>

          <span v-else class="overlay-rating-value overlay-rating-empty">
            No ratings yet
          </span>
        </template>
      </p>
    </div>
  </Teleport>
</template>

<style>
.overlay-root {
  position: fixed !important;
  z-index: 2147483647 !important;

  display: flex;
  align-items: center;
  gap: 8px;

  width: max-content;
  max-width: calc(100vw - 24px);

  pointer-events: none !important;
  user-select: none;
}

.drag-handle {
  pointer-events: auto !important;

  display: flex;
  align-items: center;
  justify-content: center;

  width: 38px;
  height: 38px;
  flex-shrink: 0;

  padding: 0;
  border: none;
  border-radius: 10px;

  background: rgba(0, 0, 0, 0.9);
  color: white;

  cursor: grab;
  touch-action: none;
}

.drag-handle:active {
  cursor: grabbing;
  background: #333;
}

.overlay-note {
  pointer-events: none !important;

  display: flex;
  align-items: center;
  gap: 10px;

  margin: 0;
  padding: 9px 18px;

  border-radius: 999px;
  background: rgba(0, 0, 0, 0.8);
  color: white;

  font-size: 15px;
  font-family: Arial, sans-serif;
  white-space: nowrap;
}

.overlay-rating-value {
  color: rgba(255, 255, 255, 0.85);
  font-size: 14px;
}

.overlay-rating-empty {
  color: rgba(255, 255, 255, 0.6);
  font-style: italic;
}
</style>
