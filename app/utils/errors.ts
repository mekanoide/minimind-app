/**
 * Content of a shared Space is a document in that Space's server copy; moving
 * it to another Space would have to recreate the document there, which the sync
 * does not support yet. The stores throw this instead of desyncing silently.
 */
export class SharedSpaceMoveError extends Error {
  readonly code = 'shared_space_move'

  constructor() {
    super('shared_space_move')
    this.name = 'SharedSpaceMoveError'
  }
}
