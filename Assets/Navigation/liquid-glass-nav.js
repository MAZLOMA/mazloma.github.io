/* Mazloma v0.3 — connected Liquid Glass navigation controller. */
(() => {
  'use strict';

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const validAccent = (value) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);

  function validateItems(items) {
    if (!Array.isArray(items) || items.length < 1 || items.length > 10) {
      throw new RangeError('Liquid navigation requires between 1 and 10 configured items.');
    }
    const ids = new Set();
    items.forEach((item, index) => {
      if (!item || typeof item.id !== 'string' || !item.id.trim()) {
        throw new TypeError(`Navigation item ${index + 1} is missing a valid id.`);
      }
      if (ids.has(item.id)) throw new TypeError(`Duplicate navigation id: ${item.id}`);
      ids.add(item.id);
      if (typeof item.label !== 'string' || !item.label.trim()) {
        throw new TypeError(`Navigation item ${item.id} is missing a label.`);
      }
      if (!validAccent(item.accent)) {
        throw new TypeError(`Navigation item ${item.id} has an invalid accent color.`);
      }
      if (item.target && !(item.target instanceof Element)) {
        throw new TypeError(`Navigation item ${item.id} has an invalid content target.`);
      }
      if (item.requireTarget && !item.target) {
        throw new TypeError(`Navigation item ${item.id} is missing its content target.`);
      }
    });
    return items;
  }

  function create(options = {}) {
    const root = options.root;
    if (!(root instanceof HTMLElement)) throw new TypeError('Liquid navigation root element is required.');
    const items = validateItems(options.items);
    const visibleLimit = Number.isInteger(options.visibleCount) ? options.visibleCount : 5;
    if (visibleLimit < 1 || visibleLimit > 5) throw new RangeError('Visible item count must be between 1 and 5.');
    const visibleCount = Math.min(visibleLimit, items.length);
    const onSelect = typeof options.onSelect === 'function' ? options.onSelect : () => {};
    const onPreview = typeof options.onPreview === 'function' ? options.onPreview : () => {};
    const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const controllerAbort = new AbortController();
    const { signal } = controllerAbort;
    let activeIndex = clamp(Number.isInteger(options.initialIndex) ? options.initialIndex : 0, 0, items.length - 1);
    let position = activeIndex;
    let slotWidth = 0;
    let pad = 6;
    let resizeObserver = null;
    let rafId = 0;
    let pendingPosition = null;
    let drag = null;
    let suppressPointerClickUntil = 0;
    let emittedPreviewIndex = activeIndex;
    let destroyed = false;

    root.classList.add('liquid-nav');
    root.setAttribute('aria-label', root.getAttribute('aria-label') || 'Choose a page');
    root.setAttribute('aria-roledescription', 'Liquid Glass page navigation');
    root.innerHTML = `
      <div class="liquid-nav__track-glass" aria-hidden="true"></div>
      <div class="liquid-nav__viewport">
        <div class="liquid-nav__base-track"></div>
      </div>
      <div class="liquid-nav__lens" aria-hidden="true">
        <span class="liquid-nav__lens-base"></span>
        <span class="liquid-nav__lens-label-clip"><span class="liquid-nav__mirror-track" aria-hidden="true"></span></span>
      </div>
      <span class="liquid-nav__status" aria-live="polite"></span>`;

    const baseTrack = root.querySelector('.liquid-nav__base-track');
    const mirrorTrack = root.querySelector('.liquid-nav__mirror-track');
    const status = root.querySelector('.liquid-nav__status');
    const buttons = [];
    const mirrorLabels = [];

    items.forEach((item, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'liquid-nav__button';
      button.dataset.pageIndex = String(index);
      button.dataset.pageId = item.id;
      button.style.setProperty('--lg-item-accent', item.accent);
      button.setAttribute('aria-label', `Go to ${item.label}`);
      button.tabIndex = index === activeIndex ? 0 : -1;
      const meter = item.id === 'music'
        ? '<span class="liquid-nav__music-meter" aria-hidden="true"><i></i><i></i><i></i></span>'
        : '';
      button.innerHTML = `<span class="liquid-nav__button-label">${escapeText(item.label)}</span>${meter}`;
      button.addEventListener('click', () => {
        if (destroyed) return;
        selectIndex(index, 'nav-click', false);
      }, { signal });
      baseTrack.appendChild(button);
      buttons.push(button);

      const mirror = document.createElement('span');
      mirror.className = 'liquid-nav__mirror-label';
      mirror.style.setProperty('--lg-item-accent', item.accent);
      const mirrorMeter = item.id === 'music'
        ? '<span class="liquid-nav__music-meter" aria-hidden="true"><i></i><i></i><i></i></span>'
        : '';
      mirror.innerHTML = `<span class="liquid-nav__mirror-text">${escapeText(item.label)}</span>${mirrorMeter}`;
      mirror.setAttribute('aria-hidden', 'true');
      mirrorTrack.appendChild(mirror);
      mirrorLabels.push(mirror);
    });

    function escapeText(value) {
      return String(value).replace(/[&<>"']/g, (char) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
      })[char]);
    }

    function getWindowStart(pos) {
      const maxStart = Math.max(0, items.length - visibleCount);
      return clamp(pos - Math.floor(visibleCount / 2), 0, maxStart);
    }

    function measure() {
      if (destroyed) return;
      const width = root.clientWidth;
      const style = window.getComputedStyle(root);
      pad = Number.parseFloat(style.getPropertyValue('--lg-pad')) || 6;
      const innerWidth = Math.max(0, width - (pad * 2));
      slotWidth = innerWidth / visibleCount;
      root.style.setProperty('--lg-slot', `${slotWidth}px`);
      render(position, false);
    }

    function render(pos, animate = true, windowOverride = null) {
      if (destroyed || !slotWidth) return;
      position = clamp(pos, 0, items.length - 1);
      const maxStart = Math.max(0, items.length - visibleCount);
      const windowStart = Number.isFinite(windowOverride)
        ? clamp(windowOverride, 0, maxStart)
        : getWindowStart(position);
      const localPosition = position - windowStart;
      const lensShift = localPosition * slotWidth;
      root.style.setProperty('--lg-window-offset', `${-windowStart * slotWidth}px`);
      root.style.setProperty('--lg-mirror-offset', `${-position * slotWidth}px`);
      root.style.setProperty('--lg-lens-shift', `${lensShift}px`);
      root.style.setProperty('--lg-lens-in-track', `${position * slotWidth}px`);
      const previewIndex = clamp(Math.round(position), 0, items.length - 1);
      root.dataset.activeIndex = String(activeIndex);
      root.dataset.previewIndex = String(previewIndex);
      if (reduceMotion) root.classList.add('is-no-transition');
      else if (!animate && !root.classList.contains('is-dragging')) {
        root.classList.add('is-no-transition');
        requestAnimationFrame(() => root.classList.remove('is-no-transition'));
      } else root.classList.remove('is-no-transition');
    }

    function updateRovingFocus(focusIndex = null) {
      buttons.forEach((button, index) => {
        const selected = index === activeIndex;
        button.tabIndex = selected ? 0 : -1;
        if (selected) button.setAttribute('aria-current', 'page');
        else button.removeAttribute('aria-current');
      });
      if (focusIndex !== null && buttons[focusIndex]) buttons[focusIndex].focus({ preventScroll: true });
    }

    function selectIndex(index, source, moveFocus) {
      const target = clamp(Math.round(index), 0, items.length - 1);
      if (target === activeIndex) {
        render(activeIndex, true);
        if (moveFocus) updateRovingFocus(target);
        return;
      }
      activeIndex = target;
      updateRovingFocus(moveFocus ? target : null);
      status.textContent = `${items[target].label} selected`;
      render(activeIndex, true);
      onSelect(target, { source, item: items[target] });
    }

    function focusSelect(index, source) {
      const target = clamp(index, 0, items.length - 1);
      selectIndex(target, source, true);
    }

    function cancelScheduledFrame() {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = 0;
      pendingPosition = null;
    }

    function emitDragPreview(pos) {
      if (!drag || !drag.moved) return;
      const previewIndex = clamp(Math.round(pos), 0, items.length - 1);
      if (previewIndex === emittedPreviewIndex) return;
      emittedPreviewIndex = previewIndex;
      onPreview(previewIndex, {
        source: 'nav-drag',
        phase: 'update',
        position: pos,
        previewIndex,
        item: items[previewIndex],
        committedIndex: activeIndex
      });
    }

    function flushScheduledRender() {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = 0;
      if (pendingPosition) {
        const pending = pendingPosition;
        pendingPosition = null;
        render(pending.position, false, pending.windowStart);
        emitDragPreview(pending.position);
      }
    }

    function scheduleRender(pos, windowStart) {
      pendingPosition = { position: pos, windowStart };
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        if (pendingPosition) {
          const pending = pendingPosition;
          pendingPosition = null;
          render(pending.position, false, pending.windowStart);
          emitDragPreview(pending.position);
        }
      });
    }

    function clearDragState() {
      cancelScheduledFrame();
      drag = null;
      root.classList.remove('is-dragging', 'is-pressed');
    }

    function cancelDrag(restoreCommitted = true, reason = 'cancel') {
      if (!drag) return;
      const pointerId = drag.pointerId;
      const hadPreview = drag.moved;
      const positionAtCancel = drag.position;
      clearDragState();
      try {
        if (root.hasPointerCapture(pointerId)) root.releasePointerCapture(pointerId);
      } catch (_) { /* capture may already have been released */ }
      if (restoreCommitted) render(activeIndex, true);
      emittedPreviewIndex = activeIndex;
      if (hadPreview) {
        onPreview(null, {
          source: 'nav-drag',
          phase: 'cancel',
          reason,
          position: positionAtCancel,
          committedIndex: activeIndex
        });
      }
    }

    function onPointerDown(event) {
      root.classList.remove('is-keyboard-focus');
      if (destroyed || drag || !event.isPrimary || (event.button !== undefined && event.button !== 0)) return;
      if (!(event.target instanceof Element) || !event.target.closest('.liquid-nav__lens')) return;
      const rect = root.getBoundingClientRect();
      const localX = event.clientX - rect.left;
      drag = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        lastX: event.clientX,
        lastTime: performance.now(),
        velocity: 0,
        startPosition: activeIndex,
        position: activeIndex,
        startWindow: getWindowStart(activeIndex),
        startLocal: activeIndex - getWindowStart(activeIndex),
        windowStart: getWindowStart(activeIndex),
        slot: slotWidth,
        moved: false,
        cancelled: false,
        localX
      };
      root.classList.add('is-pressed');
      try { root.setPointerCapture(event.pointerId); } catch (_) { /* fallback: pointer events still bubble */ }
    }

    function onPointerMove(event) {
      if (!drag || event.pointerId !== drag.pointerId) return;
      const dx = event.clientX - drag.startX;
      const dy = event.clientY - drag.startY;
      if (!drag.moved && Math.abs(dx) < 6) {
        if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx) * 1.15) cancelDrag(true);
        return;
      }
      if (!drag.moved) {
        if (Math.abs(dy) > Math.abs(dx) * 1.15) {
          cancelDrag(true);
          return;
        }
        drag.moved = true;
        root.classList.add('is-dragging');
        root.classList.remove('is-pressed');
      }
      const now = performance.now();
      const deltaTime = Math.max(1, now - drag.lastTime);
      drag.velocity = (event.clientX - drag.lastX) / deltaTime;
      drag.lastX = event.clientX;
      drag.lastTime = now;
      drag.position = clamp(drag.startPosition + (dx / Math.max(1, drag.slot)), 0, items.length - 1);
      const maxLocal = visibleCount - 1;
      const localPosition = clamp(drag.startLocal + (dx / Math.max(1, drag.slot)), 0, maxLocal);
      drag.windowStart = clamp(drag.position - localPosition, 0, Math.max(0, items.length - visibleCount));
      scheduleRender(drag.position, drag.windowStart);
      if (event.cancelable && event.pointerType !== 'touch') event.preventDefault();
    }

    function onPointerUp(event) {
      if (!drag || event.pointerId !== drag.pointerId) return;
      flushScheduledRender();
      const completed = drag.moved;
      let target = activeIndex;
      if (completed) {
        target = Math.round(drag.position);
        if (Math.abs(drag.velocity) >= 0.45) target += Math.sign(drag.velocity);
        target = clamp(target, 0, items.length - 1);
      }
      const pointerId = drag.pointerId;
      if (completed) {
        onPreview(null, {
          source: 'nav-drag',
          phase: 'commit',
          position: drag.position,
          targetIndex: target,
          committedIndex: activeIndex,
          velocity: drag.velocity
        });
      }
      clearDragState();
      try {
        if (root.hasPointerCapture(pointerId)) root.releasePointerCapture(pointerId);
      } catch (_) { /* capture may already be released */ }
      if (completed) {
        suppressPointerClickUntil = performance.now() + 420;
        selectIndex(target, 'nav-drag', false);
      } else {
        render(activeIndex, true);
      }
      emittedPreviewIndex = activeIndex;
    }

    function onPointerCancel(event) {
      if (drag && (event.pointerId === undefined || event.pointerId === drag.pointerId)) {
        cancelDrag(true, event.type || 'pointercancel');
      }
    }

    function onFocusIn(event) {
      if (event.target instanceof HTMLButtonElement && event.target.matches(':focus-visible')) {
        root.classList.add('is-keyboard-focus');
      }
    }

    function onFocusOut(event) {
      if (!root.contains(event.relatedTarget)) root.classList.remove('is-keyboard-focus');
    }

    function onKeyDown(event) {
      if (!(event.target instanceof HTMLButtonElement) || !root.contains(event.target)) return;
      const focusedIndex = Number(event.target.dataset.pageIndex);
      if (!Number.isInteger(focusedIndex)) return;
      const rtl = window.getComputedStyle(root).direction === 'rtl';
      let target = null;
      if (event.key === 'ArrowRight') target = focusedIndex + (rtl ? -1 : 1);
      else if (event.key === 'ArrowLeft') target = focusedIndex + (rtl ? 1 : -1);
      else if (event.key === 'Home') target = 0;
      else if (event.key === 'End') target = items.length - 1;
      if (target === null) return;
      event.preventDefault();
      focusSelect(target, 'nav-keyboard');
    }

    function onClickCapture(event) {
      if (performance.now() > suppressPointerClickUntil) return;
      if (event.detail > 0 && event.target instanceof Element && event.target.closest('.liquid-nav__lens')) {
        event.preventDefault();
        event.stopPropagation();
      }
    }

    root.addEventListener('pointerdown', onPointerDown, { signal });
    root.addEventListener('pointermove', onPointerMove, { signal });
    root.addEventListener('pointerup', onPointerUp, { signal });
    root.addEventListener('pointercancel', onPointerCancel, { signal });
    root.addEventListener('lostpointercapture', onPointerCancel, { signal });
    root.addEventListener('keydown', onKeyDown, { signal });
    root.addEventListener('focusin', onFocusIn, { signal });
    root.addEventListener('focusout', onFocusOut, { signal });
    root.addEventListener('click', onClickCapture, { capture: true, signal });
    if ('ResizeObserver' in window) {
      resizeObserver = new ResizeObserver(() => {
        if (drag) cancelDrag(true);
        measure();
      });
      resizeObserver.observe(root);
    } else {
      window.addEventListener('resize', () => { if (drag) cancelDrag(true); measure(); }, { signal, passive: true });
    }
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && drag) cancelDrag(true, 'visibility-hidden');
    }, { signal });
    window.addEventListener('blur', () => {
      if (drag) cancelDrag(true, 'window-blur');
    }, { signal });

    function setActiveIndex(index, config = {}) {
      if (!Number.isInteger(index) || index < 0 || index >= items.length) return false;
      activeIndex = index;
      if (drag) cancelDrag(false, 'external-selection');
      emittedPreviewIndex = index;
      updateRovingFocus(null);
      render(activeIndex, config.immediate !== true);
      return true;
    }

    function setAudioPlaying(index, playing) {
      const button = buttons[index];
      if (!button) return;
      button.dataset.audioPlaying = String(Boolean(playing));
      const item = items[index];
      button.setAttribute('aria-label', playing ? `Go to ${item.label} — audio is playing` : `Go to ${item.label}`);
      const mirror = mirrorLabels[index];
      if (mirror) mirror.dataset.audioPlaying = String(Boolean(playing));
    }

    function destroy() {
      if (destroyed) return;
      destroyed = true;
      if (drag) cancelDrag(true, 'destroy');
      cancelScheduledFrame();
      if (resizeObserver) resizeObserver.disconnect();
      controllerAbort.abort();
      root.replaceChildren();
      root.classList.remove('liquid-nav', 'is-dragging', 'is-pressed', 'is-no-transition', 'is-keyboard-focus');
      root.removeAttribute('aria-roledescription');
      root.removeAttribute('data-active-index');
      root.removeAttribute('data-preview-index');
      ['--lg-slot','--lg-window-offset','--lg-mirror-offset','--lg-lens-shift','--lg-lens-in-track'].forEach((name) => root.style.removeProperty(name));
    }

    measure();
    updateRovingFocus(null);
    render(activeIndex, false);

    return Object.freeze({
      buttons,
      setActiveIndex,
      setAudioPlaying,
      getActiveIndex: () => activeIndex,
      getVisibleCount: () => visibleCount,
      getItemCount: () => items.length,
      getGeometry: () => ({ slotWidth, pad, visibleCount, windowStart: getWindowStart(position), position }),
      destroy
    });
  }

  window.MAZLOMA_LIQUID_NAV = Object.freeze({ create, validateItems });
})();
