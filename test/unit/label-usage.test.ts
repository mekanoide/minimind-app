import { describe, expect, it } from 'vite-plus/test'
import { countLabelUsage } from '../../app/utils/labelUsage'

describe('countLabelUsage', () => {
  it('counts one reference per row, across content types', () => {
    const usage = countLabelUsage([
      { labels: ['work'] },
      { labels: ['work', 'home'] },
      { labels: ['home'] },
      { labels: undefined }
    ])

    expect(usage).toEqual({ work: 2, home: 2 })
  })

  it('counts every label of a row, not just the first', () => {
    const usage = countLabelUsage([{ labels: ['one', 'two', 'three'] }])

    expect(usage).toEqual({ one: 1, two: 1, three: 1 })
  })

  it('leaves labels that nothing references out of the result', () => {
    const usage = countLabelUsage([{ labels: ['used'] }])

    expect(usage).toEqual({ used: 1 })
    expect(usage.unused).toBeUndefined()
  })

  it('accumulates into a record it is given', () => {
    const into = { work: 5 }
    countLabelUsage([{ labels: ['work'] }], into)

    expect(into).toEqual({ work: 6 })
  })
})
