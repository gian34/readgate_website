(() => {
  const root = document.documentElement;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const KEY = 'readgate-lang-handoff';
  const EASE = 'cubic-bezier(.22, 1, .36, 1)';
  const norm = (path) => path.replace(/(\/index)?\.html$/, '').replace(/\/$/, '') || '/';

  let handoff = null;
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY));
    sessionStorage.removeItem(KEY);
    if (saved && saved.path === norm(location.pathname) && Date.now() - saved.at < 10000) handoff = saved;
  } catch {}

  let fromSite = false;
  try { fromSite = new URL(document.referrer).origin === location.origin; } catch {}
  const visit = performance.getEntriesByType('navigation')[0];
  const settledArrival = fromSite || handoff || visit?.type === 'back_forward';

  if (handoff) root.classList.add('lang-switch');
  if (!reduce && !settledArrival) root.classList.add('intro');
  if (!reduce && 'IntersectionObserver' in window) root.classList.add('motion-ready');

  const header = () => document.querySelector('body > header');
  const content = () => document.querySelector('main') || document.querySelector('.wrap');
  const headerBottom = () => header()?.getBoundingClientRect().bottom ?? 0;
  const maxScroll = () => document.documentElement.scrollHeight - window.innerHeight;

  const pathTo = (el, scope) => {
    const path = [];
    while (el !== scope) {
      const parent = el.parentElement;
      if (!parent) return null;
      path.unshift([...parent.children].indexOf(el));
      el = parent;
    }
    return path;
  };

  const place = () => {
    if (window.scrollY < 4) return { top: true };
    const max = maxScroll();
    const scope = content();
    const el = document.elementFromPoint(window.innerWidth / 2, (headerBottom() + window.innerHeight) / 2);
    const trail = scope && el && scope.contains(el) ? pathTo(el, scope) : null;
    return { trail, tag: el?.tagName, offset: el?.getBoundingClientRect().top ?? 0, ratio: max > 0 ? window.scrollY / max : 0 };
  };

  const scrollToSpot = (spot) => {
    let el = content();
    for (const i of spot.trail ?? []) el = el?.children[i];
    let y = spot.ratio * maxScroll();
    if (spot.trail && el?.tagName === spot.tag) y = window.scrollY + el.getBoundingClientRect().top - spot.offset;
    window.scrollTo({ top: Math.max(0, y), behavior: 'instant' });
    window.dispatchEvent(new Event('scroll'));
    return window.scrollY;
  };

  const restore = () => {
    const spot = handoff;
    handoff = null;
    if (!spot || spot.top) return;
    let landed = scrollToSpot(spot);
    document.fonts?.ready.then(() => {
      if (Math.abs(window.scrollY - landed) < 2) landed = scrollToSpot(spot);
    });
  };

  const showInView = () => {
    if (!settledArrival || !root.classList.contains('motion-ready')) return;
    for (const el of document.querySelectorAll('.reveal')) {
      const box = el.getBoundingClientRect();
      if (box.top < window.innerHeight && box.bottom > 0) el.classList.add('is-in', 'is-shown');
    }
  };

  let settled = false;
  const settle = () => {
    if (settled || document.readyState === 'loading') return;
    settled = true;
    restore();
    showInView();
  };
  window.addEventListener('pagereveal', settle);

  const markLanguage = (lang) => {
    for (const link of document.querySelectorAll('.lang a')) {
      if (link.lang === lang) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
  };

  window.addEventListener('pageshow', (event) => {
    if (event.persisted) markLanguage(root.lang);
  });

  const warmed = new Set();
  const warm = (event) => {
    const link = event.target.closest?.('.lang a:not([aria-current])');
    if (!link || warmed.has(link.href)) return;
    warmed.add(link.href);
    const hint = document.createElement('link');
    hint.rel = 'prefetch';
    hint.href = link.href;
    document.head.append(hint);
  };

  const switchLanguage = (event) => {
    const link = event.target.closest('.lang a[href]');
    if (!link || event.defaultPrevented) return;
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const url = new URL(link.href, location.href);
    if (url.origin !== location.origin) return;
    event.preventDefault();
    if (link.getAttribute('aria-current') === 'page') return;
    try {
      sessionStorage.setItem(KEY, JSON.stringify({ ...place(), path: norm(url.pathname), at: Date.now() }));
    } catch {}
    markLanguage(link.lang);
    window.setTimeout(() => location.assign(url.href), reduce ? 0 : 180);
  };

  const reveal = () => {
    if (!root.classList.contains('motion-ready')) return;
    const io = new IntersectionObserver((entries) => {
      let n = 0;
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.style.setProperty('--d', `${n++ * 80}ms`);
        entry.target.classList.add('is-in');
        io.unobserve(entry.target);
      }
    }, { rootMargin: '0px 0px -8% 0px' });
    for (const el of document.querySelectorAll('.reveal:not(.is-in)')) io.observe(el);
  };

  const animateHeight = (details, from, to, done) => {
    details.style.overflow = 'hidden';
    const run = details.animate({ height: [`${from}px`, `${to}px`] }, { duration: 320, easing: EASE });
    details._run = run;
    run.onfinish = () => {
      details._run = null;
      details.style.overflow = '';
      done?.();
    };
    run.oncancel = () => { details.style.overflow = ''; };
  };

  const fadeBody = (details, summary, opacity, timing) => {
    for (const run of details._fades ?? []) run.cancel();
    details._fades = [...details.children]
      .filter((el) => el !== summary)
      .map((el) => el.animate({ opacity }, { easing: 'ease-out', ...timing }));
  };

  const toggleDetails = (details, summary) => {
    const current = details.offsetHeight;
    details._run?.cancel();
    if (details.open && !details.classList.contains('is-closing')) {
      details.classList.add('is-closing');
      const closed = summary.offsetHeight + details.offsetHeight - details.clientHeight;
      fadeBody(details, summary, [1, 0], { duration: 160, fill: 'forwards' });
      animateHeight(details, current, closed, () => {
        details.open = false;
        details.classList.remove('is-closing');
        for (const run of details._fades) run.cancel();
      });
    } else {
      details.classList.remove('is-closing');
      details.open = true;
      fadeBody(details, summary, [0, 1], { duration: 280, delay: 60, fill: 'backwards' });
      animateHeight(details, current, details.offsetHeight);
    }
  };

  const smoothDetails = () => {
    if (reduce || !('animate' in Element.prototype)) return;
    for (const details of document.querySelectorAll('details')) {
      const summary = details.querySelector(':scope > summary');
      if (!summary) continue;
      summary.addEventListener('click', (event) => {
        event.preventDefault();
        toggleDetails(details, summary);
      });
    }
  };

  const start = () => {
    settle();
    document.addEventListener('click', switchLanguage);
    document.addEventListener('pointerover', warm);
    document.addEventListener('focusin', warm);
    document.addEventListener('touchstart', warm, { passive: true });
    reveal();
    smoothDetails();
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();
