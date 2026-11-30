import { createRouter, createWebHashHistory } from 'vue-router'
import Reviews from '../components/Reviews.vue'
import Overlay from '../components/Overlay.vue'

const routes = [
  { path: '/', component: Reviews },
  { path: '/overlay', component: Overlay, meta: { overlay: true } }
]
export default createRouter({
  // Hash history keeps routing working when Electron loads dist/index.html over file://.
  history: createWebHashHistory(),
  routes
})

