/* Simple sums, for typing 12.50+8 (or =12.50+8) in a number box. Read by hand: text is never run as code. */

const NUMBER = /^(?:\d{1,3}(?:,\d{3})+(?:\.\d*)?|\d+\.?\d*|\.\d+)/;
/** Other ways of writing the four operators. */
const SPELLINGS: Record<string, string> = { '×': '*', x: '*', X: '*', '÷': '/', '−': '-', '–': '-' };

/** Everything that can appear in a sum. */
export const SUM_CHARACTERS = /^[\d\s.,+\-*/×xX÷−–()=$]*$/;

function split(text: string): string[] | null {
  const tokens: string[] = [];
  let rest = text.trim().replace(/^=/, '').replaceAll('$', '');
  while ((rest = rest.trimStart())) {
    const number = rest.match(NUMBER)?.[0];
    const token = number ?? SPELLINGS[rest[0]!] ?? rest[0]!;
    if (!number && !'+-*/()'.includes(token)) {
      return null;
    }
    tokens.push(number ? number.replaceAll(',', '') : token);
    rest = rest.slice(number ? number.length : 1);
  }
  return tokens;
}

/**
 * The answer, or null if the text is empty or makes no sense. A sum still being typed counts as far as it
 * goes: "5+" is 5, and a bracket left open is closed at the end.
 */
export function calculate(text: string): number | null {
  const tokens = split(text);
  while (tokens?.length && '+-*/('.includes(tokens.at(-1)!)) {
    tokens.pop();
  }
  if (!tokens?.length) {
    return null;
  }
  let at = 0;

  function value(): number {
    const token = tokens![at++];
    if (token === '-') {
      return -value();
    }
    if (token === '+') {
      return value();
    }
    if (token === '(') {
      const inside = sum();
      if (at < tokens!.length && tokens![at++] !== ')') {
        return NaN;
      }
      return inside;
    }
    return token === undefined ? NaN : Number(token);
  }
  function product(): number {
    let result = value();
    while (tokens![at] === '*' || tokens![at] === '/') {
      result = tokens![at++] === '*' ? result * value() : result / value();
    }
    return result;
  }
  function sum(): number {
    let result = product();
    while (tokens![at] === '+' || tokens![at] === '-') {
      result = tokens![at++] === '+' ? result + product() : result - product();
    }
    return result;
  }

  const answer = sum();
  return at === tokens.length && Number.isFinite(answer) ? answer : null;
}

/** True for a sum, false for a plain number. */
export const isSum = (text: string) => /[+*/×xX÷(=]|\d\s*[-−–]/.test(text);
