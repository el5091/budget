const DELIMITERS = [',', ';', '\t'];

/** The delimiter that splits the first lines into the most cells. */
function delimiterOf(text: string) {
  const start = text
    .split(/\r?\n/, 30)
    .join('\n')
    .replace(/"[^"]*"/g, '');
  const count = (delimiter: string) => start.split(delimiter).length;
  return DELIMITERS.reduce((best, d) => (count(d) > count(best) ? d : best));
}

/** The cells of a CSV file, trimmed, without empty lines. */
export function parseCsv(file: string): string[][] {
  const text = file.replace(/^\uFEFF/, '');
  const delimiter = delimiterOf(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  const endCell = () => {
    row.push(cell.trim());
    cell = '';
  };
  const endRow = () => {
    endCell();
    if (row.some(Boolean)) {
      rows.push(row);
    }
    row = [];
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (inQuotes) {
      if (c !== '"') {
        cell += c;
      } else if (text[i + 1] === '"') {
        cell += c;
        i++;
      } else {
        inQuotes = false;
      }
    } else if (c === '"' && !cell.trim()) {
      cell = '';
      inQuotes = true;
    } else if (c === delimiter) {
      endCell();
    } else if (c === '\n' || c === '\r') {
      endRow();
    } else {
      cell += c;
    }
  }
  endRow();
  return rows;
}

/** What a spreadsheet would run as a formula. Descriptions can come from a bank file, so they are not trusted. */
const FORMULA = /^\s*[=+\-@\t\r]/;
function cellText(value: string | number | null) {
  if (value === null) {
    return '';
  }
  if (typeof value === 'number') {
    return value.toFixed(2);
  }
  const text = FORMULA.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}
/** A CSV file with amounts to the cent. The mark at the start tells Excel the letters are UTF-8. */
export const writeCsv = (rows: (string | number | null)[][]) =>
  `\uFEFF${rows.map((row) => `${row.map(cellText).join(',')}\r\n`).join('')}`;
