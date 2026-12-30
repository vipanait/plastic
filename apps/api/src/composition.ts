import { factoryToday } from '@plastic/domain'
import { createRemoteJWKSet } from 'jose'
import { addMember } from './application/access/add-member.ts'
import { changeLocale } from './application/access/change-locale.ts'
import { getCurrentMember } from './application/access/get-current-member.ts'
import { linkAccount } from './application/access/link-account.ts'
import { listMembers } from './application/access/list-members.ts'
import type { IdentityProvider, TokenVerifier } from './application/access/ports.ts'
import { updateMember } from './application/access/update-member.ts'
import { addProduct } from './application/production/add-product.ts'
import { dayHistory } from './application/production/day-history.ts'
import { getDay } from './application/production/get-day.ts'
import { listDays } from './application/production/list-days.ts'
import { listProducts } from './application/production/list-products.ts'
import { getDayReport, getReportDays, getReportDetails, getTotals } from './application/production/reports.ts'
import { getComparison } from './application/production/comparison.ts'
import { getChanges, getReview } from './application/production/review.ts'
import { getStock } from './application/production/stock.ts'
import { markStage } from './application/production/mark-stage.ts'
import { saveDay } from './application/production/save-day.ts'
import { addStockCount, changeStockCount, getStockCount } from './application/production/stock-counts.ts'
import { updateProduct } from './application/production/update-product.ts'
import type { Env } from './env.ts'
import { createSupabaseIdentity } from './infrastructure/auth/supabase-identity.ts'
import { createTokenVerifier } from './infrastructure/auth/token-verifier.ts'
import { createDb, createPing, type Db } from './infrastructure/db/client.ts'
import { createProductionUnitOfWork } from './infrastructure/db/production-unit-of-work.ts'
import { createUnitOfWork } from './infrastructure/db/unit-of-work.ts'
import { createApp } from './presentation/app.ts'
import type { Log } from './presentation/errors.ts'

/** Единственное место, которое знает обо всех слоях сразу. */
export function buildApp(parts: { db: Db; tokens: TokenVerifier; identity: IdentityProvider; today: () => string; log: Log }) {
  const uow = createUnitOfWork(parts.db)
  const production = createProductionUnitOfWork(parts.db)
  return createApp({
    tokens: parts.tokens,
    getCurrentMember: getCurrentMember(uow, linkAccount(uow, parts.identity)),
    listMembers: listMembers(uow),
    addMember: addMember(uow),
    updateMember: updateMember(uow),
    changeLocale: changeLocale(uow),
    listProducts: listProducts(production),
    addProduct: addProduct(production),
    updateProduct: updateProduct(production),
    listDays: listDays(production, parts.today),
    getDay: getDay(production, parts.today),
    saveDay: saveDay(production, parts.today),
    markStage: markStage(production, parts.today),
    dayHistory: dayHistory(production, parts.today),
    getStockCount: getStockCount(production, parts.today),
    addStockCount: addStockCount(production, parts.today),
    changeStockCount: changeStockCount(production),
    getDayReport: getDayReport(production, parts.today),
    getTotals: getTotals(production, parts.today),
    getReportDays: getReportDays(production, parts.today),
    getReportDetails: getReportDetails(production, parts.today),
    getComparison: getComparison(production, parts.today),
    getReview: getReview(production, parts.today),
    getChanges: getChanges(production, parts.today),
    getStock: getStock(production, parts.today),
    pingDb: createPing(parts.db),
    log: parts.log,
  })
}

export function composeFromEnv(env: Env) {
  const issuer = `${env.SUPABASE_URL}/auth/v1`
  return buildApp({
    db: createDb(env.DATABASE_URL),
    tokens: createTokenVerifier({ issuer, keys: createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks.json`)) }),
    identity: createSupabaseIdentity({ supabaseUrl: env.SUPABASE_URL, publishableKey: env.SUPABASE_PUBLISHABLE_KEY }),
    today: () => factoryToday(new Date(), env.FACTORY_TIME_ZONE),
    log: (entry) => console.error(JSON.stringify(entry)),
  })
}
