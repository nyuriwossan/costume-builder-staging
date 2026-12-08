import { startApp } from './ui/app.js';

try {
  window.costumeBuilder = startApp(document.getElementById('app'));
} catch (e) {
  const p = document.createElement('p');
  p.className = 'fatal';
  p.textContent = '起動できませんでした。ページを再読み込みしてください。（' + e.message + '）';
  document.getElementById('app').replaceChildren(p);
  throw e;
}
