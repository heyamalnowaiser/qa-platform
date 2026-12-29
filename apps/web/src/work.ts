/**
 * What is going on in this window right now. One piece of work at a time: every place that starts something
 * asks here first, and when the answer is no, the user is told so instead of being ignored.
 */
export type Work = 'lab' | 'checks' | 'proof' | 'persona' | 'failures' | 'twins';

const going = new Set<Work>();
let listener: (say: boolean) => void = () => undefined;

export const working = (which?: Work): boolean => (which ? going.has(which) : going.size > 0);
export const beginWork = (which: Work): void => void going.add(which);
export function endWork(which: Work): void {
  going.delete(which);
  if (going.size === 0) listener(false);
}

/** Set by the page around everything: writes "a test is running" where it is seen and read out (true), or takes it away (false). */
export const onBusyNote = (tell: (say: boolean) => void): void => void (listener = tell);

/** For the start of anything: true when something is going on already, and then the user has been told. */
export function refused(): boolean {
  if (going.size === 0) return false;
  listener(true);
  return true;
}

/** The page that is open, whatever a link added to its address ("#/library?at=test:1"). */
export const onPage = (page: string): boolean => window.location.hash.replace(/\?.*$/, '') === `#/${page}`;

/** Ends with null when the frame has left the page. Nothing loads in it any more, and some waits in it would never end. */
export const frameGone = (frame: HTMLIFrameElement): Promise<null> =>
  new Promise((resolve) => {
    const timer = window.setInterval(() => {
      if (frame.isConnected) return;
      window.clearInterval(timer);
      resolve(null);
    }, 200);
  });
