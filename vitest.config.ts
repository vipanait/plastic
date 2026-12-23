import { defineConfig } from 'vitest/config'

const ignored = ['**/node_modules/**', '**/dist/**', '**/.vercel/**']

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'unit',
          include: ['tooling/**/*.test.ts', 'packages/**/*.test.ts', 'apps/api/**/*.test.ts'],
          exclude: [...ignored, '**/*.db.test.ts'],
          // Проверка слоёв запускает отдельную программу, на загруженной машине это дольше обычных 5 секунд.
          testTimeout: 30_000,
        },
      },
      'apps/web/vitest.config.ts',
      {
        // Все файлы работают с одной локальной базой, поэтому идут по очереди.
        test: {
          name: 'db',
          include: ['apps/api/**/*.db.test.ts'],
          exclude: ignored,
          fileParallelism: false,
          // Тесты команд запускают отдельную программу по нескольку раз, в GitHub Actions это дольше обычных 5 секунд.
          testTimeout: 30_000,
        },
      },
    ],
  },
})
