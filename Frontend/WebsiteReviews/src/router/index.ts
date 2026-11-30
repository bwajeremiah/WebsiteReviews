import { createRouter, createWebHistory } from 'vue-router'
import Reviews from '../components/Reviews.vue'

const routes = [
  { path: '/', component: Reviews }
]

const router = createRouter({
  history: createWebHistory(),
  routes
})

export default router
