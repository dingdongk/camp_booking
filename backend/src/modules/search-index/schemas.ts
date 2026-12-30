import { z } from 'zod'

export type DesiredChunk = {
  sectionKey: string
  chunkIndex: number
  segmentType: string | null
  content: string
  embeddingText: string
}

export const indexChunksResponseSchema = z.object({
  results: z.array(
    z.object({
      id: z.string().uuid(),
      hash: z.string(),
      indexed: z.boolean(),
      error: z.string().nullish(),
      tokenCount: z.number().int().nullish(),
      truncated: z.boolean().nullish(),
    }),
  ),
})
export type IndexChunksResponse = z.infer<typeof indexChunksResponseSchema>
