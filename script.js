(() => {
  'use strict';

  const CONFIG = window.MAZLOMA_CONFIG;
  if (!CONFIG || !Array.isArray(CONFIG.pages) || CONFIG.pages.length !== 5) {
    console.error('Mazloma configuration is missing or does not define five pages.');
    return;
  }

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const pages = CONFIG.pages;
  const slides = pages.map((page) => $(`[data-page="${page.id}"]`));
  const audio = $('#audio');
  const state = {
    currentIndex: 0,
    tourPlaying: false,
    segmentElapsed: 0,
    segmentStartedAt: 0,
    rafId: 0,
    dragging: false,
    scrubWasPlaying: false,
    muted: true,
    audioPlaying: false,
    audioReady: false,
    transitionToken: 0,
    slideAnimations: new Set(),
    videoLoaded: false,
    toastTimer: 0
  };

  const ui = {
    phoneBg: $('#phoneBg'),
    chromeDot: $('#chromeDot'),
    chromeLabel: $('#chromeLabel'),
    pageCounter: $('#pageCounter'),
    pillRail: $('#pillRail'),
    progressStrip: $('#progressStrip'),
    progressKnob: $('#progressKnob'),
    timelineTime: $('#timelineTime'),
    prevBtn: $('#prevBtn'),
    nextBtn: $('#nextBtn'),
    playBtn: $('#playBtn'),
    playIcon: $('#playIcon'),
    pauseIcon: $('#pauseIcon'),
    muteBtn: $('#muteBtn'),
    volIcon: $('#volIcon'),
    muteIcon: $('#muteIcon'),
    toast: $('#toast'),
    trackPlayBtn: null,
    trackPlayLabel: null,
    trackTime: null,
    trackProgress: null,
    trackProgressFill: null,
    trackCover: null,
    trackTitle: null,
    trackArtists: null,
    trackSelector: null
  };

  const musicTracks = Array.isArray(CONFIG.music.tracks) ? CONFIG.music.tracks : [];
  let currentTrackIndex = 0;
  let currentTrack = musicTracks[currentTrackIndex] || {};
  const MUSIC_INDEX = pages.findIndex((page) => page.id === 'music');
  const YOUTUBE_INDEX = pages.findIndex((page) => page.id === 'youtube');
  const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const SVG = {
    play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 5 11 7-11 7z"/></svg>',
    pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h4v14H7zM14 5h4v14h-4z"/></svg>',
    external: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9"/><path d="M18 13v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h5"/></svg>'
  };

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (char) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[char]);
  }

  function safeUrl(value) {
    try {
      const url = new URL(value, window.location.href);
      return (url.protocol === 'https:' || url.protocol === 'http:') ? url.href : '#';
    } catch (_) {
      return '#';
    }
  }

  function externalLink(url, label, className = 'action-link') {
    return `<a class="${className}" href="${escapeHtml(safeUrl(url))}" target="_blank" rel="noopener noreferrer">${label}</a>`;
  }

  function tagCloud(items, accent = false) {
    return `<div class="tag-cloud">${items.map((item) => `<span class="tag${accent ? ' accent-tag' : ''}">${escapeHtml(item)}</span>`).join('')}</div>`;
  }

  function socialIcon(name) {
    const icons = {
      discord: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7.5a13 13 0 0 1 10 0l1.5 9.2a10 10 0 0 1-4 1.8l-.9-1.4M10.4 17.1l-.9 1.4a10 10 0 0 1-4-1.8L7 7.5"/><path d="M9 13h.01M15 13h.01"/><path d="M8.5 14.5c2.3 1.4 4.7 1.4 7 0"/></svg>',
      youtube: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="4"/><path d="m10 9 5 3-5 3z"/></svg>',
      telegram: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3 11 17-7-4.6 16-4.1-5.1-3.1 2.5.4-5.1z"/><path d="m8.6 12.3 7-4.7"/></svg>',
      instagram: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="3.5" width="17" height="17" rx="5"/><circle cx="12" cy="12" r="3.7"/><path d="M17.7 6.7h.01"/></svg>'
    };
    return icons[name] || '';
  }

  function formatTime(seconds) {
    const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
    const whole = Math.floor(safe);
    const minutes = Math.floor(whole / 60);
    const remainder = whole % 60;
    return `${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`;
  }

  function formatDuration(seconds) {
    const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
    const whole = Math.ceil(safe - 1e-9);
    const minutes = Math.floor(whole / 60);
    const remainder = whole % 60;
    return `${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`;
  }

  function getPageDuration(index) {
    const page = pages[index];
    return page ? Math.max(0, Number(page.duration) || 0) : 0;
  }
  function getTotalDuration() {
    return pages.reduce((sum, _page, index) => sum + getPageDuration(index), 0);
  }

  function getCurrentLocalTime(now = performance.now()) {
    if (!state.tourPlaying) return Math.max(0, state.segmentElapsed);
    return Math.max(0, state.segmentElapsed + (now - state.segmentStartedAt) / 1000);
  }
  function getGlobalTime(now = performance.now()) {
    const before = pages.slice(0, state.currentIndex).reduce((sum, _page, index) => sum + getPageDuration(index), 0);
    const local = Math.min(getPageDuration(state.currentIndex), getCurrentLocalTime(now));
    return Math.min(getTotalDuration(), before + local);
  }

  function showMessage(message, duration = 2600) {
    if (!ui.toast) return;
    window.clearTimeout(state.toastTimer);
    ui.toast.textContent = message;
    ui.toast.classList.add('show');
    state.toastTimer = window.setTimeout(() => ui.toast.classList.remove('show'), duration);
  }

  function renderIntro() {
    const data = CONFIG.intro;
    $('#introContent').innerHTML = `
      <div class="intro-page">
        <p class="eyebrow">${escapeHtml(data.eyebrow)}</p>
        <div class="intro-hero">
          <div class="intro-heading-wrap">
            <h1 class="big-title" id="intro-heading">${escapeHtml(data.title)}</h1>
          </div>
          <div class="intro-profile"><img src="${escapeHtml(data.profileImage)}" alt="Mazloma editing profile artwork" decoding="async" fetchpriority="high"></div>
        </div>
        <p class="intro-bio">${escapeHtml(data.bio)}</p>
        <div class="stats-row" aria-label="Editing experience">
          <div class="stat-card"><span class="stat-value">${escapeHtml(data.experience.years)}</span><span class="stat-label">${escapeHtml(data.experience.yearsLabel)}</span></div>
          <div class="stat-card"><span class="stat-value">${escapeHtml(data.experience.professional)}</span><span class="stat-label">${escapeHtml(data.experience.professionalLabel)}</span></div>
        </div>
        <div class="content-block">
          <span class="micro-label">SOFTWARE / TOOLKIT</span>
          ${tagCloud(data.software, true)}
        </div>
        <div class="content-block">
          <span class="micro-label">WORK / DESIGN</span>
          ${tagCloud(data.otherWork)}
        </div>
        <div class="content-block">
          <span class="micro-label">FAVOURITE STYLES</span>
          ${tagCloud(data.styles, true)}
        </div>
        <blockquote class="philosophy">${escapeHtml(data.philosophy)}</blockquote>
      </div>`;
  }

  function renderMusic() {
    const data = CONFIG.music;
    const track = currentTrack;
    const selector = musicTracks.length > 1
      ? `<label class="track-selector-label" for="trackSelector">Select track<select class="track-selector" id="trackSelector">${musicTracks.map((item, index) => `<option value="${index}"${index === currentTrackIndex ? ' selected' : ''}>${escapeHtml(item.title)}</option>`).join('')}</select></label>`
      : '';
    $('#musicContent').innerHTML = `
      <div class="music-page">
        <p class="eyebrow">${escapeHtml(data.eyebrow)}</p>
        <div class="music-art-wrap"><img class="music-cover" id="musicCover" src="${escapeHtml(track.cover)}" alt="${escapeHtml(track.title)} cover art" decoding="async"></div>
        <div class="track-meta">
          <h1 class="track-title" id="music-heading">${escapeHtml(track.title)}</h1>
          <p class="track-artists">${escapeHtml(track.artists)}</p>
          ${selector}
        </div>
        <div class="track-panel">
          <div class="track-panel-top">
            <span class="track-time" id="trackTime">00:00 / ${formatDuration(track.duration)}</span>
          </div>
          <div class="track-progress" id="trackProgress" role="slider" tabindex="0" aria-label="Seek in ${escapeHtml(track.title)}" aria-valuemin="0" aria-valuemax="${Math.ceil(track.duration)}" aria-valuenow="0"><div class="track-progress-fill" id="trackProgressFill"></div></div>
          <div class="track-controls">
            <button class="track-play" id="trackPlayBtn" type="button" aria-label="Play ${escapeHtml(track.title)}">${SVG.play}<span id="trackPlayLabel">Play track</span></button>
          </div>
        </div>
      </div>`;

    ui.trackPlayBtn = $('#trackPlayBtn');
    ui.trackPlayLabel = $('#trackPlayLabel');
    ui.trackTime = $('#trackTime');
    ui.trackProgress = $('#trackProgress');
    ui.trackProgressFill = $('#trackProgressFill');
    ui.trackCover = $('#musicCover');
    ui.trackTitle = $('#music-heading');
    ui.trackArtists = $('.track-artists');
    ui.trackSelector = $('#trackSelector');
  }
  function renderYouTube() {
    const data = CONFIG.youtube;
    $('#youtubeContent').innerHTML = `
      <div class="youtube-page">
        <p class="eyebrow">${escapeHtml(data.eyebrow)}</p>
        <div class="channel-row">
          <div class="channel-avatar"><img src="${escapeHtml(data.profileImage)}" alt="Mazloma YouTube profile image" decoding="async"></div>
          <div><div class="channel-name" id="youtube-heading">${escapeHtml(data.title)}</div><div class="channel-handle">${escapeHtml(data.handle)}</div></div>
        </div>
        <p class="channel-description">${escapeHtml(data.description)}</p>
        <div class="video-frame" id="videoFrame">
          <img src="${escapeHtml(data.thumbnail)}" alt="Featured Mazloma edit video thumbnail" decoding="async">
          <button class="video-play" id="videoPlayButton" type="button" aria-label="Play featured video on this page">${SVG.play}</button>
        </div>
        <div class="video-caption"><strong>Featured edit</strong><span>Selected video / YouTube</span></div>
        ${tagCloud(data.styles, true)}
        <div class="channel-actions">
          ${externalLink(data.videoUrl, `Watch on YouTube ${SVG.external}`, 'action-link primary')}
          ${externalLink(data.channelUrl, `Visit channel ${SVG.external}`, 'action-link')}
        </div>
      </div>`;
  }

  function renderTelegram() {
    const data = CONFIG.telegram;
    $('#telegramContent').innerHTML = `
      <div class="telegram-page">
        <p class="eyebrow">${escapeHtml(data.eyebrow)}</p>
        <div class="telegram-profile-wrap">
          <div class="telegram-profile"><img src="${escapeHtml(data.profileImage)}" alt="Mazloma Telegram profile artwork" decoding="async"></div>
          <div><h1 class="telegram-title" id="telegram-heading">${escapeHtml(data.title)}</h1><div class="telegram-handle">${escapeHtml(data.handle)}</div></div>
        </div>
        <span class="daily-pill">${escapeHtml(data.contentType)} CHANNEL</span>
        <p class="telegram-copy">${escapeHtml(data.description)}</p>
        <div class="telegram-cta">${externalLink(data.url, `Open Telegram channel ${SVG.external}`, 'action-link primary')}</div>
      </div>`;
  }

  function renderContact() {
    const data = CONFIG.contact;
    const links = data.socials.map((social) => `
      <a class="social-link" href="${escapeHtml(safeUrl(social.url))}" target="_blank" rel="noopener noreferrer" aria-label="Open Mazloma ${escapeHtml(social.name)}">
        <span class="social-icon">${socialIcon(social.icon)}</span>
        <span class="social-copy"><span class="social-name">${escapeHtml(social.name)}</span><span class="social-detail">${escapeHtml(social.detail)}</span></span>
        <span class="social-arrow" aria-hidden="true">↗</span>
      </a>`).join('');
    $('#contactContent').innerHTML = `
      <div class="contact-page">
        <div class="contact-intro">
          <p class="eyebrow">${escapeHtml(data.eyebrow)}</p>
          <h1 class="big-title" id="contact-heading">${escapeHtml(data.title)}</h1>
          <p class="contact-description">${escapeHtml(data.description)}</p>
        </div>
        <div class="rule"></div>
        <div class="social-list">${links}</div>
      </div>`;
  }

  function buildContent() {
    renderIntro();
    renderMusic();
    renderYouTube();
    renderTelegram();
    renderContact();
  }

  const pills = [];
  const segments = [];
  let navController = null;
  // The committed page drives tour/timeline state; displayedIndex may temporarily preview a drag target.
  let displayedIndex = state.currentIndex;
  // Plain buttons used only if the Liquid Glass module is missing or fails.
  function createFallbackNavigation(root) {
    root.className = 'nav-fallback';
    root.removeAttribute('aria-roledescription');
    root.replaceChildren();
    const buttons = pages.map((page, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = page.label;
      button.addEventListener('click', () => navigateTo(index, { source: 'nav-fallback' }));
      root.appendChild(button);
      return button;
    });
    return {
      buttons,
      setActiveIndex(active) {
        buttons.forEach((button, index) => {
          if (index === active) button.setAttribute('aria-current', 'page');
          else button.removeAttribute('aria-current');
        });
      },
      setAudioPlaying() {}
    };
  }

  function createLiquidNavigation() {
    if (!window.MAZLOMA_LIQUID_NAV) throw new Error('Liquid Glass navigation module is unavailable.');
    const navItems = pages.map((page, index) => ({
      id: page.id,
      label: page.label,
      accent: page.accent,
      target: slides[index],
      requireTarget: true
    }));
    return window.MAZLOMA_LIQUID_NAV.create({
      root: ui.pillRail,
      items: navItems,
      visibleCount: 5,
      initialIndex: state.currentIndex,
      onSelect: (index, meta) => navigateTo(index, { source: meta && meta.source ? meta.source : 'nav' }),
      onPreview: (index, meta) => handleNavigationPreview(index, meta)
    });
  }

  function buildNavigation() {
    try {
      navController = createLiquidNavigation();
    } catch (error) {
      console.error('Mazloma: using fallback navigation.', error);
      navController = createFallbackNavigation(ui.pillRail);
    }
    pills.push(...navController.buttons);

    // Timeline segments are intentionally kept in their original, independent loop.
    pages.forEach((page, index) => {
      const segment = document.createElement('span');
      segment.className = 'seg';
      segment.style.setProperty('--seg-accent', page.accent);
      segment.title = `${page.label} · ${formatDuration(getPageDuration(index))}`;
      ui.progressStrip.insertBefore(segment, ui.progressKnob);
      segments.push(segment);
    });
    ui.progressStrip.setAttribute('aria-valuemax', String(Math.round(getTotalDuration())));
  }

  function resetSlides(activeIndex) {
    state.slideAnimations.forEach((animation) => {
      try { animation.cancel(); } catch (_) { /* animation may already be finished */ }
    });
    state.slideAnimations.clear();
    slides.forEach((slide, index) => {
      slide.classList.remove('active', 'exit-left', 'exit-right', 'enter-left', 'enter-right');
      slide.style.removeProperty('opacity');
      slide.style.removeProperty('transform');
      slide.style.removeProperty('visibility');
      slide.style.removeProperty('z-index');
      slide.style.removeProperty('pointer-events');
      const active = index === activeIndex;
      if (active) slide.classList.add('active');
      slide.setAttribute('aria-hidden', active ? 'false' : 'true');
    });
  }

  function transitionToPage(index, commit = true) {
    const target = Math.max(0, Math.min(pages.length - 1, index));
    const previous = displayedIndex;
    if (target === previous) {
      if (commit) state.currentIndex = target;
      return false;
    }

    const token = ++state.transitionToken;
    // Cancel and normalize any in-flight transition from the page actually on screen.
    resetSlides(previous);
    displayedIndex = target;
    if (commit) state.currentIndex = target;

    const outgoing = slides[previous];
    const incoming = slides[target];
    const forward = target > previous;
    const exitX = forward ? -18 : 18;
    const enterX = forward ? 18 : -18;

    outgoing.classList.remove('active');
    outgoing.style.visibility = 'visible';
    outgoing.style.pointerEvents = 'none';
    outgoing.style.zIndex = '2';

    incoming.classList.add('active');
    incoming.style.visibility = 'visible';
    incoming.style.pointerEvents = 'auto';
    incoming.style.zIndex = '3';
    incoming.setAttribute('aria-hidden', 'false');
    outgoing.setAttribute('aria-hidden', 'true');

    if (reducedMotion || typeof incoming.animate !== 'function' || typeof outgoing.animate !== 'function') {
      resetSlides(target);
      return true;
    }

    const options = {
      duration: 440,
      easing: 'cubic-bezier(.22,.9,.32,1)',
      fill: 'both'
    };
    const outAnimation = outgoing.animate([
      { opacity: 1, transform: 'translate3d(0,0,0) scale(1)' },
      { opacity: 0, transform: `translate3d(${exitX}px,0,0) scale(.994)` }
    ], options);
    const inAnimation = incoming.animate([
      { opacity: 0, transform: `translate3d(${enterX}px,0,0) scale(.994)` },
      { opacity: 1, transform: 'translate3d(0,0,0) scale(1)' }
    ], options);
    state.slideAnimations.add(outAnimation);
    state.slideAnimations.add(inAnimation);

    Promise.all([
      outAnimation.finished.catch(() => undefined),
      inAnimation.finished.catch(() => undefined)
    ]).then(() => {
      if (token !== state.transitionToken) return;
      resetSlides(target);
    });
    return true;
  }

  function updatePagePresentation(index) {
    const page = pages[index];
    document.documentElement.style.setProperty('--accent', page.accent);
    ui.phoneBg.style.setProperty('--page-bg-image', `url("${page.background}")`);
    ui.phoneBg.style.setProperty('--accent', page.accent);
    ui.chromeDot.style.background = page.accent;
    ui.chromeLabel.textContent = page.label;
    ui.chromeLabel.style.color = page.accent;
    ui.pageCounter.textContent = `${page.number}/05`;
  }

  function updateActivePage() {
    updatePagePresentation(state.currentIndex);
    if (navController) navController.setActiveIndex(state.currentIndex);
    renderControls();
    renderTimeline();
  }

  function renderControls() {
    const tourIsPlaying = state.tourPlaying;
    ui.playIcon.hidden = tourIsPlaying;
    ui.pauseIcon.hidden = !tourIsPlaying;
    const actionLabel = tourIsPlaying ? 'Pause page tour' : 'Play page tour';
    ui.playBtn.setAttribute('aria-label', actionLabel);
    ui.playBtn.title = actionLabel;
    ui.playBtn.setAttribute('aria-pressed', String(tourIsPlaying));
    ui.playBtn.dataset.mode = 'tour';

    ui.muteIcon.hidden = !state.muted;
    ui.volIcon.hidden = state.muted;
    ui.muteBtn.setAttribute('aria-label', state.muted ? 'Unmute music' : 'Mute music');
    ui.muteBtn.title = state.muted ? 'Unmute music' : 'Mute music';

    if (ui.trackPlayBtn) {
      const playing = state.audioPlaying;
      ui.trackPlayBtn.innerHTML = `${playing ? SVG.pause : SVG.play}<span id="trackPlayLabel">${playing ? 'Pause track' : 'Play track'}</span>`;
      ui.trackPlayBtn.setAttribute('aria-label', `${playing ? 'Pause' : 'Play'} ${currentTrack.title}`);
      ui.trackPlayBtn.setAttribute('aria-pressed', String(playing));
      ui.trackPlayBtn.disabled = !!audio.error;
    }
    updateMusicTabIndicator();
    renderTrackProgress();
  }
  function updateMusicTabIndicator() {
    if (MUSIC_INDEX < 0) return;
    if (navController) navController.setAudioPlaying(MUSIC_INDEX, state.audioPlaying);
    else {
      const musicPill = pills[MUSIC_INDEX];
      if (!musicPill) return;
      musicPill.dataset.audioPlaying = String(state.audioPlaying);
      musicPill.setAttribute('aria-label', state.audioPlaying ? 'Go to Music — audio is playing' : 'Go to Music');
    }
  }

  function renderTrackProgress() {
    if (!ui.trackTime || !ui.trackProgress || !ui.trackProgressFill) return;
    const duration = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : (currentTrack.duration || 0);
    const current = Math.max(0, Number.isFinite(audio.currentTime) ? audio.currentTime : 0);
    const ratio = duration ? Math.min(1, current / duration) : 0;
    ui.trackProgressFill.style.width = `${ratio * 100}%`;
    ui.trackTime.textContent = `${formatTime(current)} / ${formatDuration(duration)}`;
    ui.trackProgress.setAttribute('aria-valuemax', String(Math.ceil(duration)));
    ui.trackProgress.setAttribute('aria-valuenow', String(Math.floor(current)));
  }
  function renderTimeline(now = performance.now()) {
    if (!ui.progressStrip) return;
    const total = getTotalDuration();
    const currentPageTime = Math.min(getPageDuration(state.currentIndex), getCurrentLocalTime(now));
    const global = getGlobalTime(now);
    const pct = total > 0 ? (global / total) * 100 : 0;
    ui.progressKnob.style.left = `${Math.max(0, Math.min(100, pct))}%`;
    ui.progressKnob.style.borderColor = pages[state.currentIndex].accent;
    ui.timelineTime.textContent = `${formatTime(global)} / ${formatDuration(total)}`;
    ui.progressStrip.setAttribute('aria-valuemax', String(Math.round(total)));
    ui.progressStrip.setAttribute('aria-valuenow', String(Math.round(global)));
    ui.progressStrip.setAttribute('aria-valuetext', `${pages[state.currentIndex].label}, ${formatTime(currentPageTime)} of ${formatTime(getPageDuration(state.currentIndex))}`);

    let before = 0;
    segments.forEach((segment, index) => {
      const duration = getPageDuration(index);
      segment.style.flexGrow = String(Math.max(duration, .01));
      segment.style.setProperty('--seg-fill', index < state.currentIndex ? '100%' : index === state.currentIndex ? `${duration ? (currentPageTime / duration) * 100 : 0}%` : '0%');
      segment.title = `${pages[index].label} · ${formatTime(duration)}`;
      before += duration;
    });
  }

  function updateDurationFromMetadata() {
    if (!Number.isFinite(audio.duration) || audio.duration <= 0) return;
    state.audioReady = true;
    renderTrackProgress();
  }
  function stopFrameLoop() {
    if (state.rafId) cancelAnimationFrame(state.rafId);
    state.rafId = 0;
  }

  function ensureFrameLoop() {
    if (!state.rafId && state.tourPlaying) state.rafId = requestAnimationFrame(tick);
  }

  function tick(now) {
    state.rafId = 0;
    if (!state.tourPlaying || document.hidden) return;
    const elapsed = state.segmentElapsed + (now - state.segmentStartedAt) / 1000;
    if (elapsed >= getPageDuration(state.currentIndex)) {
      advanceAfterSegment();
      if (state.tourPlaying) ensureFrameLoop();
      return;
    }
    renderTimeline(now);
    renderTrackProgress();
    ensureFrameLoop();
  }
  function advanceAfterSegment() {
    if (state.currentIndex < pages.length - 1) {
      navigateTo(state.currentIndex + 1, { source: 'autoplay', preservePlayback: true });
      return;
    }
    if (CONFIG.site.loopToFirst) {
      navigateTo(0, { source: 'autoplay', preservePlayback: true });
    } else {
      state.segmentElapsed = getPageDuration(state.currentIndex);
      state.tourPlaying = false;
      stopFrameLoop();
      renderControls();
      renderTimeline();
    }
  }

  function handleTrackEnded() {
    state.audioPlaying = false;
    updateMusicTabIndicator();
    renderControls();
    renderTrackProgress();
  }
  function startTrack() {
    if (audio.error) {
      showMessage('The local MP3 could not be loaded. Check the file path in content.js.');
      return;
    }
    // Playback is always started from an explicit user gesture and starts audible.
    state.muted = false;
    audio.muted = false;
    if (!state.audioReady && audio.readyState === 0) audio.load();
    if (audio.ended || (Number.isFinite(audio.duration) && audio.currentTime >= audio.duration)) {
      try { audio.currentTime = 0; } catch (_) { /* metadata may still be loading */ }
    }
    renderControls();
    const request = audio.play();
    if (request && typeof request.then === 'function') {
      request.then(() => {
        state.audioPlaying = !audio.paused && !audio.ended;
        renderControls();
      }).catch(() => {
        state.audioPlaying = false;
        renderControls();
        renderTrackProgress();
        showMessage('The browser blocked audio playback. Tap Play track again.');
      });
    } else {
      state.audioPlaying = !audio.paused && !audio.ended;
      renderControls();
    }
  }
  function switchTrack(index) {
    if (!Number.isInteger(index) || index < 0 || index >= musicTracks.length || index === currentTrackIndex) return;
    const shouldResume = state.audioPlaying && !audio.paused;
    audio.pause();
    state.audioPlaying = false;
    currentTrackIndex = index;
    currentTrack = musicTracks[currentTrackIndex];
    state.audioReady = false;
    audio.src = currentTrack.audio;
    audio.preload = 'none';
    if (ui.trackCover) {
      ui.trackCover.src = currentTrack.cover;
      ui.trackCover.alt = `${currentTrack.title} cover art`;
    }
    if (ui.trackTitle) ui.trackTitle.textContent = currentTrack.title;
    if (ui.trackArtists) ui.trackArtists.textContent = currentTrack.artists;
    if (ui.trackProgress) {
      ui.trackProgress.setAttribute('aria-label', `Seek in ${currentTrack.title}`);
      ui.trackProgress.setAttribute('aria-valuemax', String(Math.ceil(currentTrack.duration || 0)));
    }
    if (ui.trackSelector) ui.trackSelector.value = String(currentTrackIndex);
    renderControls();
    if (shouldResume) startTrack();
  }

  function pauseTour() {
    if (!state.tourPlaying) return;
    state.segmentElapsed = Math.min(getPageDuration(state.currentIndex), getCurrentLocalTime());
    state.tourPlaying = false;
    stopFrameLoop();
    renderControls();
    renderTimeline();
  }
  function playTour() {
    state.tourPlaying = true;
    state.segmentStartedAt = performance.now();
    renderControls();
    ensureFrameLoop();
  }
  function toggleTour() {
    if (state.tourPlaying) pauseTour();
    else playTour();
  }

  function toggleBottomPlayback() {
    toggleTour();
  }
  function toggleTrackPlayback() {
    if (state.audioPlaying || !audio.paused) {
      audio.pause();
      state.audioPlaying = false;
      renderControls();
      return;
    }
    startTrack();
  }
  function handleNavigationPreview(index, meta = {}) {
    if (!meta || meta.source !== 'nav-drag') return;
    if (meta.phase === 'update' && Number.isInteger(index)) {
      if (index === displayedIndex) return;
      transitionToPage(index, false);
      updatePagePresentation(index);
      return;
    }
    if (meta.phase === 'cancel') {
      const committed = state.currentIndex;
      if (displayedIndex !== committed) transitionToPage(committed, false);
      updatePagePresentation(committed);
      return;
    }
    if (meta.phase === 'commit' && meta.targetIndex === state.currentIndex) {
      // A velocity-adjusted release may resolve back to the committed page.
      if (displayedIndex !== state.currentIndex) transitionToPage(state.currentIndex, false);
      updatePagePresentation(state.currentIndex);
    }
  }

  function navigateTo(index, options = {}) {
    const target = Math.max(0, Math.min(pages.length - 1, index));
    if (target === state.currentIndex) {
      if (displayedIndex !== target) {
        transitionToPage(target, false);
        updatePagePresentation(target);
      }
      return;
    }
    const wasPlaying = options.preservePlayback === true ? true : state.tourPlaying;
    const previous = state.currentIndex;

    transitionToPage(target);
    if (previous === YOUTUBE_INDEX && target !== YOUTUBE_INDEX) restoreYouTubePreview();
    state.segmentElapsed = 0;
    state.segmentStartedAt = performance.now();
    state.tourPlaying = wasPlaying;

    updateActivePage();
    if (state.tourPlaying) ensureFrameLoop();
    else stopFrameLoop();
    renderControls();
    renderTimeline();
  }
  function toggleMute() {
    state.muted = !state.muted;
    audio.muted = state.muted;
    renderControls();
  }

  function seekToGlobalTime(globalTime, keepPlaying = false) {
    const total = getTotalDuration();
    const targetTime = Math.max(0, Math.min(total, globalTime));
    let cursor = 0;
    let targetIndex = pages.length - 1;
    let localTime = getPageDuration(targetIndex);
    for (let index = 0; index < pages.length; index += 1) {
      const duration = getPageDuration(index);
      if (targetTime < cursor + duration || index === pages.length - 1) {
        targetIndex = index;
        localTime = Math.max(0, Math.min(duration, targetTime - cursor));
        break;
      }
      cursor += duration;
    }

    const previous = state.currentIndex;
    if (previous !== targetIndex) {
      transitionToPage(targetIndex);
      if (previous === YOUTUBE_INDEX && targetIndex !== YOUTUBE_INDEX) restoreYouTubePreview();
    }
    state.segmentElapsed = localTime;
    state.segmentStartedAt = performance.now();
    state.tourPlaying = false;
    stopFrameLoop();
    updateActivePage();
    if (keepPlaying) playTour();
    else {
      renderControls();
      renderTimeline();
    }
  }
  function seekFromClientX(clientX) {
    const rect = ui.progressStrip.getBoundingClientRect();
    if (!rect.width) return;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    seekToGlobalTime(ratio * getTotalDuration(), false);
  }

  function onTimelinePointerDown(event) {
    if (event.button !== undefined && event.button !== 0) return;
    state.dragging = true;
    state.scrubWasPlaying = state.tourPlaying;
    if (state.tourPlaying) pauseTour();
    ui.progressStrip.classList.add('dragging');
    if (ui.progressStrip.setPointerCapture && event.pointerId !== undefined) {
      try { ui.progressStrip.setPointerCapture(event.pointerId); } catch (_) { /* unsupported */ }
    }
    seekFromClientX(event.clientX);
    event.preventDefault();
  }

  function onTimelinePointerMove(event) {
    if (!state.dragging) return;
    seekFromClientX(event.clientX);
  }

  function onTimelinePointerUp() {
    if (!state.dragging) return;
    state.dragging = false;
    ui.progressStrip.classList.remove('dragging');
    const resume = state.scrubWasPlaying;
    state.scrubWasPlaying = false;
    if (resume) playTour();
  }

  function seekTrackFromClientX(clientX) {
    if (!Number.isFinite(audio.duration) || audio.duration <= 0) return;
    const rect = ui.trackProgress.getBoundingClientRect();
    if (!rect.width) return;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    audio.currentTime = ratio * audio.duration;
    renderTrackProgress();
    renderTimeline();
  }

  function bindVideoPlayButton() {
    const button = $('#videoPlayButton');
    if (!button || button.dataset.bound === 'true') return;
    button.dataset.bound = 'true';
    button.addEventListener('click', loadYouTubeEmbed);
  }

  function loadYouTubeEmbed() {
    if (state.videoLoaded) return;
    if (state.audioPlaying || !audio.paused) {
      audio.pause();
      state.audioPlaying = false;
      renderControls();
    }
    const frame = $('#videoFrame');
    if (!frame) return;
    const iframe = document.createElement('iframe');
    iframe.title = `Mazloma featured edit — ${CONFIG.youtube.title}`;
    iframe.loading = 'lazy';
    iframe.referrerPolicy = 'strict-origin-when-cross-origin';
    iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
    iframe.allowFullscreen = true;
    iframe.src = `https://www.youtube.com/embed/${encodeURIComponent(CONFIG.youtube.videoId)}?autoplay=1&rel=0`;
    const oldButton = $('#videoPlayButton', frame);
    if (oldButton) oldButton.remove();
    frame.appendChild(iframe);
    state.videoLoaded = true;
  }

  function restoreYouTubePreview() {
    const frame = $('#videoFrame');
    if (!frame) {
      state.videoLoaded = false;
      return;
    }
    frame.querySelectorAll('iframe').forEach((iframe) => iframe.remove());
    state.videoLoaded = false;
    if (!$('#videoPlayButton', frame)) {
      const button = document.createElement('button');
      button.className = 'video-play';
      button.id = 'videoPlayButton';
      button.type = 'button';
      button.setAttribute('aria-label', 'Play featured video on this page');
      button.innerHTML = SVG.play;
      frame.appendChild(button);
    }
    bindVideoPlayButton();
  }

  function attachEvents() {
    ui.prevBtn.addEventListener('click', () => navigateTo(state.currentIndex - 1, { source: 'transport' }));
    ui.nextBtn.addEventListener('click', () => navigateTo(state.currentIndex + 1, { source: 'transport' }));
    ui.playBtn.addEventListener('click', toggleBottomPlayback);
    ui.muteBtn.addEventListener('click', toggleMute);
    $('#brandHome').addEventListener('click', (event) => {
      event.preventDefault();
      navigateTo(0, { source: 'brand' });
    });

    bindVideoPlayButton();
    ui.trackPlayBtn?.addEventListener('click', toggleTrackPlayback);
    ui.trackSelector?.addEventListener('change', (event) => switchTrack(Number(event.target.value)));

    ui.progressStrip.addEventListener('pointerdown', onTimelinePointerDown);
    ui.progressStrip.addEventListener('pointermove', onTimelinePointerMove);
    ui.progressStrip.addEventListener('pointerup', onTimelinePointerUp);
    ui.progressStrip.addEventListener('pointercancel', onTimelinePointerUp);
    ui.progressStrip.addEventListener('lostpointercapture', onTimelinePointerUp);
    ui.progressStrip.addEventListener('keydown', (event) => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      const direction = event.key === 'ArrowRight' ? 1 : -1;
      seekToGlobalTime(getGlobalTime() + direction * 5, state.tourPlaying);
    });

    if (ui.trackProgress) {
      let seekingTrack = false;
      ui.trackProgress.addEventListener('pointerdown', (event) => {
        seekingTrack = true;
        if (ui.trackProgress.setPointerCapture) {
          try { ui.trackProgress.setPointerCapture(event.pointerId); } catch (_) { /* unsupported */ }
        }
        seekTrackFromClientX(event.clientX);
        event.preventDefault();
      });
      ui.trackProgress.addEventListener('pointermove', (event) => {
        if (seekingTrack) seekTrackFromClientX(event.clientX);
      });
      const endTrackSeek = () => { seekingTrack = false; };
      ui.trackProgress.addEventListener('pointerup', endTrackSeek);
      ui.trackProgress.addEventListener('pointercancel', endTrackSeek);
      ui.trackProgress.addEventListener('lostpointercapture', endTrackSeek);
      ui.trackProgress.addEventListener('keydown', (event) => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault();
        const direction = event.key === 'ArrowRight' ? 1 : -1;
        if (Number.isFinite(audio.duration)) audio.currentTime = Math.max(0, Math.min(audio.duration, audio.currentTime + direction * 5));
        renderTrackProgress();
        renderTimeline();
      });
    }

    window.addEventListener('keydown', (event) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      const target = event.target;
      const interactive = target && target.closest && target.closest('input, textarea, select, button, a, [contenteditable="true"], [role="slider"]');
      if (interactive) return;
      if (event.code === 'Space') {
        event.preventDefault();
        toggleTour();
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        navigateTo(state.currentIndex + 1, { source: 'keyboard' });
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        navigateTo(state.currentIndex - 1, { source: 'keyboard' });
      }
    });

    document.addEventListener('visibilitychange', () => {
      if (document.hidden && state.tourPlaying) pauseTour();
    });

    audio.addEventListener('loadedmetadata', updateDurationFromMetadata);
    audio.addEventListener('durationchange', updateDurationFromMetadata);
    audio.addEventListener('timeupdate', () => {
      renderTrackProgress();
      if (state.currentIndex === MUSIC_INDEX) renderTimeline();
    });
    audio.addEventListener('play', () => {
      state.audioPlaying = !audio.paused && !audio.ended;
      updateMusicTabIndicator();
      renderControls();
    });
    audio.addEventListener('pause', () => {
      state.audioPlaying = false;
      updateMusicTabIndicator();
      renderControls();
      renderTrackProgress();
    });
    audio.addEventListener('ended', handleTrackEnded);
    audio.addEventListener('error', () => {
      state.audioReady = false;
      state.audioPlaying = false;
      updateMusicTabIndicator();
      renderControls();
      showMessage('Could not load the MP3. Verify the track path in content.js.');
    });
  }

  function initializeAudio() {
    audio.src = currentTrack.audio;
    audio.preload = 'none';
    audio.muted = true;
  }
  function preloadVisualAssets() {
    const loader = $('#assetLoader');
    const brandPath = $('.avatar-image')?.getAttribute('src');
    const paths = [...new Set([
      ...pages.map((page) => page.background),
      CONFIG.intro.profileImage,
      CONFIG.youtube.profileImage,
      CONFIG.telegram.profileImage,
      ...CONFIG.music.tracks.map((track) => track.cover),
      CONFIG.youtube.thumbnail,
      brandPath
    ].filter(Boolean))];

    const preloadOne = (src) => new Promise((resolve) => {
      const image = new Image();
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        resolve({ src, loaded: image.naturalWidth > 0 });
      };
      image.onload = () => {
        if (typeof image.decode === 'function') image.decode().catch(() => undefined).finally(finish);
        else finish();
      };
      image.onerror = finish;
      image.src = src;
      if (image.complete) {
        if (image.naturalWidth > 0 && typeof image.decode === 'function') image.decode().catch(() => undefined).finally(finish);
        else finish();
      }
    });

    const allSettled = Promise.allSettled(paths.map(preloadOne));
    let timeoutId = 0;
    const deadline = new Promise((resolve) => { timeoutId = window.setTimeout(resolve, 6000); });
    Promise.race([allSettled, deadline]).then(() => {
      window.clearTimeout(timeoutId);
      if (loader) loader.classList.add('is-hidden');
      document.documentElement.classList.add('assets-ready');
    });
  }

  function installContentProtection() {
    const surface = $('.phone');
    if (!surface) return;

    $$('img', surface).forEach((image) => { image.draggable = false; });
    const isInteractive = (node) => !!(node && node.closest && node.closest(
      'a, button, input, textarea, select, [role="slider"], audio, video, iframe, [contenteditable="true"]'
    ));

    surface.addEventListener('contextmenu', (event) => {
      if (isInteractive(event.target)) return;
      if (event.target.closest('img, .page-content, .chrome, .bottom-chrome')) event.preventDefault();
    });

    surface.addEventListener('dragstart', (event) => {
      const image = event.target.closest && event.target.closest('img');
      if (image && !isInteractive(event.target)) event.preventDefault();
    });

    surface.addEventListener('copy', (event) => {
      const selection = window.getSelection && window.getSelection();
      const selectionNode = selection && selection.anchorNode;
      const selectionElement = selectionNode && (selectionNode.nodeType === 1 ? selectionNode : selectionNode.parentElement);
      if (isInteractive(event.target) || isInteractive(selectionElement)) return;
      if (selectionElement && surface.contains(selectionElement)) event.preventDefault();
    });
  }

  function initialize() {
    preloadVisualAssets(); // First, so a later error cannot leave the splash up.
    buildContent();
    buildNavigation();
    initializeAudio();
    attachEvents();
    installContentProtection();
    resetSlides(0);
    updateActivePage();
    renderControls();
    renderTimeline();
    updateMusicTabIndicator();
  }

  initialize();
})();
