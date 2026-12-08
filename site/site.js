/* Gloo website: OS-aware downloads, live demo, compare slider, scroll reveals. No cookies. Cookie-free Cloudflare Web Analytics page counts; download links go through an anonymous, cookie-free counter (gloo-dl /get/). */
(function () {
  var host = location.hostname,
    owner = host.endsWith('.github.io') ? host.split('.')[0] : 'Haxxin2026',
    repo = (host.endsWith('.github.io') && location.pathname.split('/').filter(Boolean)[0]) || 'Sparkwire-companions';
  // text from GitHub's API is escaped before it goes into HTML
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  var gh = 'https://github.com/' + owner + '/' + repo,
    rel = gh + '/releases';
  document.querySelectorAll('[data-gh]').forEach(function (a) {
    a.href = gh;
  });
  // bug reports go to the Gloo inbox, not to GitHub (most students don't have a GitHub account)
  document.querySelectorAll('[data-gh-issues]').forEach(function (a) {
    a.href =
      'mailto:support@gloostudy.com?subject=' +
      encodeURIComponent('Gloo bug report') +
      '&body=' +
      encodeURIComponent('What happened:\n\nWhat you expected:\n\nYour computer (Mac or Windows) and Gloo version:\n');
  });
  document.querySelectorAll('[data-rel-link]').forEach(function (a) {
    a.href = rel;
  });

  var APPLE =
    '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M16.4 12.6c0-2.6 2.1-3.8 2.2-3.9-1.2-1.8-3.1-2-3.7-2-1.6-.2-3.1.9-3.9.9-.8 0-2-.9-3.4-.9-1.7 0-3.3 1-4.2 2.6-1.8 3.1-.5 7.7 1.3 10.2.9 1.2 1.9 2.6 3.2 2.6 1.3-.1 1.8-.8 3.3-.8 1.6 0 2 .8 3.4.8 1.4 0 2.3-1.3 3.1-2.5 1-1.4 1.4-2.8 1.4-2.9-.1 0-2.7-1-2.7-4.1zM13.9 5c.7-.9 1.2-2 1.1-3.2-1 0-2.3.7-3 1.6-.7.8-1.3 2-1.1 3.1 1.1.1 2.3-.6 3-1.5z"/></svg>';
  var WIN =
    '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3 5.5l7.5-1v7H3v-6zm0 13l7.5 1v-7H3v6zm8.5 1.1L21 21v-8.5h-9.5v7.1zm0-15.2v7.1H21V3l-9.5 1.4z"/></svg>';
  // download buttons go to the site's own download pages (gloostudy.com/download/...), which show the install steps and
  // start the file through the counter (gloo-dl.gloostudy.workers.dev/get/<platform>?from=site)
  var SLUG = { 'mac-arm64': 'download/mac/', 'mac-x64': 'download/mac-intel/', 'win-x64': 'download/windows/' };
  var P = {
    'mac-arm64': {
      file: 'Gloo-mac-arm64.dmg',
      label: 'Get for Mac',
      icon: APPLE,
      note: 'Any Mac, Apple Silicon or Intel (macOS 11 or newer)',
      steps: [
        'Open the download and drag <b>Gloo</b> into Applications.',
        'Open Gloo from Applications. macOS asks once if you want to open it; click <b>Open</b>.',
        'When Gloo asks to control your browser or see which window is in front, click <b>Allow</b>.',
      ],
    },
    'mac-x64': {
      file: 'Gloo-mac-x64.dmg',
      label: 'Get for Mac',
      icon: APPLE,
      note: 'Any Mac, Apple Silicon or Intel (macOS 11 or newer)',
      steps: [
        'Open the download and drag <b>Gloo</b> into Applications.',
        'Open Gloo from Applications. macOS asks once if you want to open it; click <b>Open</b>.',
        'When Gloo asks to control your browser or see which window is in front, click <b>Allow</b>.',
      ],
    },
    'win-x64': {
      file: 'Gloo-win-x64.exe',
      label: 'Get for Windows',
      icon: WIN,
      note: 'Windows 10 and 11',
      steps: [
        'Run the installer.',
        'If Windows says it protected your PC, click <b>More info</b>, then <b>Run anyway</b>.',
        'Gloo appears at the bottom of your screen. Its menu is in the system tray.',
      ],
    },
  };
  var ua = navigator.userAgent,
    mobile = /Android|iPhone|iPad|Mobile/i.test(ua) || (navigator.maxTouchPoints > 1 && /Mac/.test(ua) && screen.width < 1100);
  var cur = /Windows/i.test(ua) ? 'win-x64' : 'mac-arm64',
    release = null;
  if (/Mac/.test(ua) && !mobile) {
    try {
      var gl = document.createElement('canvas').getContext('webgl'),
        ext = gl && gl.getExtension('WEBGL_debug_renderer_info'),
        r = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : '';
      if (/Intel|AMD|Radeon/i.test(r)) cur = 'mac-x64'; // same universal app, stored under the Intel name
    } catch (e) {}
  }
  function render() {
    var p = P[cur],
      url = SLUG[cur];
    document.querySelectorAll('[data-dl]').forEach(function (a) {
      var dl = a.closest('#download');
      if (mobile && !dl) {
        a.href = 'app/';
        a.querySelector('[data-label]').textContent = 'Try it on your phone';
        a.querySelector('[data-icon]').innerHTML = '';
        return;
      }
      a.href = url;
      a.querySelector('[data-label]').textContent = p.label;
      a.querySelector('[data-icon]').innerHTML = p.icon;
    });
    document.querySelectorAll('.plats button').forEach(function (b) {
      var on = b.dataset.p === cur || (cur === 'mac-x64' && b.dataset.p === 'mac-arm64');
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    document.querySelector('[data-steps]').innerHTML = p.steps
      .map(function (s) {
        return '<li><span>' + s + '</span></li>';
      })
      .join('');
    var asset =
      release &&
      release.assets.filter(function (a) {
        return a.name === p.file;
      })[0];
    document.querySelector('[data-rel]').textContent = [
      release ? release.tag_name : '',
      p.note,
      asset ? Math.round(asset.size / 1e6) + ' MB' : '',
      downloads ? downloads.toLocaleString('en-US') + ' downloads' : '',
    ]
      .filter(Boolean)
      .join(' · ');
    document.querySelector('[data-meta]').innerHTML = mobile
      ? 'The desktop app is for Mac and Windows.'
      : 'Free · ' + (release ? esc(release.tag_name) + ' · ' : '') + p.note + ' · <a href="#download">Other platforms</a>';
  }
  document.querySelector('.plats').onclick = function (e) {
    var b = e.target.closest('button');
    if (b) {
      cur = b.dataset.p;
      render();
    }
  };
  render();
  // total installer downloads across every release (GitHub's public counts), cached for 10 minutes
  // so repeat visits don't use up GitHub's 60-requests-an-hour limit for anonymous calls
  var downloads = 0;
  try {
    var c = JSON.parse(sessionStorage.getItem('gloo-dl') || 'null');
    if (c && Date.now() - c.t < 6e5) downloads = c.n;
  } catch (e) {}
  if (!downloads)
    fetch('https://api.github.com/repos/' + owner + '/' + repo + '/releases?per_page=100')
      .then(function (r) {
        return r.ok ? r.json() : null;
      })
      .then(function (list) {
        if (!Array.isArray(list)) return;
        downloads = list.reduce(function (sum, r) {
          return (
            sum +
            (r.assets || []).reduce(function (s2, a) {
              return s2 + (/\.(dmg|exe)$/.test(a.name) ? a.download_count || 0 : 0);
            }, 0)
          );
        }, 0);
        try {
          sessionStorage.setItem('gloo-dl', JSON.stringify({ t: Date.now(), n: downloads }));
        } catch (e) {}
        render();
      })
      .catch(function () {});
  fetch('https://api.github.com/repos/' + owner + '/' + repo + '/releases/latest')
    .then(function (r) {
      return r.ok ? r.json() : null;
    })
    .then(function (j) {
      if (j && j.assets) {
        release = j;
        render();
      }
    })
    .catch(function () {});

  // live demo on desktop browsers, the 30-second video on phones
  var phone = window.matchMedia('(max-width:860px)').matches,
    frame = document.querySelector('.live'),
    vid = document.querySelector('.promo'),
    hint = document.querySelector('.hint');
  if (phone) {
    vid.preload = 'auto';
    // with reduced motion the video waits on its poster until the visitor presses play
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) vid.controls = true;
    else if (vid.play) vid.play().catch(function () {});
  } else if (frame) {
    frame.src = frame.dataset.src;
  }
  window.addEventListener('blur', function () {
    if (document.activeElement === frame && hint) hint.classList.add('gone');
  });

  // before / after slider
  var cmp = document.querySelector('[data-compare]');
  if (cmp) {
    var rg = cmp.querySelector('input');
    rg.addEventListener('input', function () {
      cmp.style.setProperty('--pos', rg.value + '%');
    });
  }

  // a thin line under the nav once you scroll
  var top = document.querySelector('.top');
  addEventListener(
    'scroll',
    function () {
      if (top) top.classList.toggle('scrolled', scrollY > 8);
    },
    { passive: true },
  );
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(
      function (es) {
        es.forEach(function (e) {
          if (e.isIntersecting) {
            e.target.classList.add('in');
            io.unobserve(e.target);
          }
        });
      },
      { rootMargin: '0px 0px -8% 0px' },
    );
    document.querySelectorAll('.reveal').forEach(function (el, i) {
      el.style.transitionDelay =
        (el.parentElement.querySelectorAll('.reveal').length > 1 ? Array.prototype.indexOf.call(el.parentElement.children, el) * 70 : 0) +
        'ms';
      io.observe(el);
    });
  } else
    document.querySelectorAll('.reveal').forEach(function (el) {
      el.classList.add('in');
    });
})();
