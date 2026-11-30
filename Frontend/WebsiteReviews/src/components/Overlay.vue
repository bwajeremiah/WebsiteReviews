<script setup lang="ts">
</script>

<template>
  <div class="overlay-root">
    <p class="overlay-note">This is the overlay content.
    </p>
  </div>
</template>

<style scoped>
.overlay-root {
  position: fixed;
  inset: 0;
  pointer-events: none;
  display: flex;
  align-items: flex-start;
  justify-content: center;
  font-family: var(--sans);
}

.overlay-note {
  margin-top: 24px;
  padding: 8px 16px;
  border-radius: 999px;
  background: rgba(0, 0, 0, 0.55);
  color: #fff;
  font-size: 15px;
}
</style>
