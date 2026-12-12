(() => {
  const motionOff = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const loader = document.querySelector('.loader');
  let loaderTimer;
  const dismissLoader = () => {
    if (!loader || loader.classList.contains('done')) return;
    loader.classList.add('done');
    window.clearTimeout(loaderTimer);
  };
  if (loader && !motionOff) {
    loaderTimer = window.setTimeout(dismissLoader, 1050);
    ['pointerdown', 'keydown', 'touchstart'].forEach((eventName) => window.addEventListener(eventName, dismissLoader, { once: true, passive: true }));
  } else dismissLoader();

  const menuButton = document.querySelector('.menu-toggle');
  const nav = document.querySelector('.desktop-nav');
  if (menuButton && nav) {
    menuButton.addEventListener('click', () => {
      const expanded = menuButton.getAttribute('aria-expanded') === 'true';
      menuButton.setAttribute('aria-expanded', String(!expanded));
      menuButton.setAttribute('aria-label', expanded ? 'Open navigation' : 'Close navigation');
      nav.classList.toggle('open', !expanded);
    });
    nav.querySelectorAll('a').forEach((link) => link.addEventListener('click', () => {
      nav.classList.remove('open');
      menuButton.setAttribute('aria-expanded', 'false');
      menuButton.setAttribute('aria-label', 'Open navigation');
    }));
  }

  const featureInfo = {
    tape: {
      number: '01 — AR TAPE', title: 'Make distance|mean something.',
      description: 'Scan a surface, place two points in the live camera view, and read their tracked three-dimensional distance in metres and centimetres.',
      points: ['Place endpoints on detected surfaces', 'Read the live distance in metric units', 'Reset and measure another span'],
      cta: 'Start AR Tape'
    },
    draw: {
      number: '02 — AIR DRAW', title: 'Ideas without|a flat ending.',
      description: 'Hold the draw control and move your phone. Its tracked position and orientation place a live violet stroke in three-dimensional space.',
      points: ['Trace a stroke using tracked phone movement', 'Undo the last stroke or clear the drawing', 'Release to finish a stroke'],
      cta: 'Start Air Draw'
    },
    trail: {
      number: '03 — STARDUST TRAIL', title: 'Take the scenic|route home.',
      description: 'Start recording and walk naturally. AR-tracked phone positions create a golden path and calculate the distance covered in the session.',
      points: ['Record your tracked path in the room', 'See path length and trail points live', 'Pause, resume, or reset the route'],
      cta: 'Start Stardust Trail'
    }
  };
  const showcase = document.querySelector('.showcase');
  const tabs = [...document.querySelectorAll('.feature-tab')];
  function selectFeature(key, focus = false) {
    if (!featureInfo[key] || !showcase) return;
    const info = featureInfo[key];
    showcase.dataset.mode = key;
    showcase.querySelector('[data-copy-number]').textContent = info.number;
    const title = showcase.querySelector('[data-copy-title]');
    const [first, second] = info.title.split('|');
    title.innerHTML = `${first}<br /><span class="serif-italic">${second}</span>`;
    showcase.querySelector('[data-copy-description]').textContent = info.description;
    showcase.querySelector('[data-point-one]').textContent = info.points[0];
    showcase.querySelector('[data-point-two]').textContent = info.points[1];
    showcase.querySelector('[data-point-three]').textContent = info.points[2];
    showcase.querySelector('[data-feature-cta]').textContent = `${info.cta} ↗`;
    tabs.forEach((tab) => {
      const selected = tab.dataset.tab === key;
      tab.classList.toggle('active', selected);
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
    });
    if (focus) tabs.find((tab) => tab.dataset.tab === key)?.focus();
  }
  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => selectFeature(tab.dataset.tab));
    tab.addEventListener('keydown', (event) => {
      if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      let next = index;
      if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
      if (event.key === 'ArrowLeft') next = (index + tabs.length - 1) % tabs.length;
      if (event.key === 'Home') next = 0;
      if (event.key === 'End') next = tabs.length - 1;
      selectFeature(tabs[next].dataset.tab, true);
    });
  });
  document.querySelectorAll('.feature-card[data-feature]').forEach((card) => {
    card.addEventListener('click', () => selectFeature(card.dataset.feature));
  });

  // If the module cannot load (for example, the page was opened as file://),
  // keep the launch button informative instead of leaving it inert.
  const xrOverlay = document.querySelector('#xr-overlay');
  const xrStatus = document.querySelector('[data-xr-status]');
  const xrToast = document.querySelector('[data-xr-toast]');
  const xrExit = document.querySelector('[data-xr-exit]');
  const xrLaunch = document.querySelector('[data-feature-cta]');
  window.spatialPulseXRReady = window.spatialPulseXRReady === true;
  xrLaunch?.addEventListener('click', () => {
    if (window.spatialPulseXRReady) return;
    if (!xrOverlay) return;
    xrOverlay.hidden = false;
    document.body.classList.add('xr-active');
    const localFile = window.location.protocol === 'file:';
    xrStatus.textContent = localFile ? 'HTTPS REQUIRED' : 'AR ENGINE LOADING';
    xrToast.textContent = localFile
      ? 'Live AR needs an HTTPS link. Host these files, then open the link in Chrome on an ARCore-compatible Android phone.'
      : 'The AR engine did not load. Check the connection, reload, and try again.';
    xrToast.classList.add('visible');
  });
  xrExit?.addEventListener('click', () => {
    if (window.spatialPulseXRReady) return;
    xrOverlay.hidden = true;
    document.body.classList.remove('xr-active');
    xrToast.classList.remove('visible');
  });

  if ('IntersectionObserver' in window && !motionOff) {
    const revealObserver = new IntersectionObserver((entries, observer) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('visible');
        observer.unobserve(entry.target);
      });
    }, { threshold: 0.12 });
    document.querySelectorAll('.feature-card, .section-heading, .experience-head, .showcase, .closing-content').forEach((element) => {
      element.classList.add('reveal');
      revealObserver.observe(element);
    });
  }

  const heroArt = document.querySelector('.hero-art');
  const scene = document.querySelector('.hero-scene');
  if (heroArt && scene && !motionOff && window.matchMedia('(pointer: fine)').matches) {
    let frame = 0;
    heroArt.addEventListener('pointermove', (event) => {
      const rect = heroArt.getBoundingClientRect();
      const x = (event.clientX - rect.left) / rect.width - 0.5;
      const y = (event.clientY - rect.top) / rect.height - 0.5;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        scene.style.transform = `translate3d(${x * 9}px, ${y * 8}px, 0) rotateY(${x * 2.5}deg) rotateX(${y * -2}deg)`;
      });
    });
    heroArt.addEventListener('pointerleave', () => {
      cancelAnimationFrame(frame);
      scene.style.transform = '';
    });
  }
})();
