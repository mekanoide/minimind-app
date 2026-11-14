/**
 * Label usage counting.
 *
 * "Most used" has to be measured, not guessed: a label's `createdAt` says when
 * it was born, not whether the Space still leans on it. Content rows carry
 * label ids, so usage is the number of rows that reference each id.
 */

type Labelled = {
  labels?: string[]
}

/** Adds how many rows reference each label id into `into`, and returns it. */
export function countLabelUsage(
  rows: Labelled[],
  into: Record<string, number> = {}
): Record<string, number> {
  for (const row of rows) {
    for (const id of row.labels ?? []) {
      into[id] = (into[id] ?? 0) + 1
    }
  }
  return into
}
