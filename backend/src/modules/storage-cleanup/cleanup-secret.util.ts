import { timingSafeEqual } from 'crypto';

/** Header check for the external cron. A missing env secret keeps the endpoint closed. */
export function cleanupSecretMatches(provided: string | undefined, expected: string | undefined): boolean {
  if (!provided || !expected) {
    return false;
  }
  const left = Buffer.from(provided);
  const right = Buffer.from(expected);
  if (left.length !== right.length) {
    return false;
  }
  return timingSafeEqual(left, right);
}
