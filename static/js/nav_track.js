/* Gom "Lịch sử" và "Năng lực" vào menu con theo dõi. */
(function () {
  'use strict';
  var KEYS = ['history', 'capability'];      // thứ tự đúng trong menu con

  function stray(bar, key) {
    var found = null;
    Array.prototype.forEach.call(bar.children, function (el) {
      if (!found && el.getAttribute('data-nav') === key) found = el;
    });
    return found;
  }

  function adopt() {
    var bar = document.querySelector('.navbar-main');
    var ul = document.getElementById('nav-track-menu');
    if (!bar || !ul) return;
    var moved = false;
    KEYS.forEach(function (key) {
      var node = stray(bar, key);
      if (!node) return;
      var holder = document.createElement('li');
      holder.appendChild(node);
      ul.appendChild(holder);
      moved = true;
    });
    if (!moved) return;
    var parent = document.getElementById('nav-track');
    if (parent) parent.style.display = '';
  }

  function watch() {
    adopt();
    var bar = document.querySelector('.navbar-main');
    if (bar && typeof MutationObserver === 'function') {
      new MutationObserver(adopt).observe(bar, { childList: true });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', watch);
  } else {
    watch();
  }
})();
