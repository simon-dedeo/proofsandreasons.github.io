/* Shared host selector for proofsandreasons.io.
 * Uses ganesha (photos.proofsandreasons.io) whenever reachable for this visitor,
 * falling back transparently to the ekphrasis.samos.ai mirror otherwise.
 * Result is cached in sessionStorage for 5 minutes so page transitions are instant.
 * Optional query override for testing: ?host=primary or ?host=mirror
 */
(function (w, d) {
  "use strict";
  var PRIMARY = "https://photos.proofsandreasons.io";
  var MIRROR = "https://ekphrasis.samos.ai";
  var CACHE_KEY = "pr_host_v1";
  var CACHE_TTL_MS = 5 * 60 * 1000;
  var PROBE_TIMEOUT_MS = 2200;
  // Paths that only exist on ganesha and must never be rewritten to the mirror.
  var SKIP_PREFIXES = [
    "/akdeniz/visitors.html",
    "/reddit-archive/dumps-2022/"
  ];

  function isSkipped(url) {
    if (typeof url !== "string" || url.indexOf(PRIMARY) !== 0) return true;
    var rest = url.slice(PRIMARY.length) || "/";
    for (var i = 0; i < SKIP_PREFIXES.length; i++) {
      if (rest.indexOf(SKIP_PREFIXES[i]) === 0) return true;
    }
    return false;
  }

  function rewriteUrl(url, origin) {
    if (origin === PRIMARY || isSkipped(url)) return url;
    return origin + url.slice(PRIMARY.length);
  }

  function readCache() {
    try {
      var q = new URLSearchParams(w.location.search).get("host");
      if (q === "primary") return PRIMARY;
      if (q === "mirror") return MIRROR;
    } catch (e) {}
    try {
      var raw = w.sessionStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      var obj = JSON.parse(raw);
      if (obj && (obj.o === PRIMARY || obj.o === MIRROR) && (Date.now() - obj.t) < CACHE_TTL_MS) {
        return obj.o;
      }
    } catch (e) {}
    return null;
  }

  function writeCache(origin) {
    try {
      w.sessionStorage.setItem(CACHE_KEY, JSON.stringify({ o: origin, t: Date.now() }));
    } catch (e) {}
  }

  function probePrimary() {
    var cached = readCache();
    if (cached) return Promise.resolve(cached);
    return new Promise(function (resolve) {
      var done = false;
      var ctrl = (typeof AbortController !== "undefined") ? new AbortController() : null;
      var timer = setTimeout(function () {
        if (done) return;
        done = true;
        if (ctrl) try { ctrl.abort(); } catch (e) {}
        writeCache(MIRROR);
        resolve(MIRROR);
      }, PROBE_TIMEOUT_MS);
      var opts = { mode: "no-cors", cache: "no-store" };
      if (ctrl) opts.signal = ctrl.signal;
      fetch(PRIMARY + "/golden.js?_=" + Date.now(), opts).then(function () {
        if (done) return;
        done = true;
        clearTimeout(timer);
        writeCache(PRIMARY);
        resolve(PRIMARY);
      }).catch(function () {
        if (done) return;
        done = true;
        clearTimeout(timer);
        writeCache(MIRROR);
        resolve(MIRROR);
      });
    });
  }

  function rewriteDOM(origin) {
    if (origin === PRIMARY) return;
    var i, el, v;
    var links = d.querySelectorAll('a[href^="' + PRIMARY + '"]');
    for (i = 0; i < links.length; i++) {
      el = links[i];
      v = el.getAttribute("href");
      if (!isSkipped(v)) {
        el.setAttribute("href", rewriteUrl(v, origin));
        if (el.textContent && el.textContent.trim() === "photos.proofsandreasons.io") {
          el.textContent = "ekphrasis.samos.ai";
        }
      }
    }
    var imgs = d.querySelectorAll('img[src^="' + PRIMARY + '"]');
    for (i = 0; i < imgs.length; i++) {
      el = imgs[i];
      v = el.getAttribute("src");
      if (!isSkipped(v)) el.setAttribute("src", rewriteUrl(v, origin));
    }
    // Rewrite copy-paste curl snippets (e.g. base=https://photos.proofsandreasons.io/...)
    var pres = d.querySelectorAll("pre");
    for (i = 0; i < pres.length; i++) {
      el = pres[i];
      if (el.textContent && el.textContent.indexOf(PRIMARY + "/") !== -1) {
        el.textContent = el.textContent.split(PRIMARY + "/").join(origin + "/");
      }
    }
  }

  var resolved = null;
  var p = probePrimary().then(function (origin) {
    resolved = origin;
    if (d.readyState === "loading") {
      d.addEventListener("DOMContentLoaded", function () { rewriteDOM(origin); });
    } else {
      rewriteDOM(origin);
    }
    return origin;
  });

  w.PR_HOST = {
    PRIMARY: PRIMARY,
    MIRROR: MIRROR,
    promise: p,
    ready: function (fn) { return p.then(fn); },
    url: function (u) { return rewriteUrl(u, resolved || PRIMARY); }
  };
})(window, document);
