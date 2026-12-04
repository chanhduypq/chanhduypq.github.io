(function () {
  'use strict';
  if (window.__homeTabsWired) return;
  window.__homeTabsWired = true;

  function setHomeIntro(which) {
    document.querySelectorAll('[data-home-intro], [data-home-note]').forEach(function (node) {
      node.hidden = node.getAttribute('data-home-intro') !== which && node.getAttribute('data-home-note') !== which;
    });
  }

  function selectedTab(target) {
    return target && target.id === 'home-tab-other' ? 'other' : 'math';
  }

  document.addEventListener('shown.bs.tab', function (event) {
    if (event.target && event.target.id && event.target.id.indexOf('home-tab-') === 0) {
      setHomeIntro(selectedTab(event.target));
    }
  });

  document.addEventListener('click', function (event) {
    var tab = event.target.closest && event.target.closest('#home-tab-math, #home-tab-other');
    if (tab) setHomeIntro(selectedTab(tab));
  });

  setHomeIntro(document.querySelector('#home-tab-other.active') ? 'other' : 'math');
}());
