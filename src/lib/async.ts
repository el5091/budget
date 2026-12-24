export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** The server may or may not have done what was asked: nothing came back. */
export const isNoAnswer = (error: unknown) =>
  /failed to fetch|network|load failed|timeout/i.test((error as Error).message);

export const withTimeout = <T>(promise: Promise<T>, ms: number): Promise<T> =>
  Promise.race([promise, sleep(ms).then(() => Promise.reject(new Error('timeout')))]);
