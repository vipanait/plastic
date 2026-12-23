import type { ProductionUnitOfWork } from '../../application/production/ports.ts'
import { writeAudit } from './audit-log.ts'
import type { Db, Tx } from './client.ts'
import { createCountRepository } from './count-repository.ts'
import { createDayRepository } from './day-repository.ts'
import { createProductRepository } from './product-repository.ts'
import { createReportRepository } from './report-repository.ts'

const parts = (tx: Tx): Parameters<Parameters<ProductionUnitOfWork['run']>[0]>[0] => ({
  products: createProductRepository(tx), days: createDayRepository(tx), counts: createCountRepository(tx), reports: createReportRepository(tx),
  audit: { record: (entry) => writeAudit(tx, entry) },
})

export const createProductionUnitOfWork = (db: Db): ProductionUnitOfWork => ({
  run: (work) => db.transaction((tx) => work(parts(tx))),
  read: (work) => db.transaction((tx) => work(parts(tx)), { isolationLevel: 'repeatable read', accessMode: 'read only' }),
})
