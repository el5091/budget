import { records } from '../state/records.ts';

export const getTargets = () =>
  Object.assign(
    { needs: 50, wants: 30, savings: 10, invest: 10 },
    records.cfg.find((x) => x.id === 'targets') || {},
  );

export function targetAmount(T, k, n) {
  return T['m_' + k] === 'amt' ? +T[k] || 0 : (n * (+T[k] || 0)) / 100;
}
