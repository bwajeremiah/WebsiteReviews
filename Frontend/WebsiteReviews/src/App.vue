<script setup lang="ts">
import Reviews from './components/Reviews.vue'
</script>

<template>
  <Reviews />
    <nav>
    <RouterLink to="/">Home</RouterLink>
    <RouterLink to="/about">About</RouterLink>
  </nav>

  <RouterView />
</template>
