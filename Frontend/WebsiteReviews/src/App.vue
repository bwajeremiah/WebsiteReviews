<script setup lang="ts">
import { computed, watchEffect } from 'vue'
import { useRoute } from 'vue-router'

const route = useRoute()
const isOverlayView = computed(() => route.path === '/overlay')

function toggleOverlay() {
  window.desktop?.toggleOverlay()
}

// The overlay window is transparent; strip the page background only there.
watchEffect(() => {
  document.documentElement.classList.toggle('overlay-mode', isOverlayView.value)
})
</script>

<template>
  <div>
    <nav v-if="!isOverlayView">
      <br />
      <button type="button" @click="toggleOverlay">Overlay</button>
    </nav>
    <RouterView />
  </div>
</template>
