/* Small habits kept on this device only, and removed when signing out: which offer was dealt with today, and which
   forms in the Add window show all their options. */
import { readLocal, readLocalJson, removeLocal, writeLocal } from '../lib/deviceStorage.ts';
import type { IsoDate } from '../model/types.ts';
import { userId } from '../state/session.ts';

/** The offer dealt with on that day; until the next one nothing else is offered. */
export interface OfferRest {
  day: IsoDate;
  offer: string;
}
const offerName = () => `bt-offer:${userId()}`;
export const offerRest = () => readLocalJson<OfferRest>(offerName());
export const saveOfferRest = (rest: OfferRest) => writeLocal(offerName(), JSON.stringify(rest));

export const FORMS_WITH_OPTIONS = ['exp', 'pay', 'in', 'move'] as const;
export type FormWithOptions = (typeof FORMS_WITH_OPTIONS)[number];
const optionsName = (form: FormWithOptions) => `bt-more-${form}`;
/** Whether the person likes them open, not only for one entry. */
export const keepsOptionsOpen = (form: FormWithOptions) => readLocal(optionsName(form)) === '1';
export const keepOptionsOpen = (form: FormWithOptions, isOpen: boolean) =>
  writeLocal(optionsName(form), isOpen ? '1' : '0');

export const forgetDeviceSettings = () =>
  [offerName(), ...FORMS_WITH_OPTIONS.map(optionsName)].forEach(removeLocal);
