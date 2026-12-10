import { initRSVPForm, initWishesLoadMore } from '../../scripts/rsvp';
import {
  initGiftInteractions,
  initGalleryLightbox,
  initRevealAnimations,
  initBackgroundAudioHandler
} from '../../scripts/template-modules';

function initGallerySlider(root) {
  const slider = root.querySelector('[data-gallery-slider]');
  if (!slider) return { updateSlider: () => {} };

  const viewport = slider.querySelector('[data-slider-viewport]');
  const track = slider.querySelector('[data-slider-track]');
  const rawSlides = Array.from(slider.querySelectorAll('[data-slider-slide]'));
  const prevBtn = slider.querySelector('[data-slider-prev]');
  const nextBtn = slider.querySelector('[data-slider-next]');

  if (!track || !viewport || rawSlides.length === 0) return { updateSlider: () => {} };

  const realCount = rawSlides.length;
  if (realCount <= 1) {
    if (prevBtn instanceof HTMLElement) prevBtn.style.display = 'none';
    if (nextBtn instanceof HTMLElement) nextBtn.style.display = 'none';
    return { updateSlider: () => {} };
  }

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const cloneCount = Math.min(3, realCount);

  const buildClones = (slice, offset) =>
    slice.map((slide, i) => {
      const clone = slide.cloneNode(true);
      clone.setAttribute('data-slider-clone', 'true');
      clone.setAttribute('data-clone-origin', String(offset + i));
      clone.classList.remove('is-active');
      clone.querySelectorAll('[data-fancybox]').forEach((a) => a.removeAttribute('data-fancybox'));
      return clone;
    });

  const startClones = buildClones(rawSlides.slice(-cloneCount), realCount - cloneCount);
  const endClones = buildClones(rawSlides.slice(0, cloneCount), 0);

  startClones.reverse().forEach((clone) => track.insertBefore(clone, track.firstChild));
  endClones.forEach((clone) => track.appendChild(clone));

  const allSlides = Array.from(track.children);
  let currentDomIndex = cloneCount;
  let autoplayTimer = null;

  function getTargetOffset(index) {
    const activeSlide = allSlides[index];
    if (!activeSlide) return 0;
    const viewportWidth = viewport.offsetWidth || slider.offsetWidth || 350;
    const slideLeft = activeSlide.offsetLeft;
    const slideWidth = activeSlide.offsetWidth || viewportWidth * 0.72;
    return -(slideLeft - (viewportWidth - slideWidth) / 2);
  }

  function syncActiveClasses(index) {
    allSlides.forEach((s, idx) => {
      s.classList.toggle('is-active', idx === index);
    });
  }

  function snapToDomIndex(index) {
    currentDomIndex = index;
    syncActiveClasses(currentDomIndex);
    track.style.transition = 'none';
    track.style.transform = `translateX(${getTargetOffset(currentDomIndex)}px)`;
    void track.offsetHeight;
  }

  function normalizeClonedPosition() {
    if (currentDomIndex >= realCount + cloneCount) {
      snapToDomIndex(currentDomIndex - realCount);
    } else if (currentDomIndex < cloneCount) {
      snapToDomIndex(currentDomIndex + realCount);
    }
  }

  function goToDomIndex(index, smooth = true, isAuto = false) {
    if (allSlides.length === 0) return;

    currentDomIndex = index;
    syncActiveClasses(currentDomIndex);

    if (!smooth || reduceMotion) {
      snapToDomIndex(currentDomIndex);
      return;
    }

    const duration = isAuto ? '1.1s' : '0.85s';
    track.style.transition = `transform ${duration} cubic-bezier(0.22, 1, 0.36, 1)`;
    track.style.transform = `translateX(${getTargetOffset(currentDomIndex)}px)`;
  }

  track.addEventListener('transitionend', (e) => {
    if (e.target !== track) return;
    normalizeClonedPosition();
  });

  function next(isAuto = false) {
    normalizeClonedPosition();
    goToDomIndex(currentDomIndex + 1, true, isAuto);
  }

  function prev() {
    normalizeClonedPosition();
    goToDomIndex(currentDomIndex - 1, true, false);
  }

  function stopAutoplay() {
    if (autoplayTimer) {
      clearInterval(autoplayTimer);
      autoplayTimer = null;
    }
  }

  function startAutoplay() {
    if (reduceMotion) return;
    stopAutoplay();
    autoplayTimer = setInterval(() => next(true), 4500);
  }

  function updateSlider(realIndex, smooth = true) {
    const targetReal = ((realIndex % realCount) + realCount) % realCount;
    goToDomIndex(targetReal + cloneCount, smooth);
  }

  prevBtn?.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    prev();
    startAutoplay();
  });

  nextBtn?.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    next();
    startAutoplay();
  });

  let isForwardingCloneClick = false;
  allSlides.forEach((slide, idx) => {
    slide.addEventListener('click', (e) => {
      if (!isForwardingCloneClick && idx !== currentDomIndex) {
        e.preventDefault();
        e.stopPropagation();
        goToDomIndex(idx);
        startAutoplay();
      } else if (slide.getAttribute('data-slider-clone') === 'true') {
        const originIdx = parseInt(slide.getAttribute('data-clone-origin') || '0', 10);
        const realSlideAnchor = rawSlides[originIdx]?.querySelector('a');
        if (realSlideAnchor) {
          e.preventDefault();
          e.stopPropagation();
          isForwardingCloneClick = true;
          try {
            realSlideAnchor.click();
          } finally {
            isForwardingCloneClick = false;
          }
        }
      }
    });
  });

  slider.addEventListener('mouseenter', stopAutoplay);
  slider.addEventListener('mouseleave', startAutoplay);

  let startX = 0;
  let startY = 0;
  let isSwiping = false;

  slider.addEventListener('touchstart', (e) => {
    if (e.touches.length === 1) {
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      isSwiping = false;
      stopAutoplay();
    }
  }, { passive: true });

  slider.addEventListener('touchmove', (e) => {
    if (e.touches.length === 1) {
      const diffX = e.touches[0].clientX - startX;
      const diffY = e.touches[0].clientY - startY;
      if (Math.abs(diffX) > 15 && Math.abs(diffX) > Math.abs(diffY)) {
        isSwiping = true;
      }
    }
  }, { passive: true });

  slider.addEventListener('touchend', (e) => {
    if (e.changedTouches.length === 1) {
      const diffX = e.changedTouches[0].clientX - startX;
      const diffY = e.changedTouches[0].clientY - startY;
      if (Math.abs(diffX) > 35 && Math.abs(diffX) > Math.abs(diffY)) {
        if (diffX < 0) next();
        else prev();
      }
      if (isSwiping) {
        setTimeout(() => {
          isSwiping = false;
        }, 350);
      }
      startAutoplay();
    }
  }, { passive: true });

  slider.addEventListener('click', (e) => {
    if (isSwiping) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, true);

  window.addEventListener('resize', () => snapToDomIndex(currentDomIndex));

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopAutoplay();
    else startAutoplay();
  });

  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) startAutoplay();
        else stopAutoplay();
      });
    }, { threshold: 0.1 });
    io.observe(slider);
  } else {
    startAutoplay();
  }

  requestAnimationFrame(() => snapToDomIndex(cloneCount));
  setTimeout(() => snapToDomIndex(cloneCount), 300);

  return { updateSlider };
}

function initBurgundy() {
  const root = document.querySelector('body.template-burgundy [data-template-root]');
  if (!(root instanceof HTMLElement)) return;
  if (root.dataset.burgundyInit === 'true') return;
  root.dataset.burgundyInit = 'true';

  const cover = root.querySelector('[data-template-cover]');
  const openBtn = root.querySelector('[data-template-open]');
  const layout = root.querySelector('[data-template-layout]');
  const song = root.querySelector('[data-template-audio]');
  const audioBtn = root.querySelector('[data-template-audio-toggle]');
  let revealAnimationsInitialized = false;

  const gallerySliderInstance = initGallerySlider(root);

  function triggerRevealAnimations() {
    if (revealAnimationsInitialized) return;
    revealAnimationsInitialized = true;
    initRevealAnimations(root);
  }

  if ('scrollRestoration' in history) {
    history.scrollRestoration = 'manual';
  }

  if (cover instanceof HTMLElement) {
    window.scrollTo(0, 0);
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
    document.body.classList.add('template-no-scroll', 'template-cover-active');
  }

  openBtn?.addEventListener('click', () => {
    if (cover instanceof HTMLElement) {
      if (cover.classList.contains('is-opening') || cover.classList.contains('is-opened')) return;
      cover.classList.add('is-opening');
    }

    if (layout instanceof HTMLElement) {
      layout.style.opacity = '1';
    }

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.setTimeout(() => {
      if (cover instanceof HTMLElement) {
        cover.classList.remove('is-opening');
        cover.classList.add('is-opened');
        cover.style.display = 'none';
      }

      document.body.classList.remove('template-no-scroll', 'template-cover-active');
      document.body.style.height = '';
    }, reduceMotion ? 0 : 1650);

    if (song instanceof HTMLAudioElement) {
      song.play().catch(() => {});
      audioBtn?.classList.add('audio-toggle--playing');
    }

    setTimeout(() => {
      triggerRevealAnimations();
      initGalleryLightbox(root);
      gallerySliderInstance?.updateSlider(0, false);
    }, 360);
  });

  if (song instanceof HTMLAudioElement && audioBtn instanceof HTMLElement) {
    initBackgroundAudioHandler(song, audioBtn);
  }

  initGalleryLightbox(root);
  initRSVPForm(root);
  initWishesLoadMore(root);
  initGiftInteractions(root);

  if (!cover || !openBtn || (cover instanceof HTMLElement && cover.style.display === 'none')) {
    triggerRevealAnimations();
  }

  window.addEventListener('scroll', () => {
    if ((window.innerHeight + window.scrollY) >= (document.documentElement.scrollHeight - 120)) {
      root.querySelectorAll('[data-animate]:not(.is-animated)').forEach((el) => el.classList.add('is-animated'));
    }
  }, { passive: true });

  window.addEventListener('wish:submitted', () => {
    root.querySelectorAll('.wish-card:not(.is-animated)').forEach((el) => el.classList.add('is-animated'));
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initBurgundy);
} else {
  initBurgundy();
}

document.addEventListener('astro:page-load', initBurgundy);
