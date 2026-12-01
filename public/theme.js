// Theme switch: System (default), Light or Dark. Loaded as a plain script in <head> so the saved choice
// is applied before the page is drawn (no flash). It is a file, not inline, because the CSP allows only
// scripts from this site. The choice is a per-browser convenience; if storage is blocked we follow the system.
(function () {
  var KEY = 'theme';
  var ORDER = ['system', 'light', 'dark'];
  var LABEL = { system: 'Theme: follows your system', light: 'Theme: light', dark: 'Theme: dark' };
  var root = document.documentElement;

  function read() {
    try { var v = localStorage.getItem(KEY); return v === 'light' || v === 'dark' ? v : 'system'; } catch (e) { return 'system'; }
  }
  function write(v) {
    try { if (v === 'system') localStorage.removeItem(KEY); else localStorage.setItem(KEY, v); } catch (e) {}
  }
  function apply(choice) {
    if (choice === 'system') root.removeAttribute('data-theme'); else root.setAttribute('data-theme', choice);
    root.setAttribute('data-theme-choice', choice);
    var buttons = document.querySelectorAll('[data-theme-toggle]');
    for (var i = 0; i < buttons.length; i++) {
      buttons[i].setAttribute('aria-label', LABEL[choice] + '. Select to change.');
      buttons[i].setAttribute('title', LABEL[choice]);
    }
    // Let page scripts (for example diagrams) redraw for the new colours.
    try { document.dispatchEvent(new CustomEvent('themechange', { detail: { choice: choice, dark: isDark() } })); } catch (e) {}
  }
  function isDark() {
    var t = root.getAttribute('data-theme');
    if (t) return t === 'dark';
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  }
  window.__theme = { isDark: isDark };

  apply(read());

  document.addEventListener('DOMContentLoaded', function () {
    apply(read());
    document.addEventListener('click', function (e) {
      var btn = e.target.closest && e.target.closest('[data-theme-toggle]');
      if (!btn) return;
      var next = ORDER[(ORDER.indexOf(read()) + 1) % ORDER.length];
      write(next);
      apply(next);
    });
  });
  // Keep other open tabs of the site in step.
  window.addEventListener('storage', function (e) { if (e.key === KEY) apply(read()); });
  // When following the system, redraw diagrams if the system switches.
  if (window.matchMedia) {
    var mq = window.matchMedia('(prefers-color-scheme: dark)');
    var onChange = function () { if (read() === 'system') apply('system'); };
    if (mq.addEventListener) mq.addEventListener('change', onChange); else if (mq.addListener) mq.addListener(onChange);
  }
})();
