import { $ } from '../lib/dom.ts';

export function openAddDialog(t) {
  document.querySelector(`.tabs button[data-t="${t}"]`).click();
  const d = $('#add');
  if (!d.open) d.showModal();
  if (matchMedia('(pointer:fine)').matches)
    $({ exp: '#e-desc', pay: '#p-src', owed: '#o-who', acct: '#a-name', hold: '#h-sym' }[t]).focus();
}

export const showAddError = (m) => {
  $('#add-e').textContent = m;
};

export function initAddDialog() {
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-add]');
    if (b) openAddDialog(b.dataset.add);
  });
  $('#add-x').onclick = () => $('#add').close();
  $('#add').addEventListener('mousedown', (e) => {
    if (e.target === $('#add')) {
      const r = $('#add').getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
        $('#add').close();
    }
  });
}
