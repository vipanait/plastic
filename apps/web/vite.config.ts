import vue from '@vitejs/plugin-vue'
import { defineConfig, loadEnv } from 'vite'
import vuetify from 'vite-plugin-vuetify'

// Без этих значений сайт соберётся, но откроется пустой страницей.
const REQUIRED = ['VITE_SUPABASE_URL', 'VITE_SUPABASE_PUBLISHABLE_KEY']

export default defineConfig(({ command, mode }) => {
  if (command === 'build') {
    const env = loadEnv(mode, import.meta.dirname, 'VITE_')
    const missing = REQUIRED.filter((name) => !env[name])
    if (missing.length > 0) throw new Error(`Не заданы переменные окружения: ${missing.join(', ')}`)
  }
  return {
    plugins: [vue(), vuetify()],
    server: {
      // На Vercel то же самое делает vercel.json.
      proxy: { '/api': { target: 'http://127.0.0.1:3000', rewrite: (path) => path.replace(/^\/api/, '') } },
    },
  }
})
