import '@fontsource/roboto/latin-400.css'
import '@fontsource/roboto/latin-500.css'
import '@fontsource/roboto/latin-700.css'
import { createApp } from 'vue'
import { createWebHistory } from 'vue-router'
import { createAuth } from '../shared/supabase.ts'
import App from './App.vue'
import { createSite } from './site.ts'
import './main.css'

const { plugins } = createSite({
  auth: createAuth(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY),
  history: createWebHistory(),
  browserLanguages: navigator.languages,
})
const app = createApp(App)
for (const plugin of plugins) app.use(plugin)
app.mount('#app')
