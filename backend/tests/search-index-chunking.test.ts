import { describe, expect, test } from 'vitest'
import { splitText } from '../src/modules/search-index/chunking.js'

describe('splitText', () => {
  test('empty text -> no chunks', () => {
    expect(splitText('', 100)).toEqual([])
  })

  test('short text fits in one chunk', () => {
    expect(splitText('A quiet forest camp.', 100)).toEqual(['A quiet forest camp.'])
  })

  test('never splits a sentence that already fits - packs multiple sentences per chunk', () => {
    const text = 'First sentence. Second sentence. Third sentence.'
    const chunks = splitText(text, 30)
    expect(chunks.join('')).toBe(text)
    for (const c of chunks) expect(c.length).toBeLessThanOrEqual(30)
  })

  test('paragraph breaks are respected before falling back to sentences', () => {
    const text = 'Para one line.\n\nPara two line.\n\nPara three line.'
    const chunks = splitText(text, 1000)
    expect(chunks.join('')).toBe(text)
  })

  test('a single sentence longer than maxChars is hard-split without dropping content', () => {
    const longWord = 'x'.repeat(250)
    const text = `Start ${longWord} end.`
    const chunks = splitText(text, 50)
    expect(chunks.join('')).toBe(text)
    expect(chunks.length).toBeGreaterThan(1)
  })

  test('unicode (Vietnamese) text is preserved exactly across chunk boundaries', () => {
    const text = 'Khu cắm trại yên tĩnh. Gần thác nước đẹp. Có nhà vệ sinh sạch sẽ.'
    const chunks = splitText(text, 25)
    expect(chunks.join('')).toBe(text)
  })

  test('concatenating all chunks with no overlap recovers the full normalized description', () => {
    const text = 'One. Two. Three. Four. Five. Six. Seven. Eight. Nine. Ten.'
    const chunks = splitText(text, 12)
    expect(chunks.join('')).toBe(text)
    expect(chunks.reduce((n, c) => n + c.length, 0)).toBe(text.length)
  })
})
