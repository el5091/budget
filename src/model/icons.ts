/* Icons of categories and accounts: one emoji each, saved with the category or the account. */

const PIECE = '\\p{Extended_Pictographic}(?:\\uFE0F|\\p{Emoji_Modifier})?';
/** One emoji, which may be several joined, like a family. Flags are out: Windows shows them as two letters. */
const ONE_EMOJI = new RegExp(`^${PIECE}(?:\\u200D${PIECE}){0,3}$`, 'u');
const IS_TEXT_BY_DEFAULT = /^(?!\p{Emoji_Presentation})\p{Extended_Pictographic}$/u;
const SHOW_AS_EMOJI = '\uFE0F';

/** The icon in what someone typed or saved, or nothing if it is anything but exactly one emoji. */
export function readIcon(value: unknown): string | undefined {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!ONE_EMOJI.test(text)) {
    return undefined;
  }
  return IS_TEXT_BY_DEFAULT.test(text) ? text + SHOW_AS_EMOJI : text;
}

/** To choose from, by group. */
export const ICON_GROUPS: { name: string; icons: string[] }[] = [
  { name: 'Home and bills', icons: [...'🏠🏡🔑💡🔥💧🔧🧹🧺📱📶📺📄🔁'] },
  { name: 'Food', icons: [...'🛒🍎🥦🍞🍕🍔🍜🍣🍰☕🍺🍷'] },
  { name: 'Getting around', icons: [...'🚗⛽🚌🚆🚕🚲', '✈️', ...'🧳🏨🌴'] },
  { name: 'Health and care', icons: [...'🩺💊🦷👓💪💇💄🧘', '🛡️'] },
  { name: 'Family and pets', icons: [...'👶🧸🎒🎓🐶🐱🎁🎂', '❤️', ...'🙏'] },
  { name: 'Fun and shopping', icons: ['🛍️', ...'👕👟💻🎮🎬🎵🎫📚⚽🎨🎉📷🌱'] },
  { name: 'Money', icons: [...'💰💵💳🏦🐷📈🪙💼🧾', '🏛️', ...'🔒⭐'] },
];

/** What a built-in category starts with, by its key. */
const CATEGORY_ICONS: Record<string, string> = {
  housing: '🏠',
  groceries: '🛒',
  utilities: '💡',
  phone: '📱',
  transport: '🚗',
  health: '🩺',
  insurance: '🛡️',
  loans: '🏛️',
  dining: '🍕',
  shopping: '🛍️',
  fun: '🎉',
  subscriptions: '🔁',
  travel: '✈️',
  gifts: '🎁',
};
/** What an account starts with, by its type. */
const ACCOUNT_ICONS: Record<string, string> = {
  checking: '🏦',
  savings: '🐷',
  invest: '📈',
  cash: '💵',
  other: '💰',
  credit: '💳',
  loan: '🧾',
};
const pick = (icons: Record<string, string>, key: string | undefined) =>
  key && Object.hasOwn(icons, key) ? icons[key] : undefined;
export const suggestedCategoryIcon = (key: string | undefined) => pick(CATEGORY_ICONS, key);
export const suggestedAccountIcon = (type: string) => pick(ACCOUNT_ICONS, type);
