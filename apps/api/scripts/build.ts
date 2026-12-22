import { mkdir, rm, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { build } from 'rolldown'

// Собираем API в один файл сами: `vercel build` оставляет в функции ссылки на исходники соседних пакетов,
// и на Vercel она падает при запуске. Формат вывода: https://vercel.com/docs/build-output-api
// Имя index, маршрут на «/» и поля конфигурации такие же, какие Vercel генерирует для Hono.
const output = fileURLToPath(new URL('../.vercel/output/', import.meta.url))
const func = `${output}functions/index.func/`

await rm(output, { recursive: true, force: true })
await mkdir(func, { recursive: true })
await build({
  input: fileURLToPath(new URL('../src/index.ts', import.meta.url)),
  platform: 'node',
  output: { file: `${func}index.mjs`, format: 'esm', sourcemap: true },
})
await writeFile(
  `${func}.vc-config.json`,
  JSON.stringify({
    runtime: 'nodejs24.x',
    handler: 'index.mjs',
    launcherType: 'Nodejs',
    shouldAddHelpers: true,
    shouldAddSourcemapSupport: true,
    architecture: 'arm64',
    regions: ['sin1'],
  }),
)
await writeFile(`${output}config.json`, JSON.stringify({ version: 3, routes: [{ src: '/(.*)', dest: '/' }] }))
