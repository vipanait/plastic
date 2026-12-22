import { composeFromEnv } from './composition.ts'
import { readEnv } from './env.ts'

export default composeFromEnv(readEnv(process.env))
