export const $ = (s) => document.querySelector(s);

export const esc = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );

export function setSelectOptions(s, html) {
  if (s.dataset.h !== html) {
    s.dataset.h = html;
    s.innerHTML = html;
  }
}

export const setHtml = (el, h) => {
  if (el._h !== h) {
    el._h = h;
    el.innerHTML = h;
  }
};
