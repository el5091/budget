/* What the sign-in server's refusals mean, in plain words. */

/** Codes are digits; pasted ones can bring spaces along. */
export const tidyCode = (text: string) => text.replace(/\D/g, '');

const KNOWN: [RegExp, string][] = [
  [/invalid login/i, 'That email or password is not right.'],
  [/already (been )?registered/i, 'That email already has an account.'],
  [/expired or is invalid|invalid.*(otp|token)/i, 'That code is not right, or it has expired.'],
  [/signups? not allowed/i, 'New accounts are by invitation only.'],
  [/rate limit|only request this after|too many/i, 'Too many tries. Wait a few minutes and try again.'],
  [/should be different/i, 'That is already your password. Choose a new one.'],
  [/sign_in_again/i, 'Please try again.'],
  [/failed to fetch|network|load failed|timeout/i, 'No answer from the server. Check your connection.'],
];
export function accountProblem(error: unknown) {
  const { message } = error as Error;
  return KNOWN.find(([pattern]) => pattern.test(message))?.[1] ?? message;
}
