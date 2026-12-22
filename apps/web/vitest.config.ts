import viteConfig from './vite.config.ts'

export default {
  ...viteConfig({ command: 'serve', mode: 'test' }),
  test: {
    name: 'web',
    environment: 'jsdom',
    include: ['src/**/*.test.ts'],
    setupFiles: ['test/setup.ts'],
    // Vuetify импортирует .css, Node сам такие файлы не читает.
    server: { deps: { inline: ['vuetify'] } },
  },
}
