/* What the sign-in server's refusals mean, in plain words. */
import { isNoAnswer } from '../lib/async.ts';

/** Codes are digits; pasted ones can bring spaces along. */
export const tidyCode = (text: string) => text.replace(/\D/g, '');

export const isAlreadyThePassword = (error: unknown) => /should be different/i.test((error as Error).message);

const KNOWN: [RegExp, string][] = [
  [/invalid login/i, 'That email or password is not right.'],
  [/already (been )?registered/i, 'That email already has an account.'],
  [/expired or is invalid|invalid.*(otp|token)/i, 'That code is not right, or it has expired.'],
  [/signups? not allowed/i, 'New accounts are by invitation only.'],
  [/rate limit|only request this after|too many/i, 'Too many tries. Wait a few minutes and try again.'],
  [/should be different/i, 'That is already your password. Choose a new one.'],
  [/sign_in_again/i, 'Please try again.'],
];
export function accountProblem(error: unknown) {
  const { message } = error as Error;
  if (isNoAnswer(error)) {
    return 'No answer from the server. Check your connection and try again.';
  }
  return KNOWN.find(([pattern]) => pattern.test(message))?.[1] ?? message;
}
