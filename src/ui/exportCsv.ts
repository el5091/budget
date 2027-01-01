/* Saving entries as a spreadsheet file. Unlike a backup it is not encrypted, so the window says so. */
import { writeCsv } from '../lib/csv.ts';
import { monthName, monthOf, yearOf } from '../lib/dates.ts';
import { $, $button, $dialog, $select, optionHtml, setHtml } from '../lib/dom.ts';
import { plural } from '../lib/format.ts';
import { saveFile } from '../lib/saveFile.ts';
import { exportRows, exportYears } from '../model/exportRows.ts';
import { clock } from '../state/clock.ts';
import { records } from '../state/records.ts';
import { onLockScreen } from './lockScreen.ts';
import { toast } from './toast.ts';

const chosenRows = () => exportRows(records, $select('#ex-p').value);

function drawCount() {
  const count = chosenRows().length - 1;
  $('#ex-n').textContent = count ? `${count} ${plural(count, 'entry', 'entries')}` : 'Nothing logged then.';
  $button('#ex-go').disabled = !count;
}
function open() {
  const month = monthOf(clock.viewed);
  setHtml(
    $('#ex-p'),
    optionHtml(month, `${monthName(month)} ${yearOf(month)}`) +
      exportYears(records)
        .map((year) => optionHtml(year, `All of ${year}`))
        .join('') +
      optionHtml('', 'Everything'),
  );
  $select('#ex-p').value = month;
  $('#ex-e').textContent = '';
  drawCount();
  $dialog('#ex').showModal();
}
async function save() {
  const period = $select('#ex-p').value || 'all';
  $('#ex-e').textContent = '';
  try {
    await saveFile(`budget-${period}.csv`, writeCsv(chosenRows()), { type: 'text/csv', title: 'Budget' });
    $dialog('#ex').close();
    toast('Spreadsheet file ready');
  } catch {
    $('#ex-e').textContent = 'The file was cancelled or blocked. Try again.';
  }
}

export function initExportCsv() {
  $('#exb').addEventListener('click', open);
  $('#ex-p').addEventListener('change', drawCount);
  $('#ex-go').addEventListener('click', save);
  $('#ex-x').addEventListener('click', () => $dialog('#ex').close());
  onLockScreen(() => {
    setHtml($('#ex-p'), '');
    $('#ex-n').textContent = '';
  });
}
