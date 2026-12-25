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
    musicAutoBlocked: false,
    tourPausedOnMusic: false,
    scrubAudioWasPlaying: false,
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
    prevArrow: $('#prevArrow'),
    nextArrow: $('#nextArrow'),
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
    trackState: null,
    trackTime: null,
    trackProgress: null,
    trackProgressFill: null,
    trackAvailability: null
  };

  const musicTrack = CONFIG.music.tracks[0];
  const MUSIC_INDEX = pages.findIndex((page) => page.id === 'music');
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
    if (!page) return 0;
    if (page.durationFromAudio && audio && Number.isFinite(audio.duration) && audio.duration > 0) {
      return audio.duration;
    }
    return Number(page.duration) || 0;
  }

  function getTotalDuration() {
    return pages.reduce((sum, _page, index) => sum + getPageDuration(index), 0);
  }

  function getCurrentLocalTime(now = performance.now()) {
    if (state.currentIndex === MUSIC_INDEX) {
      return Math.max(0, Number.isFinite(audio.currentTime) ? audio.currentTime : state.segmentElapsed);
    }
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
    const track = data.tracks[0];
    $('#musicContent').innerHTML = `
      <div class="music-page">
        <p class="eyebrow">${escapeHtml(data.eyebrow)}</p>
        <div class="music-art-wrap"><img class="music-cover" src="${escapeHtml(track.cover)}" alt="Flower In A Hurricane cover art" decoding="async"></div>
        <div class="track-meta">
          <h1 class="track-title" id="music-heading">${escapeHtml(track.title)}</h1>
          <p class="track-artists">${escapeHtml(track.artists)}</p>
        </div>
        <div class="track-panel">
          <div class="track-panel-top">
            <span class="track-state" id="trackState"><i class="track-state-dot"></i><span>LOCAL AUDIO / READY</span></span>
            <span class="track-time" id="trackTime">00:00 / ${formatDuration(track.duration)}</span>
          </div>
          <div class="track-progress" id="trackProgress" role="slider" tabindex="0" aria-label="Seek in Flower In A Hurricane" aria-valuemin="0" aria-valuemax="${Math.ceil(track.duration)}" aria-valuenow="0"><div class="track-progress-fill" id="trackProgressFill"></div></div>
          <div class="track-controls">
            <button class="track-play" id="trackPlayBtn" type="button" aria-label="Play Flower In A Hurricane">${SVG.play}<span id="trackPlayLabel">Play track</span></button>
            <span class="track-availability" id="trackAvailability">MP3 / LOCAL FILE</span>
          </div>
        </div>
        <p class="music-note">${escapeHtml(data.note)}</p>
      </div>`;

    ui.trackPlayBtn = $('#trackPlayBtn');
    ui.trackPlayLabel = $('#trackPlayLabel');
    ui.trackState = $('#trackState');
    ui.trackTime = $('#trackTime');
    ui.trackProgress = $('#trackProgress');
    ui.trackProgressFill = $('#trackProgressFill');
    ui.trackAvailability = $('#trackAvailability');
  }

  function renderYouTube() {
    const data = CONFIG.youtube;
    $('#youtubeContent').innerHTML = `
      <div class="youtube-page">
        <p class="eyebrow">${escapeHtml(data.eyebrow)}</p>
        <div class="channel-row">
          <div class="channel-avatar"><img src="${escapeHtml(data.profileImage)}" alt="Mazloma YouTube profile image" loading="lazy" decoding="async"></div>
          <div><div class="channel-name" id="youtube-heading">${escapeHtml(data.title)}</div><div class="channel-handle">${escapeHtml(data.handle)}</div></div>
        </div>
        <p class="channel-description">${escapeHtml(data.description)}</p>
        <div class="video-frame" id="videoFrame">
          <img src="${escapeHtml(data.thumbnail)}" alt="Featured Mazloma edit video thumbnail" loading="lazy" decoding="async">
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
          <div class="telegram-profile"><img src="${escapeHtml(data.profileImage)}" alt="Mazloma Telegram profile artwork" loading="lazy" decoding="async"></div>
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
  function buildNavigation() {
    pages.forEach((page, index) => {
      const pill = document.createElement('button');
      pill.type = 'button';
      pill.className = 'pill';
      pill.style.setProperty('--pill-accent', page.accent);
      pill.dataset.pageIndex = String(index);
      pill.setAttribute('aria-label', `Go to ${page.label}`);
      pill.innerHTML = `<span class="pill-dot"></span><span>${escapeHtml(page.label)}</span>`;
      pill.addEventListener('click', () => navigateTo(index, { source: 'pill' }));
      ui.pillRail.appendChild(pill);
      pills.push(pill);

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

  function transitionToPage(index) {
    const target = Math.max(0, Math.min(pages.length - 1, index));
    const previous = state.currentIndex;
    if (target === previous) return false;

    const token = ++state.transitionToken;
    // Cancel and normalize any in-flight transition before starting another.
    resetSlides(previous);
    state.currentIndex = target;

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

  function updateActivePage() {
    const currentPage = pages[state.currentIndex];
    document.documentElement.style.setProperty('--accent', currentPage.accent);
    ui.phoneBg.style.setProperty('--page-bg-image', `url("${currentPage.background}")`);
    ui.phoneBg.style.setProperty('--accent', currentPage.accent);
    ui.chromeDot.style.background = currentPage.accent;
    ui.chromeLabel.textContent = currentPage.label;
    ui.chromeLabel.style.color = currentPage.accent;
    ui.pageCounter.textContent = `${currentPage.number}/05`;

    pills.forEach((pill, index) => {
      const active = index === state.currentIndex;
      pill.classList.toggle('active', active);
      if (active) pill.setAttribute('aria-current', 'page');
      else pill.removeAttribute('aria-current');
    });

    const activePill = pills[state.currentIndex];
    if (activePill && ui.pillRail) {
      const target = activePill.offsetLeft - (ui.pillRail.clientWidth - activePill.offsetWidth) / 2;
      ui.pillRail.scrollTo({ left: Math.max(0, target), behavior: reducedMotion ? 'auto' : 'smooth' });
    }
    renderControls();
    renderTimeline();
  }

  function renderControls() {
    const musicPageActive = state.currentIndex === MUSIC_INDEX;
    const isPlaying = musicPageActive ? state.audioPlaying : state.tourPlaying;
    ui.playIcon.hidden = isPlaying;
    ui.pauseIcon.hidden = !isPlaying;
    const actionLabel = musicPageActive
      ? (isPlaying ? 'Pause music' : 'Play music')
      : (isPlaying ? 'Pause page tour' : 'Play page tour');
    ui.playBtn.setAttribute('aria-label', actionLabel);
    ui.playBtn.title = actionLabel;
    ui.playBtn.setAttribute('aria-pressed', String(isPlaying));
    ui.playBtn.dataset.mode = musicPageActive ? 'audio' : 'tour';

    ui.muteIcon.hidden = !state.muted;
    ui.volIcon.hidden = state.muted;
    ui.muteBtn.setAttribute('aria-label', state.muted ? 'Unmute music' : 'Mute music');
    ui.muteBtn.title = state.muted ? 'Unmute music' : 'Mute music';

    if (ui.trackPlayBtn) {
      const playing = state.audioPlaying;
      ui.trackPlayBtn.innerHTML = `${playing ? SVG.pause : SVG.play}<span id="trackPlayLabel">${playing ? 'Pause track' : 'Play track'}</span>`;
      ui.trackPlayBtn.setAttribute('aria-label', `${playing ? 'Pause' : 'Play'} ${musicTrack.title}`);
      ui.trackPlayBtn.setAttribute('aria-pressed', String(playing));
      ui.trackPlayBtn.disabled = !!audio.error;
    }
    renderTrackProgress();
  }

  function renderTrackProgress() {
    if (!ui.trackTime || !ui.trackProgress || !ui.trackProgressFill) return;
    const duration = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : (musicTrack.duration || 0);
    const current = Math.max(0, Number.isFinite(audio.currentTime) ? audio.currentTime : 0);
    const ratio = duration ? Math.min(1, current / duration) : 0;
    ui.trackProgressFill.style.width = `${ratio * 100}%`;
    ui.trackTime.textContent = `${formatTime(current)} / ${formatDuration(duration)}`;
    ui.trackProgress.setAttribute('aria-valuemax', String(Math.round(duration)));
    ui.trackProgress.setAttribute('aria-valuenow', String(Math.round(current)));
    if (ui.trackAvailability && state.audioReady) ui.trackAvailability.textContent = 'MP3 / READY';
    if (ui.trackState) {
      const label = audio.error ? 'AUDIO UNAVAILABLE' : (!audio.paused && !audio.ended ? 'NOW PLAYING' : 'LOCAL AUDIO / READY');
      const span = ui.trackState.querySelector('span');
      if (span) span.textContent = label;
    }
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
    segments.forEach((segment, index) => {
      segment.title = `${pages[index].label} · ${formatDuration(getPageDuration(index))}`;
    });
    ui.progressStrip.setAttribute('aria-valuemax', String(Math.round(getTotalDuration())));
    renderTimeline();
    renderTrackProgress();
    if (ui.trackAvailability) ui.trackAvailability.textContent = `MP3 / ${formatDuration(audio.duration)}`;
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

    if (state.currentIndex === MUSIC_INDEX) {
      if (audio.paused || audio.ended) {
        state.tourPlaying = false;
        state.segmentElapsed = Number.isFinite(audio.currentTime) ? audio.currentTime : 0;
        renderControls();
        renderTimeline(now);
        return;
      }
      if (Number.isFinite(audio.duration) && audio.currentTime >= audio.duration) {
        handleTrackEnded();
        return;
      }
    } else {
      const elapsed = state.segmentElapsed + (now - state.segmentStartedAt) / 1000;
      if (elapsed >= getPageDuration(state.currentIndex)) {
        advanceAfterSegment();
        if (state.tourPlaying) ensureFrameLoop();
        return;
      }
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
    state.segmentElapsed = getPageDuration(MUSIC_INDEX);
    if (state.currentIndex === MUSIC_INDEX && state.tourPlaying && MUSIC_INDEX < pages.length - 1) {
      // A tour-driven track advances to YouTube only after its real ended event.
      navigateTo(MUSIC_INDEX + 1, { source: 'track-ended', preservePlayback: true });
    } else {
      state.tourPlaying = false;
      state.tourPausedOnMusic = false;
      stopFrameLoop();
      renderControls();
      renderTimeline();
    }
  }

  function startTrack(autoStart = false) {
    if (state.currentIndex !== MUSIC_INDEX) return;
    if (audio.error) {
      showMessage('The local MP3 could not be loaded. Check the file path in content.js.');
      return;
    }
    if (autoStart) {
      state.tourPlaying = true;
      state.tourPausedOnMusic = false;
    }
    audio.muted = state.muted;
    if (!state.audioReady && audio.readyState === 0) audio.load();
    const request = audio.play();
    if (request && typeof request.then === 'function') {
      request.then(() => {
        state.musicAutoBlocked = false;
        state.audioPlaying = !audio.paused && !audio.ended;
        if (autoStart) state.tourPlaying = true;
        renderControls();
        if (state.tourPlaying) ensureFrameLoop();
      }).catch(() => {
        state.audioPlaying = false;
        if (autoStart) {
          state.tourPlaying = false;
          state.tourPausedOnMusic = true;
        }
        state.musicAutoBlocked = true;
        stopFrameLoop();
        renderControls();
        renderTimeline();
        if (autoStart) showMessage('Music playback was blocked. Tap “Play track” to continue the page tour.');
        else showMessage('The browser blocked audio playback. Tap Play track again.');
      });
    } else {
      state.audioPlaying = !audio.paused && !audio.ended;
      renderControls();
      if (state.tourPlaying) ensureFrameLoop();
    }
  }

  function pauseTour() {
    const wasPlaying = state.tourPlaying;
    if (state.currentIndex === MUSIC_INDEX && wasPlaying) {
      state.tourPausedOnMusic = true;
    }
    state.tourPlaying = false;
    if (state.currentIndex === MUSIC_INDEX) {
      audio.pause();
      state.audioPlaying = false;
      state.segmentElapsed = Number.isFinite(audio.currentTime) ? audio.currentTime : state.segmentElapsed;
    } else {
      state.segmentElapsed = getCurrentLocalTime();
    }
    stopFrameLoop();
    renderControls();
    renderTimeline();
  }

  function playTour() {
    state.tourPausedOnMusic = false;
    if (state.currentIndex === MUSIC_INDEX) {
      state.tourPlaying = true;
      startTrack(true);
      return;
    }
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
    if (state.currentIndex !== MUSIC_INDEX) {
      toggleTour();
      return;
    }
    if (state.audioPlaying || !audio.paused) {
      if (state.tourPlaying) pauseTour();
      else {
        audio.pause();
        state.audioPlaying = false;
        renderControls();
        renderTimeline();
      }
      return;
    }
    if (state.tourPausedOnMusic) playTour();
    else startTrack(false);
  }

  function toggleTrackPlayback() {
    if (state.audioPlaying || !audio.paused) {
      if (state.tourPlaying) pauseTour();
      else {
        audio.pause();
        state.audioPlaying = false;
        renderControls();
        renderTimeline();
      }
      return;
    }
    if (state.tourPausedOnMusic) playTour();
    else startTrack(false);
  }

  function navigateTo(index, options = {}) {
    const target = Math.max(0, Math.min(pages.length - 1, index));
    if (target === state.currentIndex) return;
    const wasPlaying = options.preservePlayback === true ? true : state.tourPlaying;
    const previous = state.currentIndex;

    transitionToPage(target);
    state.segmentElapsed = 0;
    state.segmentStartedAt = performance.now();

    if (previous === MUSIC_INDEX && target !== MUSIC_INDEX) {
      state.tourPausedOnMusic = false;
    }
    if (target !== MUSIC_INDEX) {
      audio.pause();
      state.audioPlaying = false;
    }
    if (target === MUSIC_INDEX) {
      // Keep the last seek position when returning; restart only after the actual track ended.
      if (audio.ended || (Number.isFinite(audio.duration) && audio.currentTime >= audio.duration)) {
        try { audio.currentTime = 0; } catch (_) { /* metadata may still be loading */ }
      }
      state.segmentElapsed = Number.isFinite(audio.currentTime) ? audio.currentTime : 0;
    }

    updateActivePage();
    if (wasPlaying) {
      state.tourPlaying = true;
      if (target === MUSIC_INDEX) startTrack(true);
      else {
        state.tourPausedOnMusic = false;
        state.segmentStartedAt = performance.now();
        renderControls();
        ensureFrameLoop();
      }
    } else {
      state.tourPlaying = false;
      stopFrameLoop();
      renderControls();
      renderTimeline();
    }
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
      if (targetTime <= cursor + duration || index === pages.length - 1) {
        targetIndex = index;
        localTime = Math.max(0, Math.min(duration, targetTime - cursor));
        break;
      }
      cursor += duration;
    }

    const previous = state.currentIndex;
    if (previous !== targetIndex) {
      transitionToPage(targetIndex);
      if (targetIndex !== MUSIC_INDEX) {
        audio.pause();
        state.audioPlaying = false;
        state.tourPausedOnMusic = false;
      } else {
        audio.pause();
        state.audioPlaying = false;
        state.tourPausedOnMusic = false;
        try { audio.currentTime = localTime; } catch (_) { /* wait for audio metadata */ }
      }
    } else if (targetIndex === MUSIC_INDEX) {
      try { audio.currentTime = localTime; } catch (_) { /* wait for audio metadata */ }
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
    state.scrubAudioWasPlaying = state.audioPlaying && !state.tourPlaying;
    if (state.tourPlaying) pauseTour();
    else if (state.audioPlaying) {
      audio.pause();
      state.audioPlaying = false;
      renderControls();
    }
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
    else if (state.scrubAudioWasPlaying && state.currentIndex === MUSIC_INDEX) startTrack(false);
    state.scrubAudioWasPlaying = false;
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

  function loadYouTubeEmbed() {
    if (state.videoLoaded) return;
    const frame = $('#videoFrame');
    if (!frame) return;
    const iframe = document.createElement('iframe');
    iframe.title = `Mazloma featured edit — ${CONFIG.youtube.title}`;
    iframe.loading = 'lazy';
    iframe.referrerPolicy = 'strict-origin-when-cross-origin';
    iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
    iframe.allowFullscreen = true;
    iframe.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(CONFIG.youtube.videoId)}?autoplay=1&rel=0`;
    const oldButton = $('#videoPlayButton', frame);
    if (oldButton) oldButton.remove();
    frame.appendChild(iframe);
    state.videoLoaded = true;
  }

  function attachEvents() {
    ui.prevArrow.addEventListener('click', () => navigateTo(state.currentIndex - 1, { source: 'arrow' }));
    ui.nextArrow.addEventListener('click', () => navigateTo(state.currentIndex + 1, { source: 'arrow' }));
    ui.prevBtn.addEventListener('click', () => navigateTo(state.currentIndex - 1, { source: 'transport' }));
    ui.nextBtn.addEventListener('click', () => navigateTo(state.currentIndex + 1, { source: 'transport' }));
    ui.playBtn.addEventListener('click', toggleBottomPlayback);
    ui.muteBtn.addEventListener('click', toggleMute);
    $('#brandHome').addEventListener('click', (event) => {
      event.preventDefault();
      navigateTo(0, { source: 'brand' });
    });

    $('#videoPlayButton')?.addEventListener('click', loadYouTubeEmbed);
    ui.trackPlayBtn?.addEventListener('click', toggleTrackPlayback);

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
      state.musicAutoBlocked = false;
      renderControls();
      if (state.tourPlaying) ensureFrameLoop();
    });
    audio.addEventListener('pause', () => {
      state.audioPlaying = false;
      if (state.currentIndex === MUSIC_INDEX && state.tourPlaying && !audio.ended) {
        state.segmentElapsed = Number.isFinite(audio.currentTime) ? audio.currentTime : state.segmentElapsed;
        state.tourPlaying = false;
        state.tourPausedOnMusic = true;
        stopFrameLoop();
      }
      renderControls();
      renderTimeline();
    });
    audio.addEventListener('ended', handleTrackEnded);
    audio.addEventListener('error', () => {
      state.audioReady = false;
      state.audioPlaying = false;
      if (state.tourPlaying && state.currentIndex === MUSIC_INDEX) state.tourPausedOnMusic = true;
      state.tourPlaying = false;
      stopFrameLoop();
      if (ui.trackAvailability) ui.trackAvailability.textContent = 'MP3 / LOAD ERROR';
      if (ui.trackState) {
        const span = ui.trackState.querySelector('span');
        if (span) span.textContent = 'AUDIO UNAVAILABLE';
      }
      renderControls();
      showMessage('Could not load the MP3. Verify Assets/Music/flower-in-a-hurricane.mp3.');
    });
  }

  function initializeAudio() {
    audio.src = musicTrack.audio;
    audio.preload = 'metadata';
    audio.muted = true;
    audio.load();
  }

  function initialize() {
    buildContent();
    buildNavigation();
    initializeAudio();
    attachEvents();
    resetSlides(0);
    updateActivePage();
    renderControls();
    renderTimeline();
  }

  initialize();
})();
