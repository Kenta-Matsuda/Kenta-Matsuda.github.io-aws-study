/**
 * Google Analytics 4 (page views) for the static pages: exam guides, trust and privacy.
 * index.html carries the same tag inline because js/analytics.js needs window.gtag before the
 * app modules run. tests/growth-analytics.spec.mjs keeps the two in step.
 *
 * Production host only, so local dev, forks and Playwright runs don't count as visits.
 */
(function () {
  if (location.hostname !== 'kenta-matsuda.github.io') return;
  var id = 'G-HGYPRYH7Q1';
  var script = document.createElement('script');
  script.async = true;
  script.src = 'https://www.googletagmanager.com/gtag/js?id=' + id;
  document.head.appendChild(script);
  window.dataLayer = window.dataLayer || [];
  window.gtag = function () { window.dataLayer.push(arguments); };
  window.gtag('js', new Date());
  window.gtag('config', id);
})();
