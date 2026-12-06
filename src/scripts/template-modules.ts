import { sendAnalyticsEvent } from './analytics';

export function initCountdown(root: Element | Document = document) {
  const timer = root.querySelector('[data-countdown-timer]');
  if (!(timer instanceof HTMLElement)) return;

  const targetDate = new Date(timer.dataset.date || '').getTime();
  const days = timer.querySelector('[data-countdown-days]');
  const hours = timer.querySelector('[data-countdown-hours]');
  const minutes = timer.querySelector('[data-countdown-minutes]');
  const seconds = timer.querySelector('[data-countdown-seconds]');
  const pad = (num: number) => String(num).padStart(2, '0');
  const setText = (el: Element | null, value: string) => {
    if (el) el.textContent = value;
  };

  const update = () => {
    const difference = targetDate - Date.now();
    if (!Number.isFinite(targetDate) || difference <= 0) {
      setText(days, '00');
      setText(hours, '00');
      setText(minutes, '00');
      setText(seconds, '00');
      if (typeof window !== 'undefined' && (window as any)._countdownIntervalIds) {
        clearInterval((window as any)._countdownIntervalIds[timer.dataset.date || '']);
      }
      return;
    }

    setText(days, pad(Math.floor(difference / (1000 * 60 * 60 * 24))));
    setText(hours, pad(Math.floor((difference % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60))));
    setText(minutes, pad(Math.floor((difference % (1000 * 60 * 60)) / (1000 * 60))));
    setText(seconds, pad(Math.floor((difference % (1000 * 60)) / 1000)));
  };

  const intervalId = setInterval(update, 1000);
  if (typeof window !== 'undefined') {
    (window as any)._countdownIntervalIds = (window as any)._countdownIntervalIds || {};
    (window as any)._countdownIntervalIds[timer.dataset.date || ''] = intervalId;
  }
  update();
}

function copyTextToClipboard(text: string): boolean {
  if (navigator.clipboard && window.isSecureContext && document.hasFocus()) {
    navigator.clipboard.writeText(text).catch(() => {
      fallbackCopy(text);
    });
    return true;
  }
  return fallbackCopy(text);
}

function fallbackCopy(text: string): boolean {
  try {
    const textArea = document.createElement('textarea');
    textArea.value = text;
    textArea.style.position = 'fixed';
    textArea.style.left = '-999999px';
    textArea.style.top = '-999999px';
    textArea.style.opacity = '0';
    textArea.setAttribute('readonly', '');
    document.body.appendChild(textArea);
    textArea.focus();
    textArea.select();
    const successful = document.execCommand('copy');
    document.body.removeChild(textArea);
    return successful;
  } catch (err) {
    console.error('Fallback copy failed:', err);
    return false;
  }
}

export function initGiftInteractions(root: Element | Document = document) {
  const giftToggles = root.querySelectorAll<HTMLButtonElement>('[data-gift-toggle], .gift-toggle-btn');
  const copyBtns = root.querySelectorAll<HTMLElement>('[data-copy-btn]') || [];

  giftToggles.forEach((giftToggle) => {
    const giftWrapper =
      giftToggle.closest('.gift-section, [data-gift-section], .gift-container')?.querySelector<HTMLElement>('[data-gift-wrapper]') ||
      (root instanceof Element ? root.querySelector<HTMLElement>('[data-gift-wrapper]') : document.querySelector<HTMLElement>('[data-gift-wrapper]'));

    const giftGrid =
      giftWrapper?.querySelector<HTMLElement>('[data-gift-grid]') ||
      giftToggle.closest('.gift-section, [data-gift-section], .gift-container')?.querySelector<HTMLElement>('[data-gift-grid]') ||
      (root instanceof Element ? root.querySelector<HTMLElement>('[data-gift-grid]') : document.querySelector<HTMLElement>('[data-gift-grid]'));

    if (!giftToggle.dataset.firstLoadInit) {
      giftToggle.dataset.firstLoadInit = 'true';
      if ('IntersectionObserver' in window && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const observer = new IntersectionObserver((entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              giftToggle.classList.add('is-animated');
              observer.unobserve(entry.target);
            }
          });
        }, { threshold: 0.1, rootMargin: '0px 0px -20px 0px' });
        observer.observe(giftToggle);
      } else {
        giftToggle.classList.add('is-animated');
      }
    }

    if (giftToggle.dataset.bound === 'true') return;
    giftToggle.dataset.bound = 'true';

    let closeTimeoutId: number | undefined;

    giftToggle.addEventListener('click', () => {
      const span = giftToggle.querySelector('span');
      if (!giftToggle.dataset.originalText) {
        const textVal = span ? span.textContent?.trim() : giftToggle.textContent?.trim();
        giftToggle.dataset.originalText = textVal || 'Lihat Hadiah';
      }

      const showText = giftToggle.getAttribute('data-show-text') || giftToggle.dataset.originalText || 'Lihat Hadiah';
      const hideText = giftToggle.getAttribute('data-hide-text') || 'Sembunyikan Hadiah';

      const isOpen = giftWrapper ? giftWrapper.classList.contains('is-open') : giftGrid?.classList.contains('is-open');
      const cards = Array.from((giftGrid || giftWrapper)?.querySelectorAll<HTMLElement>('.gift-card') || []);

      if (!isOpen) {
        if (closeTimeoutId) {
          clearTimeout(closeTimeoutId);
          closeTimeoutId = undefined;
        }

        if (giftWrapper) {
          giftWrapper.classList.remove('is-closing');
          giftWrapper.classList.add('is-opening');
          void giftWrapper.offsetHeight;
          giftWrapper.classList.add('is-open');
          giftWrapper.classList.remove('is-opening');
        }

        if (giftGrid) {
          giftGrid.removeAttribute('hidden');
          giftGrid.classList.remove('is-closing');
          giftGrid.classList.add('is-open');
        }

        cards.forEach((card, index) => {
          card.classList.remove('is-closing');
          card.classList.remove('is-animated');
          card.style.setProperty('--animate-delay', `${index * 140}ms`);
        });

        if (giftGrid) void giftGrid.offsetHeight;

        cards.forEach((card) => {
          card.classList.add('is-animated');
        });

        giftToggle.setAttribute('aria-expanded', 'true');
        if (span) span.textContent = hideText;
        else giftToggle.textContent = hideText;
      } else {
        if (giftWrapper) {
          giftWrapper.classList.remove('is-open');
          giftWrapper.classList.add('is-closing');
        }

        if (giftGrid) {
          giftGrid.classList.remove('is-open');
          giftGrid.classList.add('is-closing');
        }

        cards.forEach((card, index) => {
          card.classList.remove('is-animated');
          const revDelay = (cards.length - 1 - index) * 60;
          card.style.setProperty('--card-rev-delay', `${revDelay}ms`);
          card.classList.add('is-closing');
        });

        giftToggle.setAttribute('aria-expanded', 'false');
        if (span) span.textContent = showText;
        else giftToggle.textContent = showText;

        const closeDuration = 700;
        closeTimeoutId = window.setTimeout(() => {
          if (giftWrapper) {
            giftWrapper.classList.remove('is-closing');
          }
          if (giftGrid) {
            giftGrid.classList.remove('is-closing');
          }
          cards.forEach((card) => {
            card.classList.remove('is-closing');
          });
          closeTimeoutId = undefined;
        }, closeDuration);
      }
    });
  });

  copyBtns.forEach((btn) => {
    if (!(btn instanceof HTMLElement)) return;
    if (btn.dataset.bound === 'true') return;
    btn.dataset.bound = 'true';

    let timeoutId: number | undefined;

    btn.addEventListener('click', () => {
      const value = btn.getAttribute('data-value') || '';
      const textSpan = btn.querySelector('.gift-btn__text') || btn.querySelector('span:last-of-type') || btn.querySelector('span');
      
      if (!btn.dataset.originalText && textSpan?.textContent) {
        btn.dataset.originalText = textSpan.textContent.trim();
      }
      const originalText = btn.dataset.originalText || 'Salin';

      try {
        copyTextToClipboard(value);

        if (timeoutId) {
          clearTimeout(timeoutId);
        }

        btn.classList.remove('is-copied');
        void btn.offsetWidth;
        btn.classList.add('is-copied');

        if (textSpan) textSpan.textContent = btn.getAttribute('data-copied-text') || 'Tersalin';

        timeoutId = window.setTimeout(() => {
          btn.classList.remove('is-copied');
          if (textSpan) textSpan.textContent = originalText;
        }, 1800);
      } catch (error) {
        console.error('Failed to copy:', error);
      }
    });
  });
}

export async function initGalleryLightbox(root: Element | Document = document, groupName: string = 'gallery-section') {
  try {
    await import('@fancyapps/ui/dist/fancybox/fancybox.css');
    await import('../styles/fancybox-custom.scss');
    const { Fancybox } = await import('@fancyapps/ui');

    const container = root instanceof HTMLElement ? root : document.body;
    const selector = `[data-fancybox="${groupName}"], [data-fancybox="gallery-section"], [data-fancybox]`;

    try {
      Fancybox.unbind(container, selector);
    } catch (_) {}

    let lastTrackedSlideIndex = -1;
    let lastSlideTrackTime = 0;

    const trackSlideView = (slide: any, index: number, action: string) => {
      const now = Date.now();
      if (lastTrackedSlideIndex === index && now - lastSlideTrackTime < 800) return;
      lastTrackedSlideIndex = index;
      lastSlideTrackTime = now;
      try {
        sendAnalyticsEvent('view_gallery', {
          metadata: {
            action,
            slideIndex: index,
            src: String(slide?.src || slide?.thumb || '').slice(0, 150)
          }
        });
      } catch (_) {}
    };

    (Fancybox.bind as any)(container, selector, {
      groupAll: false,
      placeFocusBack: false,
      Fullscreen: false,
      Toolbar: {
        display: {
          left: ['counter'],
          right: ['close'],
        },
      },
      Thumbs: {
        showOnStart: true,
        type: 'classic',
      },
      Carousel: {
        infinite: true,
        friction: 0.84,
        plugins: {
          Fullscreen: null as any,
        },
      },
      Images: {
        zoom: true,
      },
      on: {
        'ready': (fancybox: any) => {
          const slide = fancybox.getSlide ? fancybox.getSlide() : null;
          const index = (fancybox.pageIndex ?? fancybox.page ?? 0) + 1;
          trackSlideView(slide, index, 'open_lightbox');
        },
        'Carousel.change': (_fancybox: any, carousel: any, to: number) => {
          const slide = carousel?.slides ? carousel.slides[to] : null;
          trackSlideView(slide, to + 1, 'slide_change');
        },
        'close': () => {
          lastTrackedSlideIndex = -1;
        }
      }
    });
  } catch (error) {
    console.error('Failed to initialize gallery lightbox:', error);
  }
}

export function initVideoPlayers(root: Element | Document = document) {
  const players = Array.from(root.querySelectorAll('[data-template-video]') || []);
  if (!players.length) return;

  players.forEach((player) => {
    if ((player as HTMLElement).dataset.bound === 'true') return;
    (player as HTMLElement).dataset.bound = 'true';

    const video = player.querySelector('video');
    const playBtn = player.querySelector('[data-template-video-play]');
    if (!(player instanceof HTMLElement) || !(video instanceof HTMLVideoElement) || !(playBtn instanceof HTMLButtonElement)) return;

    const showPosterState = () => {
      player.classList.remove('is-playing');
      video.controls = false;
    };

    playBtn.addEventListener('click', () => {
      video.controls = true;
      video.play().catch(showPosterState);
    });

    let lastPlayTrackTime = 0;
    playBtn.addEventListener('click', () => {
      video.controls = true;
      video.play().catch(showPosterState);
      const now = Date.now();
      if (now - lastPlayTrackTime > 1500) {
        lastPlayTrackTime = now;
        try {
          sendAnalyticsEvent('play_video', {
            metadata: { src: video.currentSrc || video.src || '' }
          });
        } catch (_) {}
      }
    });

    video.addEventListener('play', () => {
      player.classList.add('is-playing');
      video.controls = true;
    });
    video.addEventListener('pause', showPosterState);
    video.addEventListener('ended', showPosterState);
  });
}

export function initRevealAnimations(root: Element | Document = document) {
  const animatedItems = Array.from(root.querySelectorAll('[data-animate]') || []);
  if (!animatedItems.length) return;

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (reduceMotion || !('IntersectionObserver' in window)) {
    animatedItems.forEach((item) => item.classList.add('is-animated'));
    return;
  }

  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add('is-animated');
      observer.unobserve(entry.target);
    });
  }, {
    threshold: 0.04,
    rootMargin: '0px 0px -8% 0px'
  });

  animatedItems.forEach((item) => {
    if (item instanceof HTMLElement) {
      if (!item.style.getPropertyValue('--animate-delay')) {
        const wishesList = item.closest('.wishes-list');
        if (wishesList && wishesList !== item) {
          const listItems = Array.from(wishesList.querySelectorAll(':scope > [data-animate]'));
          const idx = listItems.indexOf(item);
          if (idx >= 0) {
            item.style.setProperty('--animate-delay', `${Math.min(idx * 140, 800)}ms`);
          }
        } else {
          const container = item.closest(
            '.event-card, .closing-row, .couple-section__person, .couple-swiss__wrapper, .couple-swiss, .story-section, .countdown-section, .rsvp-section, .gift-section'
          );
          if (container && container !== item) {
            const containerItems = Array.from(container.querySelectorAll('[data-animate]'));
            const idx = containerItems.indexOf(item);
            if (idx >= 0) {
              item.style.setProperty('--animate-delay', `${Math.min(idx * 180, 1200)}ms`);
            }
          } else {
            const parent = item.parentElement;
            if (parent) {
              const computedStyle = window.getComputedStyle(parent);
              const display = computedStyle.display;
              const colCount = (display === 'grid' || display === 'inline-grid')
                ? computedStyle.gridTemplateColumns.split(' ').filter(Boolean).length
                : 1;
              const isGrid = colCount > 1 || 
                             parent.classList.contains('gallery-grid') || 
                             parent.classList.contains('couple-section__list') ||
                             parent.classList.contains('gallery-section__grid');

              const siblings = Array.from(parent.querySelectorAll(':scope > [data-animate]'));
              if (siblings.length > 1) {
                const siblingIndex = siblings.indexOf(item);
                if (siblingIndex >= 0) {
                  let delay = 0;
                  if (isGrid) {
                    const cols = colCount > 1 ? colCount : 2;
                    const col = siblingIndex % cols;
                    const row = Math.floor(siblingIndex / cols);
                    delay = Math.min(col * 140 + row * 80, 800);
                  } else {
                    delay = Math.min(siblingIndex * 180, 1200);
                  }
                  item.style.setProperty('--animate-delay', `${delay}ms`);
                }
              }
            }
          }
        }
      }
    }
    observer.observe(item);
  });
}

export function initBackgroundAudioHandler(
  song: HTMLAudioElement | null | undefined,
  audioBtn?: HTMLElement | null,
  getIsPlaying?: () => boolean,
  setIsPlaying?: (playing: boolean) => void
) {
  if (!song || typeof document === 'undefined') return;

  const updateUI = () => {
    if (audioBtn) {
      if (song.paused) {
        audioBtn.classList.remove('audio-toggle--playing');
        audioBtn.setAttribute('aria-pressed', 'false');
      } else {
        audioBtn.classList.add('audio-toggle--playing');
        audioBtn.setAttribute('aria-pressed', 'true');
      }
    }
    if (typeof setIsPlaying === 'function') {
      setIsPlaying(!song.paused);
    }
  };

  let wasPlayingBeforeHidden = false;
  let lastAudioPlayTrackTime = 0;
  let lastAudioPauseTrackTime = 0;

  song.addEventListener('play', () => {
    updateUI();
  });

  song.addEventListener('pause', () => {
    updateUI();
  });

  if (audioBtn && !(audioBtn as any).__audioHandlerBound) {
    (audioBtn as any).__audioHandlerBound = true;
    audioBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const now = Date.now();
      if (song.paused) {
        song.play().catch(() => {});
        if (now - lastAudioPlayTrackTime > 400) {
          lastAudioPlayTrackTime = now;
          try {
            sendAnalyticsEvent('play_music');
          } catch (_) {}
        }
      } else {
        song.pause();
        if (now - lastAudioPauseTrackTime > 400) {
          lastAudioPauseTrackTime = now;
          try {
            sendAnalyticsEvent('pause_music');
          } catch (_) {}
        }
      }
    });
  }

  const handleVisibilityChange = () => {
    if (document.hidden) {
      if (!song.paused) {
        wasPlayingBeforeHidden = true;
        song.pause();
        updateUI();
      }
    } else {
      if (wasPlayingBeforeHidden) {
        wasPlayingBeforeHidden = false;
        song.play().catch(() => {});
        updateUI();
      }
    }
  };

  const handlePageHide = () => {
    if (!song.paused) {
      song.pause();
    }
  };

  document.addEventListener('visibilitychange', handleVisibilityChange);
  window.addEventListener('pagehide', handlePageHide);
}

/**
 * Coordinates background hero video playback across cover state, reduced-motion,
 * Save-Data hints, and tab visibility changes so offscreen/locked views avoid wasting bandwidth.
 */
export function initBackgroundVideoHandler(
  root: Element | Document = document,
  options?: { selector?: string; hasCover?: boolean }
) {
  const selector = options?.selector || '[data-template-bg-video], .main-bg-layer__video, video[data-template-autoplay]';
  const videos = Array.from(root.querySelectorAll(selector)).filter(
    (el): el is HTMLVideoElement => el instanceof HTMLVideoElement
  );

  if (!videos.length || typeof window === 'undefined') {
    return { play: () => {}, pause: () => {} };
  }

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  const saveData = Boolean(connection?.saveData);
  const blocked = reduceMotion || saveData;

  let playbackAllowed = !options?.hasCover && !blocked;

  const pauseAll = () => {
    videos.forEach((video) => {
      video.removeAttribute('autoplay');
      video.pause();
    });
  };

  const playAll = () => {
    if (blocked) {
      pauseAll();
      return;
    }
    playbackAllowed = true;
    videos.forEach((video) => {
      video.muted = true;
      video.play().catch(() => {});
    });
  };

  if (options?.hasCover || blocked) {
    pauseAll();
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      pauseAll();
    } else if (playbackAllowed) {
      playAll();
    }
  });

  window.addEventListener('pagehide', pauseAll);

  return { play: playAll, pause: pauseAll };
}
