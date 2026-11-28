/** A failure that retrying cannot fix (invalid media, user cancel, missing input). */
export class PermanentError extends Error {
  constructor(message: string, public code = "permanent") {
    super(message);
  }
}

/** Temporary capacity problem (disk, storage, network) — the job is retried with backoff. */
export class CapacityError extends Error {
  constructor(message: string, public code = "capacity") {
    super(message);
  }
}
