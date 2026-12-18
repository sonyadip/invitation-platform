import { initRSVPForm, initWishesLoadMore } from '../../scripts/rsvp';
import {
  initCountdown,
  initGiftInteractions,
  initGalleryLightbox,
  initVideoPlayers,
  initRevealAnimations,
  initBackgroundAudioHandler,
  initBackgroundVideoHandler
} from '../../scripts/template-modules';

const root = document.querySelector('body.template-atelier [data-template-root]');
const cover = root?.querySelector('[data-template-cover]');
const introSection = root?.querySelector('.intro-section');
const openBtn = root?.querySelector('[data-template-open]');
const song = root?.querySelector('[data-template-audio]');
const audioBtn = root?.querySelector('[data-template-audio-toggle]');
const bgVideoHandler = root ? initBackgroundVideoHandler(root, {
  selector: 'video[data-template-autoplay]',
  hasCover: cover instanceof HTMLElement && cover.style.display !== 'none'
}) : { play: () => {}, pause: () => {} };
let isPlaying = false;


let ytPlayer = null;
let ytReady = false;
let ytDeferredPlay = false;

if (document.querySelector('[data-yt-bg]')) {
  const tag = document.createElement('script');
  tag.src = "https://www.youtube.com/iframe_api";
  const firstScriptTag = document.getElementsByTagName('script')[0];
  if (firstScriptTag && firstScriptTag.parentNode) {
    firstScriptTag.parentNode.insertBefore(tag, firstScriptTag);
  } else {
    document.head.appendChild(tag);
  }
}

window.onYouTubeIframeAPIReady = function() {
  const ytBgEls = document.querySelectorAll('[data-yt-bg]');
  ytBgEls.forEach(ytBgEl => {
    const videoId = ytBgEl.getAttribute('data-yt-bg');
    if (!videoId) return;
    
    const playerDiv = document.createElement('div');
    ytBgEl.appendChild(playerDiv);
    
    ytPlayer = new YT.Player(playerDiv, {
      videoId: videoId,
      playerVars: {
        'autoplay': 0,
        'controls': 0,
        'loop': 1,
        'playlist': videoId,
        'playsinline': 1,
        'mute': 1,
        'rel': 0,
        'showinfo': 0,
        'modestbranding': 1,
        'disablekb': 1
      },
      events: {
        'onReady': (event) => {
          ytReady = true;
          event.target.mute();
          if (ytDeferredPlay) {
            event.target.playVideo();
          }
        },
        'onStateChange': (event) => {
          if (event.data === YT.PlayerState.ENDED) {
            event.target.playVideo();
          }
        }
      }
    });
  });
};

if (typeof document !== 'undefined') {
  document.querySelectorAll('video').forEach(v => {
    v.removeAttribute('autoplay');
    v.pause();
  });
}


if ('scrollRestoration' in history) {
  history.scrollRestoration = 'manual';
}


if (cover instanceof HTMLElement) {
  window.scrollTo(0, 0);
  document.body.classList.add('template-no-scroll', 'template-cover-active');
}

let stopCoverSlideshow = () => {};

function initCoverSlideshow() {
  if (!(cover instanceof HTMLElement) || cover.style.display === 'none') return;

  const slider = cover.querySelector('[data-cover-slider]');
  if (!(slider instanceof HTMLElement)) return;

  const slides = Array.from(slider.querySelectorAll('.cover-section__slide'));
  if (slides.length <= 1) return;

  const decodedSlides = new WeakSet();
  const markDecoded = (slide) => {
    if (slide instanceof HTMLImageElement && slide.complete && slide.naturalWidth > 0) {
      if (typeof slide.decode === 'function') {
        slide.decode().then(() => decodedSlides.add(slide)).catch(() => decodedSlides.add(slide));
      } else {
        decodedSlides.add(slide);
      }
    }
  };

  slides.forEach((slide) => {
    if (slide instanceof HTMLImageElement) {
      if (slide.dataset.src && !slide.getAttribute('src')) {
        slide.src = slide.dataset.src;
      }
      if (slide.complete && slide.naturalWidth > 0) {
        markDecoded(slide);
      } else {
        slide.addEventListener('load', () => markDecoded(slide), { once: true });
      }
    }
  });

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let activeIndex = Math.max(slides.findIndex((slide) => slide.classList.contains('is-active')), 0);
  slides.forEach((slide, index) => slide.classList.toggle('is-active', index === activeIndex));

  if (reduceMotion) return;

  let intervalId = null;
  let cleanupTimerId = null;
  let startTimerId = null;
  let introObserver = null;
  let stopped = false;

  const resetSlideInstant = (slide) => {
    if (!(slide instanceof HTMLElement)) return;
    slide.style.transition = 'none';
    slide.classList.remove('is-prev', 'is-active');
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (!slide.classList.contains('is-active') && !slide.classList.contains('is-prev')) {
          slide.style.transition = '';
        }
      });
    });
  };

  const advance = () => {
    if (stopped) return;

    let nextIndex = -1;
    for (let offset = 1; offset < slides.length; offset += 1) {
      const candidateIdx = (activeIndex + offset) % slides.length;
      const candidate = slides[candidateIdx];
      if (candidate instanceof HTMLImageElement) {
        if (!candidate.complete) {
          // Wait for the upcoming image instead of flashing blank or jumping out of order.
          if (offset === 1) return;
          continue;
        }
        if (candidate.naturalWidth === 0) {
          continue;
        }
        if (!decodedSlides.has(candidate)) {
          markDecoded(candidate);
        }
      }
      nextIndex = candidateIdx;
      break;
    }

    if (nextIndex === -1 || nextIndex === activeIndex) return;

    if (cleanupTimerId !== null) {
      clearTimeout(cleanupTimerId);
      cleanupTimerId = null;
    }

    const prevIndex = activeIndex;
    const prevSlide = slides[prevIndex];
    const nextSlide = slides[nextIndex];

    slides.forEach((slide, idx) => {
      if (idx !== prevIndex && idx !== nextIndex && slide.classList.contains('is-prev')) {
        resetSlideInstant(slide);
      }
    });

    if (nextSlide?.classList.contains('is-prev')) {
      nextSlide.style.transition = 'none';
      nextSlide.classList.remove('is-prev');
      void nextSlide.offsetWidth;
      nextSlide.style.transition = '';
    }

    if (prevSlide) {
      prevSlide.classList.remove('is-active');
      prevSlide.classList.add('is-prev');
    }

    nextSlide?.classList.add('is-active');
    activeIndex = nextIndex;

    cleanupTimerId = window.setTimeout(() => {
      if (prevSlide && prevSlide !== slides[activeIndex]) {
        resetSlideInstant(prevSlide);
      }
      cleanupTimerId = null;
    }, 1700);
  };

  const clearWaiters = () => {
    if (startTimerId !== null) {
      clearTimeout(startTimerId);
      startTimerId = null;
    }
    if (introObserver) {
      introObserver.disconnect();
      introObserver = null;
    }
  };

  const startCycling = (triggerImmediately = false) => {
    if (stopped || intervalId !== null) return;
    clearWaiters();
    if (triggerImmediately) {
      advance();
    }
    intervalId = window.setInterval(advance, 4000);
  };

  stopCoverSlideshow = () => {
    stopped = true;
    clearWaiters();
    if (intervalId !== null) {
      clearInterval(intervalId);
      intervalId = null;
    }
    if (cleanupTimerId !== null) {
      clearTimeout(cleanupTimerId);
      cleanupTimerId = null;
    }
  };

  const hasPendingIntro =
    Boolean(document.getElementById('intro-awal') || document.getElementById('cinematic-preloader')) &&
    !document.body.classList.contains('is-intro-finished');

  if (hasPendingIntro) {
    introObserver = new MutationObserver(() => {
      if (document.body.classList.contains('is-intro-finished')) {
        clearWaiters();
        // ClassicIntro fades out over 1200ms; hold Slide 0 briefly once revealed, then start cycling immediately.
        startTimerId = window.setTimeout(() => startCycling(true), 2200);
      }
    });
    introObserver.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    startTimerId = window.setTimeout(() => startCycling(true), 7000);
  } else {
    startCycling(false);
  }
}

openBtn?.addEventListener('click', () => {
  stopCoverSlideshow();

  if (cover instanceof HTMLElement) {
    cover.classList.add('is-opening');
    setTimeout(() => {
      cover.style.display = 'none';
      document.body.classList.remove('template-no-scroll', 'template-cover-active');
    }, 1800);
  }

  playAutoplayVideos();
  initSlideshows();

  setTimeout(() => {
    introSection?.classList.add('is-active');
    if (root) initRevealAnimations(root);
  }, 1000);

  if (song instanceof HTMLAudioElement) {
    song.play().catch(() => { });
    audioBtn?.classList.add('audio-toggle--playing');
    isPlaying = true;
  }
});

initBackgroundAudioHandler(song, audioBtn);

function playAutoplayVideos() {
  bgVideoHandler.play();

  if (document.querySelector('[data-yt-bg]')) {
    if (ytReady && ytPlayer && typeof ytPlayer.playVideo === 'function') {
      ytPlayer.playVideo();
    } else {
      ytDeferredPlay = true;
    }
  }
}

function initSlideshows() {
  const sliders = Array.from(root?.querySelectorAll('[data-template-slider]') || []);
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  sliders.forEach((slider) => {
    const slides = Array.from(slider.querySelectorAll('.template-slide'));
    if (slides.length <= 1) return;

    slides.forEach((slide) => {
      if (slide instanceof HTMLImageElement && slide.dataset.src && !slide.getAttribute('src')) {
        slide.src = slide.dataset.src;
      }
    });

    const firstCandidates = slides
      .map((slide, index) => ({ slide, index }))
      .filter(({ slide }) => slide instanceof HTMLElement && slide.dataset.coverSlide !== 'true');
    const randomPool = firstCandidates.length > 0 ? firstCandidates : slides.map((slide, index) => ({ slide, index }));
    let activeIndex = randomPool[Math.floor(Math.random() * randomPool.length)]?.index || 0;
    slides.forEach((slide, index) => slide.classList.toggle('is-active', index === activeIndex));
    slides[activeIndex]?.classList.add('is-active');
    if (reduceMotion) return;

    setInterval(() => {
      slides[activeIndex]?.classList.remove('is-active');
      activeIndex = (activeIndex + 1) % slides.length;
      slides[activeIndex]?.classList.add('is-active');
    }, 4000);
  });
}

if (root) {
  initCountdown(root);
  initVideoPlayers(root);
  initGalleryLightbox(root, 'gallery-section');
  initRSVPForm(root);
  initWishesLoadMore(root);
  initGiftInteractions(root);
  initCoverSlideshow();

  if (!cover || !openBtn || cover.style.display === 'none') {
    introSection?.classList.add('is-active');
    initRevealAnimations(root);
    initSlideshows();
  }
}
