/* Headlines, linking to where they were published. Everything in them comes from outside, so nothing is trusted. */
import type { Answer, NewsItem } from '../app/market.ts';
import { MONTHS } from '../lib/dates.ts';
import { esc } from '../lib/dom.ts';
import { plural } from '../lib/format.ts';

function agoText(seconds: number) {
  const minutes = Math.max(0, Math.round((Date.now() / 1000 - seconds) / 60));
  if (minutes < 60) {
    return minutes < 2 ? 'just now' : `${minutes} minutes ago`;
  }
  const hours = Math.round(minutes / 60);
  if (hours < 24) {
    return `${hours} ${plural(hours, 'hour')} ago`;
  }
  const day = new Date(seconds * 1000);
  return hours < 48 ? 'yesterday' : `${MONTHS[day.getMonth()]} ${day.getDate()}`;
}
export const headlineHtml = (n: NewsItem, showsSummary = false) =>
  `<a class="hdl" href="${esc(n.url)}" target="_blank" rel="noopener noreferrer"><b>${esc(n.title)}</b><small>${esc([n.source, agoText(n.at)].filter(Boolean).join(' · '))}</small>${showsSummary && n.summary && n.summary !== n.title ? `<span>${esc(n.summary)}</span>` : ''}</a>`;

export function newsHtml(answer: Answer<NewsItem[]> | null, most: number, showsSummary = false) {
  if (!answer) {
    return '<p class="mute">Looking for headlines…</p>';
  }
  if ('problem' in answer) {
    return `<p class="mute">${esc(answer.problem)}</p>`;
  }
  return answer.value.length
    ? answer.value
        .slice(0, most)
        .map((n) => headlineHtml(n, showsSummary))
        .join('')
    : '<p class="mute">No headlines in the last two weeks.</p>';
}
