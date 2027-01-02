/* My account: your own words for sorting expenses. They are saved encrypted, like every other entry. */
import { ownSortWords, parseWords, saveSortWords } from '../app/sortWords.ts';
import { $, $input } from '../lib/dom.ts';
import { CATEGORIES } from '../model/buckets.ts';
import type { SortWords } from '../model/types.ts';
import { toast } from './toast.ts';

const inputFor = (key: string) => $input(`#sw-${key}`);

export function drawSortWords() {
  const words = ownSortWords();
  for (const { key } of CATEGORIES) {
    const input = inputFor(key);
    if (document.activeElement !== input) {
      input.value = (words[key] ?? []).join(', ');
    }
  }
}

function save() {
  const before = ownSortWords();
  const words: SortWords['words'] = {};
  for (const { key } of CATEGORIES) {
    const list = parseWords(inputFor(key).value);
    if (list.length) {
      words[key] = list;
    }
  }
  if (JSON.stringify(words) !== JSON.stringify(before)) {
    void saveSortWords(words);
    toast('Shops to recognize saved', () => saveSortWords(before));
  }
}

export function initSortWords() {
  $('#sw-l').innerHTML = CATEGORIES.map(
    ({ key, name }) =>
      `<label>${name}<input id="sw-${key}" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="None yet"></label>`,
  ).join('');
  for (const { key } of CATEGORIES) {
    inputFor(key).addEventListener('change', save);
  }
}
