import { pool } from '../src/db/pool.js'
import { previewCampsiteChunks, reindexCampsiteChunks } from '../src/modules/search-index/service.js'

function parseArgs(argv: string[]) {
  const i = argv.indexOf('--campsite')
  return { campsiteId: i !== -1 ? argv[i + 1] : undefined, all: argv.includes('--all'), dryRun: argv.includes('--dry-run') }
}

async function targetIds(campsiteId?: string): Promise<string[]> {
  if (campsiteId) return [campsiteId]
  const { rows } = await pool.query<{ id: string }>('select id from campsites order by created_at')
  return rows.map((r) => r.id)
}

async function main() {
  const { campsiteId, all, dryRun } = parseArgs(process.argv.slice(2))
  if (!campsiteId && !all) {
    console.error('Usage: npx tsx scripts/reindex-campsite-chunks.ts (--campsite <id> | --all) [--dry-run]')
    process.exitCode = 1
    return
  }

  const ids = await targetIds(campsiteId)
  const succeeded: string[] = []
  const failed: { id: string; error: string }[] = []
  let processed = 0

  for (const id of ids) {
    processed++
    if (!dryRun) {
      console.log(`[${processed}/${ids.length}] ${id}: reindexing...`)
      try {
        await reindexCampsiteChunks(id)
        console.log(`[${processed}/${ids.length}] ${id}: done`)
        succeeded.push(id)
      } catch (err) {
        console.error(`[${processed}/${ids.length}] ${id}: FAILED -`, err)
        failed.push({ id, error: err instanceof Error ? err.message : String(err) })
      }
      continue
    }
    const chunks = await previewCampsiteChunks(id)
    if (!chunks) {
      console.log(`${id}: not found`)
      failed.push({ id, error: 'not found' })
      continue
    }
    console.log(`${id}: ${chunks.length} chunk(s) (dry-run, nothing written, no AI call)`)
    for (const c of chunks) {
      console.log(`  [${c.sectionKey}#${c.chunkIndex}] hash=${c.embeddingInputHash.slice(0, 12)}... chars=${c.embeddingText.length}`)
      console.log(`    ${c.content.replace(/\n/g, ' | ').slice(0, 120)}`)
    }
    succeeded.push(id)
  }

  if (!dryRun) {
    console.log(`\nSummary: ${succeeded.length}/${ids.length} succeeded, ${failed.length} failed/missing.`)
    if (failed.length) {
      console.log('Failed/missing campsite IDs:')
      for (const f of failed) console.log(`  ${f.id}: ${f.error}`)
    }
  }
  await pool.end()
  if (failed.length) process.exitCode = 1
}

main().catch((err) => {
  console.error(err)
  process.exitCode = 1
})
