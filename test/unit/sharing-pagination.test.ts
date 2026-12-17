import { describe, expect, it } from 'vite-plus/test'
import {
  fetchAllRows,
  SUPABASE_PAGE_SIZE
} from '../../app/services/sharing'
import type {
  SharingQueryBuilder,
  SharingResult
} from '../../app/services/sharing'

describe('fetchAllRows', () => {
  it('reads every page until the last short page', async () => {
    const total = SUPABASE_PAGE_SIZE + 2
    const rows = Array.from({ length: total }, (_, index) => ({ id: index }))
    const ranges: Array<[number, number]> = []

    const build = () => {
      let from = 0
      let to = 0
      const builder: Partial<SharingQueryBuilder> = {
        range: (start, end) => {
          from = start
          to = end
          return builder as SharingQueryBuilder
        },
        // oxlint-disable-next-line unicorn/no-thenable
        then: (resolve) => {
          ranges.push([from, to])
          return Promise.resolve(
            resolve({
              data: rows.slice(from, to + 1),
              error: null
            } as SharingResult<unknown[]>)
          )
        }
      }
      return builder as SharingQueryBuilder
    }

    expect(await fetchAllRows(build, 'read_failed')).toHaveLength(total)
    expect(ranges).toEqual([
      [0, SUPABASE_PAGE_SIZE - 1],
      [SUPABASE_PAGE_SIZE, SUPABASE_PAGE_SIZE * 2 - 1]
    ])
  })

  it('throws the caller error when a page fails', async () => {
    const builder: Partial<SharingQueryBuilder> = {
      range: () => builder as SharingQueryBuilder,
      // oxlint-disable-next-line unicorn/no-thenable
      then: (resolve) => {
        return Promise.resolve(
          resolve({ data: null, error: { message: 'boom' } })
        )
      }
    }

    await expect(
      fetchAllRows(() => builder as SharingQueryBuilder, 'read_failed')
    ).rejects.toThrow('read_failed')
  })
})
