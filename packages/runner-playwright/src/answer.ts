/**
 * How long this engine waits for a website. A browser waits for ever inside a page that is on its way to an address
 * that never answers, or whose script never ends: Playwright has no time limit there. So every such wait has one here.
 */

/** Thrown when the website kept us waiting. The words are known to @qa/reports, which says them in Arabic too. */
export class NoAnswer extends Error {
  constructor(ms: number) {
    super(`The website did not answer within ${Math.max(1, Math.round(ms / 1000))} seconds (it sent nothing, or never finished its page)`);
    this.name = 'NoAnswer';
  }
}

/** The answer, or NoAnswer when it takes longer than `ms`. What comes after that is dropped. */
export async function within<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  work.catch(() => undefined);
  try {
    return await Promise.race([work, new Promise<never>((_done, fail) => (timer = setTimeout(() => fail(new NoAnswer(ms)), ms)))]);
  } finally {
    clearTimeout(timer);
  }
}

/** Opening an address with Playwright's own time limit: its "Timeout 30000ms exceeded" in words a person understands. */
export async function answered<T>(work: Promise<T>, ms: number): Promise<T> {
  try {
    return await work;
  } catch (error) {
    throw error instanceof Error && (error.name === 'TimeoutError' || /: Timeout \d+ms exceeded/.test(error.message)) ? new NoAnswer(ms) : error;
  }
}
