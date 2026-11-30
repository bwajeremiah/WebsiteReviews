import { createRouter, createWebHistory } from 'vue-router'
import Reviews from '../components/Reviews.vue'
import Overlay from '../components/Overlay.vue'

const routes = [
  { path: '/', component: Reviews },
  { path: '/overlay', component: Overlay }
]

const router = createRouter({
  history: createWebHistory(),
  routes
})

export default router
