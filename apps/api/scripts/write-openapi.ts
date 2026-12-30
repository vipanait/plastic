import { writeFile } from 'node:fs/promises'
import { createApp, openApiDocument } from '../src/presentation/app.ts'

// Для описания нужны только маршруты, обработчики не вызываются.
const unused = () => Promise.reject(new Error('Недоступно при генерации описания'))
const app = createApp({
  tokens: { verify: unused }, getCurrentMember: unused, listMembers: unused, addMember: unused, updateMember: unused, changeLocale: unused,
  listProducts: unused, addProduct: unused, updateProduct: unused, listDays: unused, getDay: unused, saveDay: unused, markStage: unused, dayHistory: unused,
  getStockCount: unused, addStockCount: unused, changeStockCount: unused,
  getDayReport: unused, getTotals: unused, getReportDays: unused, getReportDetails: unused, getComparison: unused, getReview: unused, getChanges: unused, getStock: unused,
  pingDb: unused, log: () => {},
})
await writeFile(new URL('../openapi.json', import.meta.url), `${JSON.stringify(openApiDocument(app), null, 2)}\n`)
