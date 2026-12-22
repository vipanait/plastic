// Правила зависимостей между слоями: спецификация, FND-5.
// composition.ts, index.ts и scripts/ собирают слои вместе, поэтому под правила не попадают.
const test = '\\.test\\.ts$'
const npm = (name) => `(^|node_modules/)${name}(/|$)`

module.exports = {
  forbidden: [
    {
      name: 'domain-is-pure',
      severity: 'error',
      from: { path: '^packages/domain/src', pathNot: test },
      to: { pathNot: ['^packages/domain/', npm('decimal\\.js')] },
    },
    {
      name: 'application-only-domain',
      severity: 'error',
      from: { path: '^apps/api/src/application', pathNot: test },
      to: { pathNot: ['^apps/api/src/application/', '^packages/domain/', npm('@plastic/domain')] },
    },
    {
      name: 'infrastructure-no-presentation',
      severity: 'error',
      from: { path: '^apps/api/src/infrastructure', pathNot: test },
      to: { path: '^apps/api/src/(presentation/|composition|index)' },
    },
    {
      name: 'presentation-no-infrastructure',
      severity: 'error',
      from: { path: '^apps/api/src/presentation', pathNot: test },
      to: {
        path: [
          '^apps/api/src/(infrastructure/|composition|index)',
          '^packages/domain/',
          npm('@plastic/domain'),
          npm('drizzle-orm'),
          npm('postgres'),
        ],
      },
    },
    {
      name: 'contracts-only-zod',
      severity: 'error',
      from: { path: '^packages/contracts/src', pathNot: test },
      to: { pathNot: ['^packages/contracts/', npm('zod')] },
    },
    {
      name: 'web-no-api',
      severity: 'error',
      from: { path: '^apps/web/src' },
      to: { path: ['^apps/api/', npm('@plastic/api')] },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    exclude: { path: '(^|/)(dist|\\.vercel)/' },
    tsPreCompilationDeps: true,
    enhancedResolveOptions: { exportsFields: ['exports'], conditionNames: ['import', 'types', 'default'] },
  },
}
