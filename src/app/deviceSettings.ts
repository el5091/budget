/* Small things kept on this device only, and removed when signing out: which offer was dealt with today. */
import { readLocalJson, removeLocal, writeLocal } from '../lib/deviceStorage.ts';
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

export const forgetDeviceSettings = () => removeLocal(offerName());
