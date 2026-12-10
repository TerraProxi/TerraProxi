/**
 * Vérifie que chaque photo Unsplash référencée par les données de démo répond encore en HTTP 200.
 * Unsplash retire parfois des photos : une URL morte donne une vignette vide après un seed.
 *
 *   pnpm --filter @terraproxi/api db:check-images
 */
import * as seedData from './seed-data'

const UNSPLASH_PREFIX = 'https://images.unsplash.com/'
const REQUEST_TIMEOUT_MS = 15_000
const MAX_PARALLEL_REQUESTS = 8
const HTTP_OK = 200
const HTTP_METHOD_NOT_ALLOWED = 405

interface ImageReference {
  url: string
  usedBy: string
}

interface ImageCheck extends ImageReference {
  status: number | string
}

function describeRecord(record: Record<string, unknown>): string {
  const label = record.name ?? record.company_name ?? record.email
  return `${String(record.id ?? '?')} (${String(label ?? 'sans nom')})`
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function collectImageReferences(): ImageReference[] {
  const references: ImageReference[] = []
  for (const exported of Object.values(seedData)) {
    if (!Array.isArray(exported)) continue
    for (const record of exported as unknown[]) {
      if (!isRecord(record)) continue
      for (const [field, value] of Object.entries(record)) {
        if (typeof value !== 'string' || !value.startsWith(UNSPLASH_PREFIX)) continue
        references.push({ url: value, usedBy: `${describeRecord(record)}.${field}` })
      }
    }
  }
  return references
}

async function requestStatus(url: string, method: 'HEAD' | 'GET'): Promise<number> {
  const response = await fetch(url, { method, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) })
  await response.body?.cancel()
  return response.status
}

async function checkUrl(url: string): Promise<number | string> {
  try {
    const status = await requestStatus(url, 'HEAD')
    return status === HTTP_METHOD_NOT_ALLOWED ? await requestStatus(url, 'GET') : status
  } catch (err) {
    return err instanceof Error ? err.message : String(err)
  }
}

async function checkAll(urls: string[]): Promise<Map<string, number | string>> {
  const statuses = new Map<string, number | string>()
  const queue = [...urls]
  const worker = async (): Promise<void> => {
    for (let url = queue.shift(); url; url = queue.shift()) statuses.set(url, await checkUrl(url))
  }
  await Promise.all(Array.from({ length: MAX_PARALLEL_REQUESTS }, worker))
  return statuses
}

async function main(): Promise<void> {
  const references = collectImageReferences()
  const statuses = await checkAll([...new Set(references.map((ref) => ref.url))])
  const failures: ImageCheck[] = references
    .map((ref) => ({ ...ref, status: statuses.get(ref.url) ?? 'non vérifiée' }))
    .filter((check) => check.status !== HTTP_OK)

  console.log(`[check-seed-images] ${references.length} références, ${statuses.size} URL distinctes vérifiées.`)
  if (failures.length === 0) {
    console.log('[check-seed-images] Toutes les images répondent en 200.')
    return
  }
  console.error(`[check-seed-images] ${failures.length} image(s) en échec :`)
  for (const failure of failures) console.error(`  ${failure.status}  ${failure.usedBy}  ${failure.url}`)
  process.exit(1)
}

if (import.meta.main) {
  main().catch((err) => {
    console.error('[check-seed-images] FAILED', err instanceof Error ? err.message : err)
    process.exit(1)
  })
}
