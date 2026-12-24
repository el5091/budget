/* My account: the categories inside Needs and Wants. Each change saves at once and can be undone. */
import { $, $input, closest, esc, setHtml } from '../lib/dom.ts';
import { categoryInfo } from '../model/buckets.ts';
import {
  SPLIT_BUCKETS,
  SUBCATEGORIES_ID,
  allSubcategories,
  renameIn,
  subcategoriesOf,
} from '../model/subcategories.ts';
import type { SplitBucket } from '../model/subcategories.ts';
import type { Subcategories, Subcategory } from '../model/types.ts';
import { deleteRecord, findRecord, records, saveRecord, saveRecords } from '../state/records.ts';
import { toast } from './toast.ts';

const MAX_LENGTH = 30;

const rowHtml = (bucket: SplitBucket, { name }: Subcategory, index: number) =>
  `<div class="ctr"><input data-ctn="${bucket}" data-i="${index}" value="${esc(name)}" maxlength="${MAX_LENGTH}" aria-label="Rename ${esc(name)}" autocomplete="off"><button type="button" class="x" data-ctd="${bucket}" data-i="${index}" aria-label="Remove ${esc(name)}">×</button></div>`;
const bucketHtml = (bucket: SplitBucket) =>
  `<div><p>${categoryInfo(bucket).name}</p>${subcategoriesOf(bucket)
    .map((s, i) => rowHtml(bucket, s, i))
    .join(
      '',
    )}<form class="ctr" data-cta="${bucket}"><input id="ct-${bucket}" maxlength="${MAX_LENGTH}" placeholder="New category" aria-label="New category in ${categoryInfo(bucket).name}" autocomplete="off"><button>Add</button></form></div>`;

export function drawSubcategorySettings() {
  setHtml($('#ct-l'), SPLIT_BUCKETS.map(bucketHtml).join(''));
}

const isSameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const indexOfName = (bucket: SplitBucket, name: string) =>
  subcategoriesOf(bucket).findIndex((s) => isSameName(s.name, name));

/** Puts the list back as it was, including not being saved at all. */
function putBack(before: Subcategories | undefined) {
  if (before) {
    return saveRecord('cfg', before);
  }
  deleteRecord('cfg', SUBCATEGORIES_ID);
  return Promise.resolve();
}
const savedList = () => findRecord('cfg', SUBCATEGORIES_ID) as Subcategories | undefined;
function withList(bucket: SplitBucket, list: Subcategory[]): Subcategories {
  const all = allSubcategories();
  return { ...all, cats: { ...all.cats, [bucket]: list } };
}

function add(bucket: SplitBucket) {
  const name = $input(`#ct-${bucket}`).value.trim();
  if (!name) {
    return;
  }
  if (indexOfName(bucket, name) >= 0) {
    return toast(`You already have ${name}`);
  }
  const before = savedList();
  void saveRecord('cfg', withList(bucket, [...subcategoriesOf(bucket), { name }]));
  toast(`${name} added`, () => putBack(before));
  $(`#ct-${bucket}`).focus();
}
function remove(bucket: SplitBucket, index: number) {
  const list = subcategoriesOf(bucket);
  const before = savedList();
  void saveRecord(
    'cfg',
    withList(
      bucket,
      list.filter((_, i) => i !== index),
    ),
  );
  toast(`${list[index]!.name} removed. Past expenses keep it`, () => putBack(before));
}
/** A new name reaches past entries too. The name of another one merges the two. */
function rename(bucket: SplitBucket, index: number, input: HTMLInputElement) {
  const list = subcategoriesOf(bucket);
  const old = list[index]!;
  const typed = input.value.trim();
  if (!typed || typed === old.name) {
    input.value = old.name;
    return;
  }
  const twin = list.find((s, i) => i !== index && isSameName(s.name, typed));
  const name = twin?.name ?? typed;
  const next = twin ? list.filter((s) => s !== old) : list.map((s) => (s === old ? { ...s, name } : s));
  const before = savedList();
  const changed = renameIn(records, bucket, old.name, name);
  const originals = changed.map(({ collection, record }) => ({
    collection,
    record: findRecord(collection, record.id)!,
  }));
  void saveRecords([{ collection: 'cfg', record: withList(bucket, next) }, ...changed]);
  toast(twin ? `${old.name} merged into ${name}` : `Renamed to ${name}`, async () => {
    await saveRecords(originals);
    await putBack(before);
  });
}

export function initSubcategorySettings() {
  const area = $('#ct-l');
  area.addEventListener('submit', (event) => {
    event.preventDefault();
    add(closest(event, '[data-cta]')!.dataset.cta as SplitBucket);
  });
  area.addEventListener('change', (event) => {
    const input = closest<HTMLInputElement>(event, '[data-ctn]');
    if (input) {
      rename(input.dataset.ctn as SplitBucket, Number(input.dataset.i), input);
    }
  });
  area.addEventListener('click', (event) => {
    const button = closest(event, '[data-ctd]');
    if (button) {
      remove(button.dataset.ctd as SplitBucket, Number(button.dataset.i));
    }
  });
}
