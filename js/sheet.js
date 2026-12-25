import { $ } from './state.js';
export function sheet(title, html) {
  $('sheetTitle').textContent = title;
  $('sheetBody').innerHTML = html;
  $('sheet').hidden = false;
}
export const closeSheet = () => { $('sheet').hidden = true; };
