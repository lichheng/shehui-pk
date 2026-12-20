/* UI 小工具：DOM 查询、转义、toast、确认框、学科配色、图标 */
(function (global) {
  'use strict';

  var doc = global.document;
  function $(sel, root) { return (root || doc).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || doc).querySelectorAll(sel)); }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  var toastTimer = null;
  function toast(msg, ms) {
    var el = $('#toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.remove('hidden');
    el.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.classList.remove('show');
      setTimeout(function () { el.classList.add('hidden'); }, 220);
    }, ms || 1700);
  }

  /* 通用确认框：返回 Promise<boolean> */
  function confirmBox(opt) {
    return new Promise(function (resolve) {
      var mask = $('#modal');
      var okBtn = $('#modalOk');
      var cancelBtn = $('#modalCancel');
      var title = $('#modalTitle');
      var text = $('#modalText');
      title.textContent = opt.title || '确认';
      text.textContent = opt.text || '';
      okBtn.textContent = opt.okText || '确定';
      cancelBtn.textContent = opt.cancelText || '取消';
      okBtn.className = 'btn-primary ' + (opt.danger ? 'danger' : '');
      mask.classList.remove('hidden');
      function close(val) {
        mask.classList.add('hidden');
        okBtn.removeEventListener('click', onOk);
        cancelBtn.removeEventListener('click', onCancel);
        mask.removeEventListener('click', onMask);
        resolve(val);
      }
      function onOk() { close(true); }
      function onCancel() { close(false); }
      function onMask(e) { if (e.target === mask) close(false); }
      okBtn.addEventListener('click', onOk);
      cancelBtn.addEventListener('click', onCancel);
      mask.addEventListener('click', onMask);
    });
  }

  var SUBJ_CLASS = { '地理': 'geo', '历史': 'his', '道德与法治': 'mor' };
  function subjClass(s) { return SUBJ_CLASS[s] || 'gen'; }

  var ICONS = {
    solo: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h11a2 2 0 0 1 2 2v13H7a2 2 0 0 1-2-2V4zm2 2v11h9V6H7zm2 2h5v1.6H9V8zm0 3h5v1.6H9V11z" fill="currentColor"/><path d="M17 8h2v11a2 2 0 0 1-2 2H7v-2h10V8z" fill="currentColor" opacity=".55"/></svg>',
    pk: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h6v14H4V5zm10 0h6v14h-6V5z" fill="currentColor" opacity=".85"/><path d="M10.6 4h2.8v16h-2.8z" fill="currentColor" opacity=".35"/><circle cx="7" cy="9" r="1.4" fill="#fff"/><circle cx="17" cy="9" r="1.4" fill="#fff"/></svg>',
    bank: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.5C4 4.7 4.7 4 5.5 4H11v15H5.5A1.5 1.5 0 0 1 4 17.5v-12zM13 4h5.5c.8 0 1.5.7 1.5 1.5v12c0 .8-.7 1.5-1.5 1.5H13V4z" fill="currentColor" opacity=".8"/><path d="M12 4h1v15h-1z" fill="currentColor"/></svg>',
    wrong: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h9l4 4v14H6V3zm8 1.5V8h3.5L14 4.5zM8.2 11.2l1.3-1.3 2 2 3.4-3.4 1.3 1.3-4.7 4.7-3.3-3.3z" fill="currentColor" opacity=".9"/><path d="M9 17h6v1.5H9z" fill="currentColor" opacity=".5"/></svg>',
    back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.7 5.3 8 12l6.7 6.7 1.4-1.4L10.8 12l5.3-5.3z" fill="currentColor"/></svg>',
    check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9.2 16.4 4.8 12l1.4-1.4 3 3 8.6-8.6L19.2 6.4z" fill="currentColor"/></svg>',
    cross: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18.3 7.1 16.9 5.7 12 10.6 7.1 5.7 5.7 7.1 10.6 12l-4.9 4.9 1.4 1.4L12 13.4l4.9 4.9 1.4-1.4L13.4 12z" fill="currentColor"/></svg>'
  };
  function icon(name) { return ICONS[name] || ''; }

  var LETTERS = ['A', 'B', 'C', 'D'];

  global.UI = {
    $: $, $$: $$, esc: esc, toast: toast, confirm: confirmBox,
    subjClass: subjClass, icon: icon, LETTERS: LETTERS
  };
})(window);
