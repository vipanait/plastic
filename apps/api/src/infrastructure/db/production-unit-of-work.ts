import type { ProductionUnitOfWork } from '../../application/production/ports.ts'
import { writeAudit } from './audit-log.ts'
import type { Db } from './client.ts'
import { createCountRepository } from './count-repository.ts'
import { createDayRepository } from './day-repository.ts'
import { createProductRepository } from './product-repository.ts'
import { createReportRepository } from './report-repository.ts'

export const createProductionUnitOfWork = (db: Db): ProductionUnitOfWork => ({
  run: (work) =>
    db.transaction((tx) =>
      work({
        products: createProductRepository(tx), days: createDayRepository(tx), counts: createCountRepository(tx),
        reports: createReportRepository(tx),
        audit: { record: (entry) => writeAudit(tx, entry) },
      })),
})
