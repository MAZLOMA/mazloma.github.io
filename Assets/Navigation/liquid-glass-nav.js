/* Mazloma v0.3 — connected Liquid Glass navigation controller. */
(() => {
  'use strict';

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const validAccent = (value) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);

  // Glisse 1.0.4-inspired material tuning, kept internal: no public settings UI.
  const MAZLOMA_GLASS_CONFIG = Object.freeze({
    dispersion: 1.40,
    zoom: 1.29,
    frost: 0.0,
    bend: 1.70,
    depth: 0.50,
    size: 150
  });
  const SPRING_REST = Object.freeze({ stiffness: 240, damping: 26 });
  const SWELL_PRESS = Object.freeze({ stiffness: 408, damping: 25.7 });
  const SWELL_RELEASE = Object.freeze({ stiffness: 327, damping: 21.2 });
  const SWELL_LEAN = Object.freeze({ stiffness: 378, damping: 25.1 });
  const clampSpring = (value, limit) => Math.min(limit, Math.max(-limit, value));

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

    const positionSpring = { value: position, target: position, velocity: 0, stiffness: SPRING_REST.stiffness, damping: SPRING_REST.damping, active: false };
    const swell = {
      amount: { value: 0, target: 0, velocity: 0, stiffness: SWELL_PRESS.stiffness, damping: SWELL_PRESS.damping },
      x: { value: 0, target: 0, velocity: 0, stiffness: SWELL_LEAN.stiffness, damping: SWELL_LEAN.damping },
      y: { value: 0, target: 0, velocity: 0, stiffness: SWELL_LEAN.stiffness, damping: SWELL_LEAN.damping },
      size: 1,
      active: false
    };
    let motionFrame = 0;
    let lastMotionTime = 0;

    root.classList.add('liquid-nav');
    root.style.setProperty('--lg-dispersion', String(MAZLOMA_GLASS_CONFIG.dispersion));
    root.style.setProperty('--lg-zoom', String(MAZLOMA_GLASS_CONFIG.zoom));
    root.style.setProperty('--lg-frost', `${MAZLOMA_GLASS_CONFIG.frost}px`);
    root.style.setProperty('--lg-depth', String(MAZLOMA_GLASS_CONFIG.depth));
    root.style.setProperty('--lg-edge-alpha', String(0.18 + MAZLOMA_GLASS_CONFIG.depth * 0.28));
    const dispersionOffset = Math.max(0, MAZLOMA_GLASS_CONFIG.dispersion - 1) * 0.22;
    const sizeScale = MAZLOMA_GLASS_CONFIG.size / 150;
    root.style.setProperty('--lg-dispersion-offset', `${dispersionOffset}px`);
    root.style.setProperty('--lg-dispersion-negative-offset', `${-dispersionOffset}px`);
    root.style.setProperty('--lg-size-scale', String(sizeScale));
    root.style.setProperty('--lg-size-pressed-scale', String(sizeScale * 1.025));
    root.style.setProperty('--lg-size-lifted-scale', String(sizeScale * 1.015));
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

    function advanceSpring(spring, dt) {
      const x = spring.value - spring.target;
      const v = spring.velocity;
      const half = spring.damping / 2;
      const discriminant = half * half - spring.stiffness;
      if (Math.abs(discriminant) < 1e-4) {
        const decay = Math.exp(-half * dt);
        const b = v + half * x;
        spring.value = spring.target + decay * (x + b * dt);
        spring.velocity = decay * (v - half * b * dt);
      } else if (discriminant > 0) {
        const root = Math.sqrt(discriminant);
        const r1 = -half + root;
        const r2 = -half - root;
        const a = (v - r2 * x) / (r1 - r2);
        const b = x - a;
        spring.value = spring.target + a * Math.exp(r1 * dt) + b * Math.exp(r2 * dt);
        spring.velocity = a * r1 * Math.exp(r1 * dt) + b * r2 * Math.exp(r2 * dt);
      } else {
        const omega = Math.sqrt(-discriminant);
        const decay = Math.exp(-half * dt);
        const cosine = Math.cos(omega * dt);
        const sine = Math.sin(omega * dt);
        spring.value = spring.target + decay * (x * cosine + ((v + half * x) / omega) * sine);
        spring.velocity = decay * (v * cosine - ((half * v + spring.stiffness * x) / omega) * sine);
      }
    }

    function springSettled(spring) {
      if (Math.abs(spring.value - spring.target) < 1e-4 && Math.abs(spring.velocity) < 1e-3) {
        spring.value = spring.target;
        spring.velocity = 0;
        return true;
      }
      return false;
    }

    function paintSwell() {
      const grown = 1 + (14.25 / swell.size) * swell.amount.value;
      const stretch = 1 + 0.0033 * Math.abs(swell.x.value) - 0.0145 * Math.abs(swell.y.value);
      root.style.setProperty('--lg-swell-scale-x', String(grown * stretch));
      root.style.setProperty('--lg-swell-scale-y', String(grown / stretch));
      root.style.setProperty('--lg-swell-x', `${swell.x.value}px`);
      root.style.setProperty('--lg-swell-y', `${swell.y.value}px`);
    }

    function clearSwellPaint() {
      ['--lg-swell-scale-x','--lg-swell-scale-y','--lg-swell-x','--lg-swell-y'].forEach((name) => root.style.removeProperty(name));
      root.classList.remove('is-swell-active');
    }

    function motionTick(now) {
      motionFrame = 0;
      const dt = Math.min(0.05, Math.max(0, (now - lastMotionTime) / 1000));
      lastMotionTime = now;
      let moving = false;

      if (positionSpring.active) {
        advanceSpring(positionSpring, dt);
        position = clamp(positionSpring.value, 0, items.length - 1);
        render(position, false);
        // Settle once the remainder is invisible, so the lifted bubble lands promptly.
        const landed = Math.abs(positionSpring.value - positionSpring.target) < 0.004 && Math.abs(positionSpring.velocity) < 0.05;
        if (landed || springSettled(positionSpring)) {
          positionSpring.active = false;
          position = clamp(positionSpring.target, 0, items.length - 1);
          render(position, false);
          root.classList.remove('is-springing');
        } else moving = true;
      }

      if (swell.active) {
        advanceSpring(swell.amount, dt);
        advanceSpring(swell.x, dt);
        advanceSpring(swell.y, dt);
        paintSwell();
        if (springSettled(swell.amount) && springSettled(swell.x) && springSettled(swell.y)) {
          // At rest while still held: stop the loop but keep the shape.
          if (swell.amount.target === 0) {
            swell.active = false;
            clearSwellPaint();
          }
        } else moving = true;
      }

      if (moving && !destroyed) motionFrame = requestAnimationFrame(motionTick);
      else root.classList.remove('is-springing');
    }

    function startMotionLoop() {
      if (motionFrame || destroyed) return;
      lastMotionTime = performance.now();
      motionFrame = requestAnimationFrame(motionTick);
    }

    function cancelPositionSpring() {
      positionSpring.active = false;
      positionSpring.velocity = 0;
      if (!swell.active) root.classList.remove('is-springing');
    }

    function springTo(target, velocity = 0, immediate = false) {
      const next = clamp(target, 0, items.length - 1);
      if (immediate || reduceMotion || document.hidden) {
        cancelPositionSpring();
        position = next;
        positionSpring.value = positionSpring.target = next;
        render(next, false);
        return;
      }
      positionSpring.value = position;
      positionSpring.target = next;
      positionSpring.velocity = velocity;
      positionSpring.stiffness = SPRING_REST.stiffness;
      positionSpring.damping = SPRING_REST.damping;
      positionSpring.active = Math.abs(position - next) > 1e-4 || Math.abs(velocity) > 1e-3;
      if (positionSpring.active) {
        root.classList.add('is-springing');
        startMotionLoop();
      } else {
        position = next;
        render(next, false);
        root.classList.remove('is-springing');
      }
    }

    function pressSwell() {
      if (reduceMotion || document.hidden) return;
      swell.size = Math.max(root.offsetWidth, root.offsetHeight, 1);
      swell.amount.stiffness = SWELL_PRESS.stiffness;
      swell.amount.damping = SWELL_PRESS.damping;
      swell.amount.target = 1;
      swell.x.stiffness = SWELL_LEAN.stiffness;
      swell.x.damping = SWELL_LEAN.damping;
      swell.y.stiffness = SWELL_LEAN.stiffness;
      swell.y.damping = SWELL_LEAN.damping;
      swell.active = true;
      root.classList.add('is-swell-active');
      startMotionLoop();
    }

    function pullSwell(dx, dy, past) {
      if (reduceMotion || document.hidden || !swell.active) return;
      const along = 0.0083 * clampSpring(dx, swell.size + 64) + 0.0243 * clampSpring(past, 64);
      const across = 0.0064 * clampSpring(dy, 168);
      swell.x.target = along * MAZLOMA_GLASS_CONFIG.bend;
      swell.y.target = across * MAZLOMA_GLASS_CONFIG.bend;
      startMotionLoop();
    }

    function releaseSwell(instant = false) {
      if (!swell.active && !root.classList.contains('is-swell-active')) return;
      swell.amount.stiffness = SWELL_RELEASE.stiffness;
      swell.amount.damping = SWELL_RELEASE.damping;
      swell.amount.target = 0;
      for (const key of ['x','y']) {
        swell[key].stiffness = SWELL_LEAN.stiffness;
        swell[key].damping = SWELL_LEAN.damping;
        swell[key].target = 0;
      }
      if (instant || reduceMotion || document.hidden) {
        for (const key of ['amount','x','y']) {
          swell[key].value = swell[key].target = 0;
          swell[key].velocity = 0;
        }
        swell.active = false;
        clearSwellPaint();
      } else {
        swell.active = true;
        startMotionLoop();
      }
    }

    function getWindowStart(pos) {
      const maxStart = Math.max(0, items.length - visibleCount);
      return clamp(pos - Math.floor(visibleCount / 2), 0, maxStart);
    }

    // Edge refraction for the lifted lens. Chromium only: other engines do not
    // render SVG filters inside backdrop-filter, so they keep the CSS glass.
    let refractionSvg = null;
    function buildRefraction(width, height) {
      const chromium = navigator.userAgentData?.brands?.some((b) => b.brand === 'Chromium');
      if (!chromium || width < 1 || height < 1) return;
      try {
        const w = Math.round(width);
        const h = Math.round(height);
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const context = canvas.getContext('2d');
        const map = context.createImageData(w, h);
        const radius = h / 2;
        const bezel = 11;
        for (let y = 0; y < h; y += 1) {
          for (let x = 0; x < w; x += 1) {
            const dx = x + 0.5 - clamp(x + 0.5, radius, Math.max(radius, w - radius));
            const dy = y + 0.5 - radius;
            const distance = Math.hypot(dx, dy) || 1;
            const bend = clamp(1 - (radius - distance) / bezel, 0, 1) ** 2;
            const i = (y * w + x) * 4;
            map.data[i] = 128 - (dx / distance) * bend * 127;
            map.data[i + 1] = 128 - (dy / distance) * bend * 127;
            map.data[i + 2] = 128;
            map.data[i + 3] = 255;
          }
        }
        context.putImageData(map, 0, 0);
        refractionSvg?.remove();
        refractionSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        refractionSvg.setAttribute('aria-hidden', 'true');
        refractionSvg.style.cssText = 'position:absolute;width:0;height:0';
        refractionSvg.innerHTML = `<filter id="lg-refraction" x="0" y="0" width="${w}" height="${h}" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB"><feImage href="${canvas.toDataURL()}" x="0" y="0" width="${w}" height="${h}" result="map"/><feDisplacementMap in="SourceGraphic" in2="map" scale="18" xChannelSelector="R" yChannelSelector="G"/></filter>`;
        document.body.appendChild(refractionSvg);
        root.style.setProperty('--lg-refraction', 'url(#lg-refraction) saturate(1.35)');
      } catch (error) {
        root.style.removeProperty('--lg-refraction');
      }
    }

    function measure() {
      if (destroyed) return;
      const width = root.clientWidth;
      const style = window.getComputedStyle(root);
      pad = Number.parseFloat(style.getPropertyValue('--lg-pad')) || 6;
      const innerWidth = Math.max(0, width - (pad * 2));
      slotWidth = innerWidth / visibleCount;
      root.style.setProperty('--lg-slot', `${slotWidth}px`);
      buildRefraction(slotWidth + 12, root.clientHeight + 12);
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
        springTo(activeIndex);
        if (moveFocus) updateRovingFocus(target);
        return;
      }
      activeIndex = target;
      updateRovingFocus(moveFocus ? target : null);
      status.textContent = `${items[target].label} selected`;
      springTo(activeIndex);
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
      releaseSwell();
      if (restoreCommitted) springTo(activeIndex);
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
      cancelPositionSpring();
      const rect = root.getBoundingClientRect();
      const scale = root.offsetWidth && rect.width ? rect.width / root.offsetWidth : 1;
      const startWindow = getWindowStart(position);
      const localX = event.clientX - rect.left;
      drag = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        lastX: event.clientX,
        lastTime: performance.now(),
        velocity: 0,
        startPosition: position,
        position,
        startWindow,
        startLocal: position - startWindow,
        windowStart: startWindow,
        slot: slotWidth * scale,
        scale,
        rect,
        moved: false,
        cancelled: false,
        localX
      };
      root.classList.add('is-pressed');
      pressSwell();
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
      const past = Math.max(0, event.clientX - drag.rect.right) + Math.min(0, event.clientX - drag.rect.left);
      pullSwell(dx / drag.scale, dy / drag.scale, past / drag.scale);
      const maxLocal = visibleCount - 1;
      const localPosition = clamp(drag.startLocal + (dx / Math.max(1, drag.slot)), 0, maxLocal);
      drag.windowStart = clamp(drag.position - localPosition, 0, Math.max(0, items.length - visibleCount));
      scheduleRender(drag.position, drag.windowStart);
      if (event.cancelable && event.pointerType !== 'touch') event.preventDefault();
    }

    function onPointerUp(event) {
      if (!drag || event.pointerId !== drag.pointerId) return;
      flushScheduledRender();
      // A pointer that rested before release is not a flick.
      if (performance.now() - drag.lastTime > 90) drag.velocity = 0;
      const completed = drag.moved;
      let target = activeIndex;
      if (completed) {
        target = Math.round(drag.position);
        if (Math.abs(drag.velocity) >= 0.45) target += Math.sign(drag.velocity);
        target = clamp(target, 0, items.length - 1);
      }
      const pointerId = drag.pointerId;
      const releaseVelocity = drag.velocity * 1000 / Math.max(1, drag.slot);
      releaseSwell();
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
        if (positionSpring.active) positionSpring.velocity = clampSpring(releaseVelocity, 12);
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
        if (drag) cancelDrag(true, 'resize');
        cancelPositionSpring();
        measure();
        springTo(activeIndex);
      });
      resizeObserver.observe(root);
    } else {
      window.addEventListener('resize', () => {
        if (drag) cancelDrag(true, 'resize');
        cancelPositionSpring();
        measure();
        springTo(activeIndex);
      }, { signal, passive: true });
    }
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        if (drag) cancelDrag(true, 'visibility-hidden');
        springTo(activeIndex, 0, true);
        releaseSwell(true);
      }
    }, { signal });
    window.addEventListener('blur', () => {
      if (drag) cancelDrag(true, 'window-blur');
      else releaseSwell();
    }, { signal });

    function setActiveIndex(index, config = {}) {
      if (!Number.isInteger(index) || index < 0 || index >= items.length) return false;
      if (drag) cancelDrag(false, 'external-selection');
      if (index !== activeIndex) activeIndex = index;
      emittedPreviewIndex = index;
      updateRovingFocus(null);
      springTo(activeIndex, 0, config.immediate === true);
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
      if (motionFrame) cancelAnimationFrame(motionFrame);
      motionFrame = 0;
      positionSpring.active = false;
      swell.active = false;
      clearSwellPaint();
      cancelScheduledFrame();
      if (resizeObserver) resizeObserver.disconnect();
      controllerAbort.abort();
      refractionSvg?.remove();
      root.style.removeProperty('--lg-refraction');
      root.replaceChildren();
      root.classList.remove('liquid-nav', 'is-dragging', 'is-pressed', 'is-no-transition', 'is-keyboard-focus');
      root.removeAttribute('aria-roledescription');
      root.removeAttribute('data-active-index');
      root.removeAttribute('data-preview-index');
      ['--lg-slot','--lg-window-offset','--lg-mirror-offset','--lg-lens-shift','--lg-lens-in-track','--lg-dispersion','--lg-zoom','--lg-frost','--lg-depth','--lg-edge-alpha','--lg-dispersion-offset','--lg-dispersion-negative-offset','--lg-size-scale','--lg-size-pressed-scale','--lg-size-lifted-scale'].forEach((name) => root.style.removeProperty(name));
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
