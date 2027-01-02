/* What Overview asks: how much a paycheck or a bill that varies came to. One line with one question; a tap opens its
   card, and answering goes on to the next. */
import { countQuestions, waitingFor } from '../app/repeating.ts';
import { $, closest, esc, pauseButtons, setHtml } from '../lib/dom.ts';
import { isExtra, nameOfPay } from '../model/moneyIn.ts';
import type { IsoDate, RepeatingExpense, RepeatingPaycheck } from '../model/types.ts';
import { isLoaded } from '../state/records.ts';
import { session } from '../state/session.ts';
import { drawBillCard } from './billCard.ts';
import { onLockScreen } from './lockScreen.ts';
import { drawPaydayCard } from './paydayCard.ts';

interface Question {
  rule: RepeatingPaycheck | RepeatingExpense;
  scheduled: IsoDate;
}
let isOpen = false;
/** The question whose card is open. */
let opened = '';
/** Rules put off with Later, the latest one last. They wait behind the others until the app is locked. */
let putOff: string[] = [];

/** Pay first, since most of Overview depends on it, then bills; the oldest of each first. */
function firstQuestion(): Question | undefined {
  const all: Question[] = [...waitingFor('pay'), ...waitingFor('exp')];
  const turn = ({ rule }: Question) => putOff.indexOf(rule.id);
  return all.sort((a, b) => turn(a) - turn(b))[0];
}

function textOf({ rule }: Question) {
  if (rule.kind === 'exp') {
    return `How much was ${rule.t.desc}?`;
  }
  return `${isExtra(rule.t) ? nameOfPay(rule.t) : 'Payday'}: how much came in?`;
}

export function drawQuestions() {
  const question = session.key && isLoaded() ? firstQuestion() : undefined;
  const more = countQuestions() - 1;
  isOpen &&= !!question;
  const line = $('#qst');
  line.hidden = !question || isOpen;
  setHtml(
    line,
    question && !isOpen
      ? `<span>${esc(textOf(question))}</span><span>${more > 0 ? `<span class="mute">${more} more</span>` : ''}<span class="lk">Answer</span></span>`
      : '',
  );
  const { rule, scheduled } = (isOpen && question) || {};
  drawPaydayCard(rule?.kind === 'pay' ? { rule, scheduled: scheduled! } : null);
  drawBillCard(rule?.kind === 'exp' ? { rule, scheduled: scheduled! } : null);
  const note = document.querySelector('.ask [data-more]');
  if (note) {
    note.textContent = more > 0 ? ` ${more} more to enter after this.` : ''; // apart, so what is typed stays
  }
  const now = rule ? `${rule.id}|${scheduled}` : '';
  if (opened && now && now !== opened) {
    pauseButtons($(rule!.kind === 'pay' ? '#pdc' : '#blc')); // or a double tap would answer this one too
  }
  opened = now;
}

function open() {
  isOpen = true;
  drawQuestions();
  $('.ask h2').focus({ preventScroll: true });
}
function later() {
  const { rule } = firstQuestion()!;
  putOff = [...putOff.filter((id) => id !== rule.id), rule.id];
  isOpen = false;
  drawQuestions();
  $('#qst').focus({ preventScroll: true });
}

export function initQuestions() {
  $('#qst').addEventListener('click', open);
  $('[data-dc=attention]').addEventListener('click', (event) => {
    if (closest(event, '[data-later]')) {
      later();
    }
  });
  onLockScreen(() => {
    isOpen = false;
    opened = '';
    putOff = [];
    setHtml($('#qst'), '');
  });
}
