import { getLenis, initLenis } from './lenis-smooth-scroll';

interface ModelContextNavigator extends Navigator {
  modelContext?: {
    provideContext?: (context: unknown, options?: { signal?: AbortSignal }) => void;
    registerTool?: (tool: unknown, options?: { signal?: AbortSignal }) => void;
  };
}

const INTRO_ENTER_MS = 1100;
const INTRO_HOLD_MS = 700;
const INTRO_RING_SHRINK_MS = 1500;
const INTRO_EXIT_MS = 1250;
const INTRO_TOTAL_MS = INTRO_ENTER_MS + INTRO_HOLD_MS + INTRO_RING_SHRINK_MS + INTRO_EXIT_MS;
const HERO_REVEAL_MS = 3600;
const HERO_REVEAL_INTERVAL_MS = 6000;
const HERO_SWIPE_REVEAL_MS = 550;
const HERO_SWIPE_THRESHOLD_PX = 36;
const HERO_DRAG_INTENT_PX = 10;
const HERO_INTRO_REVEAL_MS = 650;
const HERO_INTRO_INTERVAL_MS = 820;
const POST_INTRO_DELAY_MS = 1800;
const PROMO_DURATION_MS = 2 * 24 * 60 * 60 * 1000;

function resetStyles(el: HTMLElement | null, props: string[]) {
  if (!el) return;
  for (const prop of props) {
    el.style.removeProperty(prop);
  }
}

function initMobileMenu() {
  const menuToggle = document.getElementById('menu-toggle');
  const navLinks = document.querySelector<HTMLElement>('.nav-links');
  if (!menuToggle || !navLinks) return;

  const updateMenuPosition = () => {
    if (window.innerWidth > 768) {
      navLinks.style.cssText = '';
      return;
    }

    const rect = menuToggle.getBoundingClientRect();
    const menuHeight = navLinks.offsetHeight;
    const menuWidth = navLinks.offsetWidth;
    const labelEl = menuToggle.querySelector<HTMLElement>('.menu-toggle__label');
    const labelClearance =
      labelEl && !menuToggle.classList.contains('is-scrolled') ? labelEl.offsetHeight + 6 : 0;

    let topPos =
      rect.bottom + 16 + menuHeight > window.innerHeight
        ? rect.top - menuHeight - 10 - labelClearance
        : rect.bottom + 10;
    topPos = Math.max(16, Math.min(topPos, window.innerHeight - menuHeight - 16));

    let leftPos = rect.right - menuWidth;
    leftPos = Math.max(16, Math.min(leftPos, window.innerWidth - menuWidth - 16));

    navLinks.style.position = 'fixed';
    navLinks.style.top = `${topPos}px`;
    navLinks.style.bottom = 'auto';
    navLinks.style.left = `${leftPos}px`;
    navLinks.style.right = 'auto';
  };

  const closeMenu = () => {
    navLinks.classList.remove('is-open');
    menuToggle.classList.remove('is-open');
    menuToggle.setAttribute('aria-expanded', 'false');
  };

  menuToggle.addEventListener('click', () => {
    const isOpen = navLinks.classList.toggle('is-open');
    menuToggle.classList.toggle('is-open', isOpen);
    menuToggle.setAttribute('aria-expanded', String(isOpen));
    if (isOpen) updateMenuPosition();
  });

  navLinks.querySelectorAll('a').forEach((anchor) => {
    anchor.addEventListener('click', closeMenu);
  });

  document.addEventListener('pointerdown', (e) => {
    if (!navLinks.classList.contains('is-open')) return;
    if (e.target instanceof Node && !menuToggle.contains(e.target) && !navLinks.contains(e.target)) {
      closeMenu();
    }
  });

  window.addEventListener('resize', () => {
    if (navLinks.classList.contains('is-open')) updateMenuPosition();
  });
}

function initLoginModal() {
  const loginModal = document.getElementById('login-modal');
  const loginModalClose = document.getElementById('login-modal-close');
  const loginModalCloseBtn = document.getElementById('login-modal-close-btn');
  const loginForm = document.getElementById('login-form-unified');
  const usernameInput = document.getElementById('username') as HTMLInputElement | null;

  if (!loginModal || !loginModalClose || !loginModalCloseBtn) return;

  const openModal = () => {
    loginModal.setAttribute('open', 'true');
    document.body.style.overflow = 'hidden';
  };

  const closeModal = () => {
    loginModal.removeAttribute('open');
    document.body.style.overflow = '';
  };

  loginModalClose.addEventListener('click', closeModal);
  loginModalCloseBtn.addEventListener('click', closeModal);

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && loginModal.hasAttribute('open')) {
      closeModal();
    }
  });

  if (!loginForm) return;
  const urlParams = new URLSearchParams(window.location.search);
  const loginType = urlParams.get('login');
  if (loginType !== 'admin' && loginType !== 'client') return;

  openModal();
  if (loginType === 'admin' && usernameInput) {
    usernameInput.value = 'admin';
  }

  const errParam = urlParams.get('error');
  if ((errParam === '1' || errParam === 'link_used') && !document.getElementById('admin-error')) {
    const errorMsg = document.createElement('p');
    errorMsg.id = 'admin-error';
    errorMsg.className = 'login-modal__error';
    errorMsg.textContent =
      errParam === 'link_used'
        ? 'Akun sudah diklaim. Silakan login dengan password Anda.'
        : 'Username atau Password salah.';
    loginForm.insertBefore(errorMsg, loginForm.querySelector('.submit-btn'));
  }
}

function initTemplateCatalog() {
  const templateGridStage = document.getElementById('template-grid-stage');
  const templateGrid = document.getElementById('template-grid');
  const filterBtns = document.querySelectorAll<HTMLButtonElement>('.template-filter-btn');
  const sortRoot = document.getElementById('template-sort');
  const sortTrigger = document.getElementById('template-sort-trigger') as HTMLButtonElement | null;
  const sortMenu = document.getElementById('template-sort-menu');
  const sortValueEl = document.getElementById('template-sort-value');
  const sortOptions = document.querySelectorAll<HTMLButtonElement>('.template-sort__option');
  const templateCardEls = document.querySelectorAll<HTMLElement>('.template-grid .template-card');
  const emptyStateEl = document.getElementById('template-empty');

  const moveVariantIndicator = (group: Element | null, btn: HTMLElement | null) => {
    const indicator = group?.querySelector<HTMLElement>('.template-card__variant-indicator');
    if (!indicator || !btn || btn.offsetWidth === 0) return;
    indicator.style.width = `${btn.offsetWidth}px`;
    indicator.style.left = `${btn.offsetLeft}px`;
  };

  const syncAllVariantIndicators = () => {
    document.querySelectorAll<HTMLElement>('.template-card__variants').forEach((group) => {
      const activeBtn = group.querySelector<HTMLElement>('.template-card__variant-btn.is-active');
      if (activeBtn) moveVariantIndicator(group, activeBtn);
    });
  };

  requestAnimationFrame(syncAllVariantIndicators);
  document.fonts?.ready.then(syncAllVariantIndicators);
  const FILTER_EXIT_MS = 160;
  const FILTER_ENTER_MS = 400;
  const reduceMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  const cardList = Array.from(templateCardEls);

  let activeFilter =
    document.querySelector<HTMLButtonElement>('.template-filter-btn.is-active')?.getAttribute('data-filter') ||
    'pernikahan';
  let activeSort =
    document.querySelector<HTMLButtonElement>('.template-sort__option.is-active')?.getAttribute('data-sort') ||
    'price-desc';
  let appliedDomSort = activeSort;
  let filterSwapTimer = 0;
  let filterCleanupTimer = 0;
  let activeFilterRunId = 0;

  const clearFilterTimers = () => {
    if (filterSwapTimer) {
      window.clearTimeout(filterSwapTimer);
      filterSwapTimer = 0;
    }
    if (filterCleanupTimer) {
      window.clearTimeout(filterCleanupTimer);
      filterCleanupTimer = 0;
    }
  };

  const resetStageHeightLock = () => {
    if (!templateGridStage) return;
    templateGridStage.classList.remove('is-height-transitioning');
    templateGridStage.style.removeProperty('height');
  };

  const predecodeCardImages = (cards: HTMLElement[]) => {
    for (const card of cards) {
      const img = card.querySelector<HTMLImageElement>('.template-card__media img');
      if (!img) continue;
      img.loading = 'eager';
      if (typeof img.decode === 'function') {
        img.decode().catch(() => {});
      }
    }
  };

  const finishFilterAnimation = (runId: number) => {
    if (runId !== activeFilterRunId) return;
    filterCleanupTimer = 0;
    templateGrid?.classList.remove('is-filtering-in', 'is-filter-enter', 'is-filtering-out');
    resetStageHeightLock();
    getLenis()?.resize();
  };

  window.addEventListener('resize', () => {
    if (templateGridStage?.classList.contains('is-height-transitioning')) {
      resetStageHeightLock();
    }
    syncAllVariantIndicators();
  });

  if (templateGrid) {
    templateGrid.addEventListener('click', (e) => {
      const target = e.target;
      if (!(target instanceof HTMLElement)) return;

      const variantBtn = target.closest<HTMLButtonElement>('.template-card__variant-btn');
      if (variantBtn) {
        e.stopPropagation();
        const card = variantBtn.closest<HTMLElement>('.template-card');
        const group = variantBtn.closest<HTMLElement>('.template-card__variants');
        if (!card) return;

        card.querySelectorAll('.template-card__variant-btn').forEach((btn) => btn.classList.remove('is-active'));
        variantBtn.classList.add('is-active');
        moveVariantIndicator(group, variantBtn);

        const previewLink = card.querySelector<HTMLAnchorElement>('.template-card__btn-preview');
        const nextPreviewUrl = variantBtn.getAttribute('data-preview-url');
        const nextCtaLabel = variantBtn.getAttribute('data-cta-label');
        const nextPrice = variantBtn.getAttribute('data-price');
        const nextPromoPrice = variantBtn.getAttribute('data-promo-price');

        if (previewLink && nextPreviewUrl) previewLink.setAttribute('href', nextPreviewUrl);
        if (previewLink && nextCtaLabel) previewLink.textContent = nextCtaLabel;

        const priceOriginalEl = card.querySelector('.template-card__price--original s');
        const pricePromoEl = card.querySelector('.template-card__price--promo');
        const regularPriceEl = card.querySelector(
          '.template-card__price:not(.template-card__price--original):not(.template-card__price--promo)'
        );

        if (nextPromoPrice && pricePromoEl) pricePromoEl.textContent = nextPromoPrice;
        if (nextPrice && priceOriginalEl) {
          priceOriginalEl.textContent = nextPrice;
        } else if (nextPrice && regularPriceEl) {
          regularPriceEl.textContent = nextPrice;
        }

        const gtagFn = (window as unknown as { gtag?: (...args: unknown[]) => void }).gtag;
        if (typeof gtagFn === 'function') {
          gtagFn('event', 'select_template_variant', {
            template_key: card.getAttribute('data-template-key') || '',
            variant_label: variantBtn.textContent?.trim() || ''
          });
        }
        return;
      }

      const previewBtn = target.closest<HTMLAnchorElement>('.template-card__btn-preview');
      if (previewBtn) {
        const cardEl = previewBtn.closest<HTMLElement>('.template-card');
        const gtagFn = (window as unknown as { gtag?: (...args: unknown[]) => void }).gtag;
        if (typeof gtagFn === 'function') {
          gtagFn('event', 'view_template_demo', {
            template_key: cardEl?.getAttribute('data-template-key') || '',
            cta_label: previewBtn.textContent?.trim() || 'Lihat Demo',
            preview_url: previewBtn.getAttribute('href') || ''
          });
        }
        return;
      }

      const card = target.closest<HTMLElement>('.template-card');
      if (!card) return;

      const selection = window.getSelection();
      if (selection && selection.toString().trim().length > 0) return;

      const previewLink = card.querySelector<HTMLAnchorElement>('.template-card__btn-preview');
      if (previewLink?.href) previewLink.click();
    });

    templateGrid.addEventListener('auxclick', (e) => {
      if (e.button !== 1) return;
      const target = e.target;
      if (!(target instanceof HTMLElement)) return;
      if (
        target.closest('.template-card__variant-btn') ||
        target.closest('.template-card__btn-preview')
      ) {
        return;
      }
      const previewLink = target.closest('.template-card')?.querySelector<HTMLAnchorElement>('.template-card__btn-preview');
      if (previewLink?.href) {
        window.open(previewLink.href, '_blank', 'noopener,noreferrer');
      }
    });
  }

  const getSortedCards = (sortKey: string) => {
    const sorted = [...cardList];
    sorted.sort((a, b) => {
      const defA = Number(a.getAttribute('data-sort-default') || 0);
      const defB = Number(b.getAttribute('data-sort-default') || 0);
      if (sortKey === 'price-asc') {
        const priceA = Number(a.getAttribute('data-sort-price') || 0);
        const priceB = Number(b.getAttribute('data-sort-price') || 0);
        return priceA - priceB || defA - defB;
      }
      if (sortKey === 'best-seller') {
        const popA = Number(a.getAttribute('data-sort-popularity') || 0);
        const popB = Number(b.getAttribute('data-sort-popularity') || 0);
        return popB - popA || defA - defB;
      }
      return defA - defB;
    });
    return sorted;
  };

  const applyCatalogState = (filter: string, sort: string, immediate = false) => {
    activeFilter = filter;
    activeSort = sort;
    const runId = ++activeFilterRunId;
    clearFilterTimers();

    const orderedCards = getSortedCards(sort);
    const matchingCards: HTMLElement[] = [];
    for (const card of orderedCards) {
      if ((card.getAttribute('data-category') || 'pernikahan') === filter) {
        matchingCards.push(card);
      }
    }

    const syncDomCards = () => {
      if (!templateGrid) return;
      if (sort !== appliedDomSort) {
        const frag = document.createDocumentFragment();
        for (const card of orderedCards) {
          frag.appendChild(card);
        }
        templateGrid.appendChild(frag);
        appliedDomSort = sort;
      }

      let visibleIndex = 0;
      for (const card of orderedCards) {
        const isMatch = (card.getAttribute('data-category') || 'pernikahan') === filter;
        card.classList.toggle('is-filtered-out', !isMatch);
        if (isMatch) {
          card.style.setProperty('--template-i', String(visibleIndex++));
          if (!immediate) card.classList.add('is-visible');
        }
      }
      if (emptyStateEl) {
        emptyStateEl.classList.toggle('hidden', matchingCards.length > 0);
      }
      if (sortRoot) {
        const hideSort = matchingCards.length <= 1;
        sortRoot.classList.toggle('is-hidden', hideSort);
        sortRoot.setAttribute('aria-hidden', String(hideSort));
        if (hideSort) setSortDropdownOpen(false);
      }
    };

    if (immediate || reduceMotionQuery.matches || !templateGrid || !templateGridStage) {
      templateGrid?.classList.remove('is-filtering-out', 'is-filter-enter', 'is-filtering-in');
      resetStageHeightLock();
      syncDomCards();

      requestAnimationFrame(syncAllVariantIndicators);
      getLenis()?.resize();
      return;
    }

    predecodeCardImages(matchingCards);

    // Freeze the outer stage height so cards inside #template-grid keep their natural grid tracks.
    const startHeight = templateGridStage.getBoundingClientRect().height;
    templateGridStage.classList.remove('is-height-transitioning');
    templateGridStage.style.height = `${startHeight}px`;

    templateGrid.classList.remove('is-filter-enter', 'is-filtering-in');
    templateGrid.classList.add('is-filtering-out');

    filterSwapTimer = window.setTimeout(() => {
      if (runId !== activeFilterRunId) return;
      filterSwapTimer = 0;

      const fromHeight = templateGridStage.getBoundingClientRect().height;

      templateGrid.classList.remove('is-filtering-out', 'is-filtering-in');
      templateGrid.classList.add('is-filter-enter');

      syncDomCards();
      syncAllVariantIndicators();

      templateGridStage.classList.remove('is-height-transitioning');
      templateGridStage.style.height = 'auto';
      const toHeight = templateGridStage.getBoundingClientRect().height;

      templateGridStage.style.height = `${fromHeight}px`;
      void templateGridStage.offsetHeight;

      if (Math.abs(toHeight - fromHeight) > 0.5) {
        templateGridStage.classList.add('is-height-transitioning');
        templateGridStage.style.height = `${toHeight}px`;
      } else {
        templateGridStage.style.removeProperty('height');
      }

      templateGrid.classList.remove('is-filter-enter');
      templateGrid.classList.add('is-filtering-in');

      filterCleanupTimer = window.setTimeout(() => finishFilterAnimation(runId), FILTER_ENTER_MS + 40);
    }, FILTER_EXIT_MS);
  };

  const setActiveFilterButton = (targetBtn: HTMLButtonElement) => {
    filterBtns.forEach((b) => {
      const isSelected = b === targetBtn;
      b.classList.toggle('is-active', isSelected);
      b.setAttribute('aria-selected', String(isSelected));
    });
  };

  const setSortDropdownOpen = (open: boolean, focusTarget: 'active' | 'none' = 'none') => {
    if (!sortRoot || !sortTrigger || !sortMenu) return;
    sortRoot.classList.toggle('is-open', open);
    sortTrigger.setAttribute('aria-expanded', String(open));
    sortMenu.setAttribute('aria-hidden', String(!open));
    if (open && focusTarget === 'active') {
      const targetOpt =
        sortRoot.querySelector<HTMLButtonElement>('.template-sort__option.is-active') ||
        sortOptions[0];
      requestAnimationFrame(() => targetOpt?.focus());
    }
  };

  const setActiveSortOption = (targetBtn: HTMLButtonElement) => {
    sortOptions.forEach((b) => {
      const isSelected = b === targetBtn;
      b.classList.toggle('is-active', isSelected);
      b.setAttribute('aria-selected', String(isSelected));
    });
    const label = targetBtn.querySelector('span')?.textContent?.trim();
    if (sortValueEl && label) {
      sortValueEl.textContent = label;
    }
  };

  const syncUrlParams = () => {
    try {
      const url = new URL(window.location.href);
      if (activeFilter === 'pernikahan') {
        url.searchParams.delete('kategori');
        url.searchParams.delete('category');
        url.searchParams.delete('filter');
      } else {
        url.searchParams.set('kategori', activeFilter);
      }
      if (activeSort === 'price-desc') {
        url.searchParams.delete('urut');
        url.searchParams.delete('sort');
      } else {
        url.searchParams.set('urut', activeSort === 'best-seller' ? 'terlaris' : 'terendah');
      }
      window.history.replaceState({}, '', url.toString());
    } catch {
      // Ignore history restriction errors in sandboxed frames.
    }
  };

  filterBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const filter = btn.getAttribute('data-filter') || 'pernikahan';
      if (filter === activeFilter) return;

      setSortDropdownOpen(false);
      setActiveFilterButton(btn);
      applyCatalogState(filter, activeSort);
      syncUrlParams();
    });
  });

  sortTrigger?.addEventListener('click', () => {
    const isOpen = sortRoot?.classList.contains('is-open') ?? false;
    setSortDropdownOpen(!isOpen);
  });

  sortTrigger?.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setSortDropdownOpen(true, 'active');
    }
  });

  const optionList = Array.from(sortOptions);
  sortOptions.forEach((btn, idx) => {
    btn.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        optionList[(idx + 1) % optionList.length]?.focus();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        optionList[(idx - 1 + optionList.length) % optionList.length]?.focus();
      } else if (e.key === 'Home') {
        e.preventDefault();
        optionList[0]?.focus();
      } else if (e.key === 'End') {
        e.preventDefault();
        optionList[optionList.length - 1]?.focus();
      }
    });

    btn.addEventListener('click', () => {
      const sort = btn.getAttribute('data-sort') || 'price-desc';
      setSortDropdownOpen(false);
      if (sort === activeSort) return;

      setActiveSortOption(btn);
      applyCatalogState(activeFilter, sort);
      syncUrlParams();

      const gtagFn = (window as unknown as { gtag?: (...args: unknown[]) => void }).gtag;
      if (typeof gtagFn === 'function') {
        gtagFn('event', 'sort_template_catalog', {
          category: activeFilter,
          sort_by: sort
        });
      }
    });
  });

  document.addEventListener('pointerdown', (e) => {
    if (!sortRoot?.classList.contains('is-open')) return;
    if (e.target instanceof Node && !sortRoot.contains(e.target)) {
      setSortDropdownOpen(false);
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && sortRoot?.classList.contains('is-open')) {
      setSortDropdownOpen(false);
      sortTrigger?.focus();
    }
  });

  try {
    const initialParams = new URLSearchParams(window.location.search);
    const targetCategory =
      initialParams.get('kategori') || initialParams.get('category') || initialParams.get('filter');
    const rawSort = (initialParams.get('urut') || initialParams.get('sort') || '').toLowerCase();

    let nextFilter = activeFilter;
    let nextSort = activeSort;

    if (targetCategory?.toLowerCase() === 'metatah') {
      const metatahBtn = document.querySelector<HTMLButtonElement>('.template-filter-btn[data-filter="metatah"]');
      if (metatahBtn) {
        setActiveFilterButton(metatahBtn);
        nextFilter = 'metatah';
      }
    }

    const mappedSort =
      rawSort === 'terlaris' || rawSort === 'best-seller'
        ? 'best-seller'
        : rawSort === 'terendah' || rawSort === 'termurah' || rawSort === 'price-asc'
          ? 'price-asc'
          : '';
    if (mappedSort) {
      const sortBtn = document.querySelector<HTMLButtonElement>(`.template-sort__option[data-sort="${mappedSort}"]`);
      if (sortBtn) {
        setActiveSortOption(sortBtn);
        nextSort = mappedSort;
      }
    }

    if (nextFilter !== 'pernikahan' || nextSort !== 'price-desc') {
      applyCatalogState(nextFilter, nextSort, true);
    }
  } catch {
    // Ignore invalid URL query parsing.
  }
}

function initDashboardTabs() {
  const tabsContainer = document.querySelector<HTMLElement>('.dashboard-tabs');
  if (!tabsContainer) return;

  const nav = tabsContainer.querySelector<HTMLElement>('.dashboard-tabs__nav');
  const indicator = nav?.querySelector<HTMLElement>('.dashboard-tabs__indicator') || null;
  const btns = tabsContainer.querySelectorAll<HTMLButtonElement>('.dashboard-tabs__btn');
  const infoItems = tabsContainer.querySelectorAll<HTMLElement>('.dashboard-tabs__info-item');
  const panels = tabsContainer.querySelectorAll<HTMLElement>('.dashboard-tabs__panel');

  const moveIndicator = (btn: HTMLElement | null) => {
    if (!indicator || !btn || btn.offsetWidth === 0) return;
    indicator.style.width = `${btn.offsetWidth}px`;
    indicator.style.left = `${btn.offsetLeft}px`;
  };

  const setActiveTab = (tab: string | undefined) => {
    if (!tab) return;
    btns.forEach((btn) => {
      const isActive = btn.dataset.tab === tab;
      btn.classList.toggle('is-active', isActive);
      if (isActive) moveIndicator(btn);
    });

    infoItems.forEach((item) => {
      const isActive = item.dataset.tab === tab;
      item.classList.toggle('is-active', isActive);
      item.setAttribute('aria-selected', isActive ? 'true' : 'false');
    });

    panels.forEach((panel) => {
      panel.classList.toggle('is-active', panel.dataset.panel === tab);
    });
  };

  const syncActiveIndicator = () => {
    const activeBtn = tabsContainer.querySelector<HTMLElement>('.dashboard-tabs__btn.is-active');
    if (activeBtn) moveIndicator(activeBtn);
  };

  requestAnimationFrame(syncActiveIndicator);
  document.fonts?.ready.then(syncActiveIndicator);

  btns.forEach((btn) => {
    btn.addEventListener('click', () => setActiveTab(btn.dataset.tab));
  });

  infoItems.forEach((item) => {
    item.addEventListener('click', () => setActiveTab(item.dataset.tab));
    item.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        setActiveTab(item.dataset.tab);
      }
    });
  });

  window.addEventListener('resize', () => {
    const cur = tabsContainer.querySelector<HTMLElement>('.dashboard-tabs__btn.is-active');
    if (cur) moveIndicator(cur);
  });
}

function initDashboardLightbox() {
  const selector = '.dashboard-tabs__screenshot[data-fancybox="dashboard-showcase"]';
  const triggers = document.querySelectorAll<HTMLAnchorElement>(selector);
  if (!triggers.length) return;

  let isBound = false;
  let fancyboxPromise: Promise<typeof import('@fancyapps/ui')> | null = null;
  const options = {
    groupAll: false,
    placeFocusBack: false,
    Hash: false as const,
    Carousel: {
      infinite: true,
      Toolbar: {
        display: {
          left: ['counter'],
          middle: ['zoomIn', 'zoomOut', 'toggle1to1', 'reset'],
          right: ['close'],
        },
      },
      Thumbs: false as const,
    },
  };

  const loadFancybox = () => {
    if (!fancyboxPromise) {
      fancyboxPromise = Promise.all([
        import('@fancyapps/ui/dist/fancybox/fancybox.css'),
        import('../styles/fancybox-custom.scss'),
        import('@fancyapps/ui'),
      ]).then(([, , mod]) => mod);
    }
    return fancyboxPromise;
  };

  loadFancybox()
    .then(({ Fancybox }) => {
      Fancybox.bind(document.body, selector, options);
      isBound = true;
    })
    .catch((err) => {
      console.error('Failed to initialize dashboard lightbox:', err);
    });

  // Prevent navigating to raw image URL if clicked before async module loads.
  triggers.forEach((trigger) => {
    trigger.addEventListener('click', (event) => {
      if (isBound) return;
      event.preventDefault();
      loadFancybox().then(({ Fancybox }) => {
        if (!isBound) {
          Fancybox.bind(document.body, selector, options);
          isBound = true;
        }
        Fancybox.fromTriggerEl(trigger, options);
      });
    });
  });
}

function initAccordionGroup(itemSelector: string, btnSelector: string, contentSelector: string) {
  const items = Array.from(document.querySelectorAll<HTMLElement>(itemSelector)).map((item) => ({
    item,
    btn: item.querySelector<HTMLButtonElement>(btnSelector),
    content: item.querySelector<HTMLElement>(contentSelector)
  }));

  for (const entry of items) {
    if (!entry.btn || !entry.content) continue;
    entry.btn.addEventListener('click', () => {
      const wasActive = entry.item.classList.contains('active');

      for (const other of items) {
        other.item.classList.remove('active');
        other.btn?.setAttribute('aria-expanded', 'false');
        if (other.content) {
          other.content.style.maxHeight = '';
          other.content.setAttribute('aria-hidden', 'true');
        }
      }

      if (!wasActive && entry.content) {
        entry.item.classList.add('active');
        entry.btn?.setAttribute('aria-expanded', 'true');
        entry.content.setAttribute('aria-hidden', 'false');
        entry.content.style.maxHeight = `${entry.content.scrollHeight}px`;
      }
    });
  }
}

function initPromoPopup() {
  const popup = document.getElementById('promo-popup');
  if (!popup) return;

  const closeBtn = popup.querySelector<HTMLButtonElement>('.promo-popup__close');
  const ctaBtn = popup.querySelector<HTMLAnchorElement>('.promo-popup__cta');
  const overlay = popup.querySelector<HTMLElement>('.promo-popup__overlay');
  const cdDays = document.getElementById('cd-days');
  const cdHours = document.getElementById('cd-hours');
  const cdMinutes = document.getElementById('cd-minutes');
  const cdSeconds = document.getElementById('cd-seconds');

  let timerId = 0;

  const getDeadline = (): number => {
    const now = Date.now();
    const stored = localStorage.getItem('senadda_promo_end');
    const parsed = stored ? parseInt(stored, 10) : NaN;
    if (Number.isFinite(parsed) && parsed > now) return parsed;
    const next = now + PROMO_DURATION_MS;
    localStorage.setItem('senadda_promo_end', String(next));
    return next;
  };

  let endTime = getDeadline();

  const updateCountdown = () => {
    const now = Date.now();
    let distance = endTime - now;
    if (distance < 0) {
      endTime = now + PROMO_DURATION_MS;
      localStorage.setItem('senadda_promo_end', String(endTime));
      distance = PROMO_DURATION_MS;
    }

    const d = Math.floor(distance / 86400000);
    const h = Math.floor((distance % 86400000) / 3600000);
    const m = Math.floor((distance % 3600000) / 60000);
    const s = Math.floor((distance % 60000) / 1000);

    if (cdDays) cdDays.textContent = String(d).padStart(2, '0');
    if (cdHours) cdHours.textContent = String(h).padStart(2, '0');
    if (cdMinutes) cdMinutes.textContent = String(m).padStart(2, '0');
    if (cdSeconds) cdSeconds.textContent = String(s).padStart(2, '0');
  };

  const closePopup = () => {
    popup.classList.remove('is-visible');
    if (timerId) {
      window.clearInterval(timerId);
      timerId = 0;
    }
    window.setTimeout(() => popup.classList.add('hidden'), 400);
    localStorage.setItem('senadda_promo_closed', 'true');
  };

  if (!localStorage.getItem('senadda_promo_closed')) {
    window.setTimeout(() => {
      updateCountdown();
      timerId = window.setInterval(updateCountdown, 1000);
      popup.classList.remove('hidden');
      window.setTimeout(() => popup.classList.add('is-visible'), 50);
    }, 6100);
  }

  closeBtn?.addEventListener('click', closePopup);
  overlay?.addEventListener('click', closePopup);
  ctaBtn?.addEventListener('click', closePopup);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && popup.classList.contains('is-visible')) {
      closePopup();
    }
  });
}

function initHeroAndScroll() {
  if ('scrollRestoration' in history) {
    history.scrollRestoration = 'manual';
  }
  if (!window.location.hash) {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }

  const mainEl = document.querySelector<HTMLElement>('main');
  const wrapperEl = document.getElementById('main-content-wrapper');
  const startEl = document.querySelector<HTMLElement>('.start');
  const sections = document.querySelectorAll<HTMLElement>('[data-section]');
  const parallaxItems = Array.from(document.querySelectorAll<HTMLElement>('[data-parallax]'));
  const heroSection = document.querySelector<HTMLElement>('.hero-shell');
  const heroPlaceholder = document.querySelector<HTMLElement>('.hero-shell-placeholder');
  const heroMotionEl = document.querySelector<HTMLElement>('.hero-motion');
  const heroMotionCards = Array.from(document.querySelectorAll<HTMLElement>('[data-hero-motion-card]'));
  const anchorLinks = document.querySelectorAll<HTMLAnchorElement>('a[href^="#"]');
  const menuBtn = document.getElementById('menu-toggle');
  const navLinks = document.querySelector<HTMLElement>('.nav-links');
  const waBtn = document.getElementById('floating-wa');
  const waAnchor = document.getElementById('hero-wa-anchor');

  const updateReveal = () => {
    if (!mainEl || !startEl) return;
    const footerHeight = startEl.offsetHeight;
    // Switch to normal flow on ultra-short viewports so fixed curtain reveal never clips top content.
    const fitsInViewport = footerHeight > 0 && footerHeight <= window.innerHeight - 16;
    startEl.classList.toggle('start--static', !fitsInViewport);
    mainEl.style.paddingBottom = fitsInViewport ? `${footerHeight}px` : '0px';
  };

  window.addEventListener('resize', updateReveal);
  window.addEventListener('load', updateReveal);
  if (startEl && typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(updateReveal).observe(startEl);
  }
  updateReveal();

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let lastScrollY = 0;
  let activeHeroMotionCard = 0;
  let isHeroMotionAnimating = false;
  let isPointerDraggingHero = false;
  let heroRevealFinishTimer = 0;
  let heroAutoSlideTimer = 0;
  let scrollRafId = 0;

  const isIntroScrollLocked = () =>
    document.documentElement.classList.contains('intro-scroll-lock');

  const keepIntroAtTop = (event?: Event) => {
    if (!isIntroScrollLocked() || window.location.hash) return;
    event?.preventDefault();
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  };

  const handleIntroPageShow = () => keepIntroAtTop();
  const handleIntroKeyDown = (event: KeyboardEvent) => {
    if ([' ', 'ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End'].includes(event.key)) {
      keepIntroAtTop(event);
    }
  };

  // Attach blocking wheel/touch listeners only while the intro scroll lock is active.
  let introLockListenersBound = false;
  const unbindIntroLockListeners = () => {
    if (!introLockListenersBound) return;
    introLockListenersBound = false;
    window.removeEventListener('pageshow', handleIntroPageShow);
    window.removeEventListener('wheel', keepIntroAtTop);
    window.removeEventListener('touchmove', keepIntroAtTop);
    window.removeEventListener('keydown', handleIntroKeyDown);
  };

  if (isIntroScrollLocked() && !window.location.hash) {
    introLockListenersBound = true;
    window.addEventListener('pageshow', handleIntroPageShow);
    window.addEventListener('wheel', keepIntroAtTop, { passive: false });
    window.addEventListener('touchmove', keepIntroAtTop, { passive: false });
    window.addEventListener('keydown', handleIntroKeyDown, { passive: false });
  }

  const syncHeroFixed = () => {
    if (!heroSection || !heroPlaceholder) return;
    heroSection.classList.remove('hero-shell--fixed');
    heroPlaceholder.style.height = '';

    if (window.innerWidth >= 768) {
      heroPlaceholder.style.height = `${window.innerHeight * 2}px`;
      heroSection.classList.add('hero-shell--fixed');
    }
  };

  // Batch layout reads before DOM writes so scroll frames avoid forced reflow.
  const applyScrollState = () => {
    scrollRafId = 0;
    const currentScrollY = window.scrollY;
    const winHeight = window.innerHeight;
    const winWidth = window.innerWidth;
    const heroHeight = heroSection?.clientHeight || winHeight;
    const heroHidePoint = heroHeight * 0.6;
    const heroProgress = Math.min(currentScrollY / winHeight, 1);
    const isScrollingDown = currentScrollY > lastScrollY && currentScrollY > heroHidePoint;

    const isWaScrolled = heroProgress >= 0.4 || currentScrollY > 400;
    let waAnchorRect: DOMRect | null = null;
    let docClientWidth = winWidth;
    let docClientHeight = winHeight;
    if (!isWaScrolled && waBtn && waAnchor) {
      waAnchorRect = waAnchor.getBoundingClientRect();
      docClientWidth = document.documentElement.clientWidth || winWidth;
      docClientHeight = document.documentElement.clientHeight || winHeight;
    }

    let shouldRevealFooter = false;
    if (startEl && !startEl.classList.contains('is-footer-revealed')) {
      if (reduceMotion) {
        shouldRevealFooter = true;
      } else if (startEl.classList.contains('start--static')) {
        shouldRevealFooter = startEl.getBoundingClientRect().top <= winHeight * 0.85;
      } else if (wrapperEl) {
        const exposedPx = winHeight - wrapperEl.getBoundingClientRect().bottom;
        shouldRevealFooter = exposedPx >= Math.min(startEl.offsetHeight * 0.18, 110);
      }
    }

    const parallaxShifts = parallaxItems.map((item) => {
      const root = item.closest<HTMLElement>('[data-parallax-root]') || item;
      const rect = root.getBoundingClientRect();
      const centerOffset = Math.max(-1, Math.min(1, (rect.top + rect.height / 2 - winHeight / 2) / winHeight));
      const rawSpeed = Number(item.dataset.parallax);
      const speed = Number.isFinite(rawSpeed) && item.dataset.parallax !== '' ? rawSpeed : -42;
      const scale = winWidth < 768 ? 0.35 : 1;
      return reduceMotion ? '0px' : `${(centerOffset * speed * scale).toFixed(2)}px`;
    });

    if (heroSection) {
      heroSection.style.setProperty('--hero-scroll', String(heroProgress));
      heroSection.style.visibility = currentScrollY > winHeight * 2.5 ? 'hidden' : '';
    }
    document.body.classList.toggle('nav-hidden', isScrollingDown);
    document.body.classList.toggle('has-scrolled', currentScrollY > 8);
    lastScrollY = Math.max(currentScrollY, 0);

    if (menuBtn && winWidth <= 767) {
      const wasScrolled = menuBtn.classList.contains('is-scrolled');
      const isNowScrolled = heroProgress >= 0.4;
      if (isNowScrolled !== wasScrolled) {
        menuBtn.classList.toggle('is-scrolled', isNowScrolled);
        document.body.classList.toggle('menu-scrolled', isNowScrolled);
        resetStyles(menuBtn, ['left', 'top']);
        if (navLinks) {
          navLinks.classList.toggle('is-scrolled', isNowScrolled);
          resetStyles(navLinks, ['left', 'top', 'bottom', 'right']);
        }
      }
    }

    if (waBtn) {
      if (isWaScrolled) {
        waBtn.classList.add('is-scrolled');
      } else {
        waBtn.classList.remove('is-scrolled');
        if (waAnchorRect) {
          const b = Math.max(0, Math.round(docClientHeight - waAnchorRect.bottom));
          const right = Math.max(0, Math.round(docClientWidth - waAnchorRect.right));
          if (b > 0 && right > 0) {
            waBtn.style.setProperty('--wa-bottom', `${b}px`);
            waBtn.style.setProperty('--wa-right', `${right}px`);
          }
        }
      }
    }

    parallaxItems.forEach((item, index) => {
      item.style.setProperty('--shift', parallaxShifts[index]);
    });

    if (shouldRevealFooter && startEl) {
      startEl.classList.add('is-footer-revealed');
    }
  };

  const scheduleScrollState = () => {
    if (scrollRafId) return;
    scrollRafId = requestAnimationFrame(applyScrollState);
  };

  const completeIntro = () => {
    unbindIntroLockListeners();
    document.body.classList.remove('intro-enter', 'intro-hold', 'intro-ring-shrink', 'intro-exit');
    document.body.classList.add('intro-complete');
    document.documentElement.classList.remove('intro-scroll-lock');
    if (!window.location.hash) {
      window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
      lastScrollY = 0;
    }
    applyScrollState();
  };

  const revealObserver = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          revealObserver.unobserve(entry.target);
        }
      }
    },
    { threshold: 0.15, rootMargin: '0px 0px -8% 0px' }
  );

  document
    .querySelectorAll('.section-observe, .reveal-blur, .template-card, .feature-item')
    .forEach((el) => revealObserver.observe(el));

  sections.forEach((section) => revealObserver.observe(section));

  const scrollToTarget = (targetId: string, immediate = false) => {
    document.body.classList.remove('nav-hidden');

    if (targetId === '#booking') {
      updateReveal();
      const target = document.querySelector<HTMLElement>(targetId);
      if (target) {
        target.classList.add('is-visible', 'is-footer-revealed');
        target.querySelectorAll('.reveal-blur').forEach((el) => el.classList.add('is-visible'));
      }

      const maxScroll = Math.max(document.body.scrollHeight, document.documentElement.scrollHeight);
      const lenis = getLenis();
      if (lenis) {
        lenis.scrollTo(maxScroll, { duration: immediate ? 0 : 1.2, immediate });
      } else {
        window.scrollTo({ top: maxScroll, behavior: immediate || reduceMotion ? 'auto' : 'smooth' });
      }
      return;
    }

    const target = document.querySelector<HTMLElement>(targetId);
    if (!target) return;
    target.classList.add('is-visible');
    target.querySelectorAll('.reveal-blur').forEach((el) => el.classList.add('is-visible'));

    const lenis = getLenis();
    if (lenis) {
      lenis.scrollTo(target, { offset: 0, duration: immediate ? 0 : 1.2, immediate });
    } else {
      requestAnimationFrame(() => {
        target.scrollIntoView({ behavior: immediate || reduceMotion ? 'auto' : 'smooth', block: 'start' });
      });
    }
  };

  anchorLinks.forEach((link) => {
    link.addEventListener('click', (event) => {
      const targetId = link.getAttribute('href');
      if (!targetId || targetId === '#') return;
      event.preventDefault();
      event.stopPropagation();
      history.pushState(null, '', targetId);
      scrollToTarget(targetId);
    });
  });

  const syncHeroCardA11y = (activeIndex: number) => {
    heroMotionCards.forEach((card, index) => {
      const isCurrent = index === activeIndex;
      const link = card.querySelector<HTMLAnchorElement>('.hero-motion__link');
      if (isCurrent) {
        card.removeAttribute('aria-hidden');
        link?.removeAttribute('tabindex');
      } else {
        card.setAttribute('aria-hidden', 'true');
        link?.setAttribute('tabindex', '-1');
      }
    });
  };

  const settleHeroMotionCards = () => {
    if (heroRevealFinishTimer) {
      window.clearTimeout(heroRevealFinishTimer);
      heroRevealFinishTimer = 0;
    }

    heroMotionCards.forEach((card, index) => {
      const isCurrent = index === activeHeroMotionCard;
      card.style.transition = 'none';
      card.classList.remove('is-next', 'is-revealing', 'is-swipe-next', 'is-swipe-prev');
      card.classList.toggle('is-active', isCurrent);
      void card.offsetWidth;
      card.style.removeProperty('transition');
    });

    syncHeroCardA11y(activeHeroMotionCard);
    isHeroMotionAnimating = false;
  };

  const revealHeroMotionCard = ({
    step = 1,
    duration = HERO_REVEAL_MS,
    mode = 'auto'
  }: {
    step?: 1 | -1;
    duration?: number;
    mode?: 'auto' | 'swipe';
  } = {}) => {
    if (heroMotionCards.length <= 1) return;
    if (mode === 'auto' && (document.hidden || isHeroMotionAnimating || isPointerDraggingHero)) return;

    if (mode === 'swipe' && isHeroMotionAnimating) {
      settleHeroMotionCards();
    }

    const previous = heroMotionCards[activeHeroMotionCard];
    activeHeroMotionCard = (activeHeroMotionCard + step + heroMotionCards.length) % heroMotionCards.length;
    const next = heroMotionCards[activeHeroMotionCard];
    if (!previous || !next) return;

    const nextImg = next.querySelector<HTMLImageElement>('img');
    if (nextImg && nextImg.loading === 'lazy') {
      nextImg.loading = 'eager';
    }

    if (duration <= 0 || reduceMotion) {
      settleHeroMotionCards();
      return;
    }

    isHeroMotionAnimating = true;
    previous.classList.remove('is-revealing');
    next.classList.remove('is-revealing', 'is-swipe-next', 'is-swipe-prev');
    next.classList.add('is-next');
    if (mode === 'swipe') {
      next.classList.add(step > 0 ? 'is-swipe-next' : 'is-swipe-prev');
    }

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        next.classList.add('is-revealing');
      });
    });

    heroRevealFinishTimer = window.setTimeout(() => {
      heroRevealFinishTimer = 0;
      previous.classList.remove('is-active', 'is-revealing');
      next.classList.remove('is-next', 'is-swipe-next', 'is-swipe-prev');
      next.classList.add('is-active', 'is-revealing');
      syncHeroCardA11y(activeHeroMotionCard);
      isHeroMotionAnimating = false;
    }, duration);
  };

  const scheduleNextHeroAutoSlide = (delayMs = HERO_REVEAL_INTERVAL_MS) => {
    if (heroAutoSlideTimer) {
      window.clearTimeout(heroAutoSlideTimer);
      heroAutoSlideTimer = 0;
    }
    if (heroMotionCards.length <= 1) return;

    heroAutoSlideTimer = window.setTimeout(() => {
      heroAutoSlideTimer = 0;
      revealHeroMotionCard({ step: 1, duration: HERO_REVEAL_MS, mode: 'auto' });
      scheduleNextHeroAutoSlide(HERO_REVEAL_INTERVAL_MS);
    }, delayMs);
  };

  const triggerManualHeroSlide = (step: 1 | -1) => {
    const duration = reduceMotion ? 0 : HERO_SWIPE_REVEAL_MS;
    revealHeroMotionCard({ step, duration, mode: 'swipe' });
    scheduleNextHeroAutoSlide(duration + HERO_REVEAL_INTERVAL_MS);
  };

  const hasPrecompletedIntro = document.body.classList.contains('intro-complete');
  syncHeroCardA11y(activeHeroMotionCard);

  if (heroMotionCards.length > 1) {
    let introRevealTimer = 0;
    const startNormalHeroReveal = () => {
      scheduleNextHeroAutoSlide(POST_INTRO_DELAY_MS);
    };

    if (!reduceMotion && !hasPrecompletedIntro) {
      window.setTimeout(() => {
        revealHeroMotionCard({ step: 1, duration: HERO_INTRO_REVEAL_MS, mode: 'auto' });
        introRevealTimer = window.setInterval(
          () => revealHeroMotionCard({ step: 1, duration: HERO_INTRO_REVEAL_MS, mode: 'auto' }),
          HERO_INTRO_INTERVAL_MS
        );
      }, 260);

      window.setTimeout(
        () => window.clearInterval(introRevealTimer),
        INTRO_ENTER_MS + INTRO_HOLD_MS - 120
      );
    }

    window.setTimeout(startNormalHeroReveal, reduceMotion || hasPrecompletedIntro ? 0 : INTRO_TOTAL_MS);
  }

  if (heroMotionEl && heroMotionCards.length > 1) {
    let activePointerId: number | null = null;
    let startX = 0;
    let startY = 0;
    let gestureAxis: 'x' | 'y' | null = null;
    let suppressNextClick = false;
    let suppressClickResetTimer = 0;

    const resetPointerGesture = () => {
      activePointerId = null;
      gestureAxis = null;
      isPointerDraggingHero = false;
      heroMotionEl.classList.remove('is-dragging');
    };

    const armClickSuppression = () => {
      suppressNextClick = true;
      if (suppressClickResetTimer) window.clearTimeout(suppressClickResetTimer);
      suppressClickResetTimer = window.setTimeout(() => {
        suppressNextClick = false;
        suppressClickResetTimer = 0;
      }, 250);
    };

    heroMotionEl.addEventListener('dragstart', (event) => {
      event.preventDefault();
    });

    heroMotionEl.addEventListener(
      'click',
      (event) => {
        if (!document.body.classList.contains('intro-complete') || suppressNextClick) {
          event.preventDefault();
          event.stopPropagation();
          suppressNextClick = false;
        }
      },
      true
    );

    heroMotionEl.addEventListener('pointerdown', (event) => {
      if (!document.body.classList.contains('intro-complete')) return;
      if (event.pointerType === 'mouse' && event.button !== 0) return;

      activePointerId = event.pointerId;
      startX = event.clientX;
      startY = event.clientY;
      gestureAxis = null;
      isPointerDraggingHero = true;
    });

    window.addEventListener('pointermove', (event) => {
      if (activePointerId === null || event.pointerId !== activePointerId) return;

      const dx = event.clientX - startX;
      const dy = event.clientY - startY;

      if (gestureAxis === null) {
        if (Math.abs(dx) < HERO_DRAG_INTENT_PX && Math.abs(dy) < HERO_DRAG_INTENT_PX) return;
        gestureAxis = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
        if (gestureAxis === 'y') {
          resetPointerGesture();
          return;
        }
        heroMotionEl.classList.add('is-dragging');
      }
    });

    const handlePointerFinish = (event: PointerEvent) => {
      if (activePointerId === null || event.pointerId !== activePointerId) return;

      const dx = event.clientX - startX;
      const wasHorizontalGesture = gestureAxis === 'x';
      resetPointerGesture();

      if (wasHorizontalGesture) {
        armClickSuppression();
      }

      if (wasHorizontalGesture && Math.abs(dx) >= HERO_SWIPE_THRESHOLD_PX) {
        triggerManualHeroSlide(dx < 0 ? 1 : -1);
      }
    };

    window.addEventListener('pointerup', handlePointerFinish);
    window.addEventListener('pointercancel', (event) => {
      if (activePointerId === null || event.pointerId !== activePointerId) return;
      resetPointerGesture();
    });

    heroMotionEl.addEventListener('keydown', (event) => {
      if (!document.body.classList.contains('intro-complete')) return;
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        triggerManualHeroSlide(1);
        heroMotionCards[activeHeroMotionCard]?.querySelector<HTMLAnchorElement>('.hero-motion__link')?.focus();
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        triggerManualHeroSlide(-1);
        heroMotionCards[activeHeroMotionCard]?.querySelector<HTMLAnchorElement>('.hero-motion__link')?.focus();
      }
    });
  }

  if (reduceMotion || hasPrecompletedIntro || window.location.hash) {
    completeIntro();
  } else {
    window.setTimeout(() => {
      document.body.classList.remove('intro-enter');
      document.body.classList.add('intro-hold');
    }, INTRO_ENTER_MS);

    window.setTimeout(() => {
      document.body.classList.remove('intro-hold');
      document.body.classList.add('intro-ring-shrink');
    }, INTRO_ENTER_MS + INTRO_HOLD_MS);

    window.setTimeout(() => {
      document.body.classList.remove('intro-ring-shrink');
      document.body.classList.add('intro-exit');
    }, INTRO_ENTER_MS + INTRO_HOLD_MS + INTRO_RING_SHRINK_MS);

    window.setTimeout(completeIntro, INTRO_TOTAL_MS);
  }

  syncHeroFixed();
  applyScrollState();

  const templatesEl = document.getElementById('templates');
  if (templatesEl?.dataset.autoScrollTemplates === 'true') {
    const scrollToTemplates = () => {
      if (window.location.hash) return;
      const heading = templatesEl.querySelector<HTMLElement>('.section-heading');
      const nav = document.querySelector<HTMLElement>('.hero-nav');
      const navHeight = nav ? nav.offsetHeight : 54;
      const navOffset = window.innerWidth <= 768 ? 44 : 64;
      if (heading) {
        const headingTop = heading.getBoundingClientRect().top + window.scrollY;
        window.scrollTo({
          top: Math.max(0, headingTop - navHeight - navOffset),
          behavior: 'instant' as ScrollBehavior
        });
      } else {
        templatesEl.scrollIntoView({ behavior: 'instant' as ScrollBehavior, block: 'start' });
      }
    };
    scrollToTemplates();
    window.addEventListener('load', scrollToTemplates);
  }

  const handleHashNavigation = (immediate = false) => {
    const hash = window.location.hash;
    if (hash && hash !== '#' && hash !== '#top') {
      updateReveal();
      scrollToTarget(hash, immediate);
    } else if (hash === '#top') {
      const lenis = getLenis();
      if (lenis) {
        lenis.scrollTo(0, { duration: immediate ? 0 : 1.2, immediate });
      } else {
        window.scrollTo({ top: 0, behavior: immediate || reduceMotion ? 'auto' : 'smooth' });
      }
    }
  };

  if (window.location.hash) {
    requestAnimationFrame(() => {
      handleHashNavigation(true);
      window.setTimeout(() => handleHashNavigation(true), 150);
      window.setTimeout(() => handleHashNavigation(true), 400);
    });
  }

  window.addEventListener('hashchange', () => handleHashNavigation(false));
  window.addEventListener('popstate', () => handleHashNavigation(false));
  window.addEventListener('scroll', scheduleScrollState, { passive: true });
  window.addEventListener('resize', () => {
    syncHeroFixed();
    scheduleScrollState();
  });
}

function initWebMcpTools() {
  const nav = navigator as ModelContextNavigator;
  if (!('modelContext' in nav) || !nav.modelContext) return;

  const rawNames = document.getElementById('templates')?.getAttribute('data-template-names') || '';
  const templates = rawNames ? rawNames.split(',').map((s) => s.trim()).filter(Boolean) : [];
  const controller = new AbortController();
  const tool = {
    name: 'get_templates',
    description: 'Get a list of available wedding invitation templates',
    inputSchema: { type: 'object', properties: {} },
    execute: async () => ({ success: true, templates })
  };

  if (typeof nav.modelContext.provideContext === 'function') {
    nav.modelContext.provideContext({ tools: [tool] }, { signal: controller.signal });
  } else if (typeof nav.modelContext.registerTool === 'function') {
    nav.modelContext.registerTool(tool, { signal: controller.signal });
  }
}

function initWhatsAppAttribution() {
  const STORAGE_KEY = 'senadda_wa_ref';
  const TTL_MS = 14 * 24 * 60 * 60 * 1000;

  const readStoredAttribution = (): { source: string; campaign: string } => {
    const parsePayload = (raw: string | null) => {
      if (!raw) return null;
      try {
        const parsed = JSON.parse(raw) as { source?: string; campaign?: string; expiresAt?: number };
        if (parsed && typeof parsed === 'object') {
          if (parsed.expiresAt && Date.now() > parsed.expiresAt) return null;
          return {
            source: String(parsed.source || ''),
            campaign: String(parsed.campaign || '')
          };
        }
      } catch {
        // Legacy plain string format fallback
        const parts = raw.split(' / ').map((s) => s.trim()).filter(Boolean);
        return { source: parts[0] || '', campaign: parts[1] || '' };
      }
      return null;
    };

    try {
      const fromLocal = parsePayload(localStorage.getItem(STORAGE_KEY));
      if (fromLocal) return fromLocal;
    } catch {
      // Ignore storage access errors
    }
    try {
      const fromSession = parsePayload(sessionStorage.getItem(STORAGE_KEY));
      if (fromSession) return fromSession;
    } catch {
      // Ignore storage access errors
    }
    return { source: '', campaign: '' };
  };

  const writeStoredAttribution = (source: string, campaign: string) => {
    const payload = JSON.stringify({ source, campaign, expiresAt: Date.now() + TTL_MS });
    try {
      localStorage.setItem(STORAGE_KEY, payload);
    } catch {
      // Ignore quota/private mode errors
    }
    try {
      sessionStorage.setItem(STORAGE_KEY, payload);
    } catch {
      // Ignore storage access errors
    }
  };

  const detectAttributionRef = (): string => {
    try {
      const params = new URLSearchParams(window.location.search);
      const utmSource = (params.get('utm_source') || '').trim().toLowerCase();
      const utmMedium = (params.get('utm_medium') || '').trim().toLowerCase();
      const utmCampaign = (params.get('utm_campaign') || '').trim().slice(0, 40);
      const hasFbclid = params.has('fbclid');
      const hasTtclid = params.has('ttclid');
      const hasGclid = params.has('gclid');

      let freshSource = utmSource;
      if (!freshSource) {
        if (hasTtclid) freshSource = 'tiktok-ads';
        else if (hasFbclid) freshSource = 'meta-ads';
        else if (hasGclid) freshSource = 'google-ads';
        else if (document.referrer) {
          const ref = document.referrer.toLowerCase();
          if (ref.includes('instagram.com')) freshSource = 'ig';
          else if (ref.includes('tiktok.com')) freshSource = 'tiktok';
          else if (ref.includes('facebook.com')) freshSource = 'fb';
          else if (ref.includes('google.')) freshSource = 'google';
        }
      } else if (utmMedium && !freshSource.includes(utmMedium)) {
        freshSource = `${freshSource}-${utmMedium}`;
      }

      const stored = readStoredAttribution();
      const source = freshSource || stored.source;
      const campaign = utmCampaign || (freshSource ? '' : stored.campaign);
      if (freshSource || utmCampaign) {
        writeStoredAttribution(source, campaign);
      }

      const pathTag = ['special-deal', 'flash-sale'].find((tag) => window.location.pathname.includes(tag)) || '';
      const parts = [source, campaign || pathTag].filter(Boolean);
      if (campaign && pathTag && campaign !== pathTag) {
        parts.push(pathTag);
      }
      return parts.join(' / ').slice(0, 80);
    } catch {
      return '';
    }
  };

  const refTag = detectAttributionRef();

  const normalizeWaLink = (rawHref: string): string => {
    try {
      const parsed = new URL(rawHref, window.location.origin);
      const host = parsed.hostname.toLowerCase();
      const isWa =
        host === 'wa.me' ||
        host === 'www.wa.me' ||
        host === 'whatsapp.com' ||
        host.endsWith('.whatsapp.com');
      if (!isWa) return rawHref;

      if (host === 'wa.me' || host === 'www.wa.me') {
        parsed.protocol = 'https:';
        parsed.hostname = 'wa.me';
        const segment = parsed.pathname.replace(/^\/+|\/+$/g, '');
        if (/^0\d+$/.test(segment)) {
          parsed.pathname = `/62${segment.slice(1)}`;
        } else if (/^620\d+$/.test(segment)) {
          parsed.pathname = `/62${segment.slice(3)}`;
        }
      }

      const phoneParam = parsed.searchParams.get('phone');
      if (phoneParam) {
        const digits = phoneParam.replace(/\D/g, '');
        if (digits.startsWith('0')) {
          parsed.searchParams.set('phone', `62${digits.slice(1)}`);
        } else if (digits.startsWith('620')) {
          parsed.searchParams.set('phone', `62${digits.slice(3)}`);
        }
      }

      if (refTag) {
        const currentText = parsed.searchParams.get('text') || '';
        if (!currentText.includes('[Ref:')) {
          const nextText = currentText ? `${currentText}\n[Ref: ${refTag}]` : `[Ref: ${refTag}]`;
          parsed.searchParams.set('text', nextText);
        }
      }

      const search = parsed.searchParams.toString();
      parsed.search = search ? `?${search.replace(/\+/g, '%20')}` : '';
      return parsed.toString();
    } catch {
      return rawHref;
    }
  };

  document.querySelectorAll<HTMLAnchorElement>('a[href*="wa.me"], a[href*="whatsapp.com"]').forEach((anchor) => {
    anchor.href = normalizeWaLink(anchor.href);
  });

  document.addEventListener('click', (e) => {
    const anchor = (e.target as HTMLElement | null)?.closest<HTMLAnchorElement>('a[href*="wa.me"], a[href*="whatsapp.com"]');
    if (!anchor) return;
    anchor.href = normalizeWaLink(anchor.href);
    const gtagFn = (window as unknown as { gtag?: (...args: unknown[]) => void }).gtag;
    if (typeof gtagFn === 'function') {
      gtagFn('event', 'generate_lead', {
        lead_channel: 'whatsapp',
        ref_tag: refTag || 'direct',
        link_url: anchor.href
      });
    }
  }, { capture: true });
}

function initClientsCollageTouch() {
  const collage = document.querySelector<HTMLElement>('.clients-collage');
  const clientsSection = collage?.closest<HTMLElement>('.clients-section');
  if (clientsSection && getComputedStyle(clientsSection).display === 'none') return;
  const cards = Array.from(document.querySelectorAll<HTMLAnchorElement>('.clients-collage__card'));
  if (!cards.length) return;

  const HOLD_DELAY_MS = 220;
  const MOVE_THRESHOLD_PX = 10;
  const SWIPE_COMMIT_PX = 24;
  const HINT_START_DELAY_MS = 420;
  const HINT_HOLD_MS = 1450;
  const HINT_RETURN_FALLBACK_MS = 1200;

  let userInteracted = false;
  let hintPlayed = false;
  let hintStartTimer = 0;
  let hintReturnTimer = 0;
  let hintCleanupTimer = 0;

  const cancelHint = () => {
    if (hintStartTimer) {
      window.clearTimeout(hintStartTimer);
      hintStartTimer = 0;
    }
    if (hintReturnTimer) {
      window.clearTimeout(hintReturnTimer);
      hintReturnTimer = 0;
    }
    if (hintCleanupTimer) {
      window.clearTimeout(hintCleanupTimer);
      hintCleanupTimer = 0;
    }
    cards.forEach((c) => c.classList.remove('is-hint-flipping', 'is-hint-returning'));
  };

  // Pre-decode back-face images so the first 3D flip never stalls on texture upload.
  const ensureImageDecoded = (img: HTMLImageElement | null) => {
    if (!img) return Promise.resolve();
    img.loading = 'eager';
    if (typeof img.decode === 'function') {
      return img.decode().catch(() => {});
    }
    return Promise.resolve();
  };

  // Peek-flip the main card once on first scroll into view so visitors notice the back mockup.
  const hintCard = document.querySelector<HTMLAnchorElement>('.clients-collage__card--2') || cards[0];
  const hintInner = hintCard?.querySelector<HTMLElement>('.clients-collage__inner') || null;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (collage && hintCard && hintInner && !reduceMotion && typeof IntersectionObserver !== 'undefined') {
    const hintBackImg = hintCard.querySelector<HTMLImageElement>('.clients-collage__face--back img');
    let decodeReady: Promise<void> | null = null;
    const triggerPredecode = () => {
      if (!decodeReady) decodeReady = ensureImageDecoded(hintBackImg);
      return decodeReady;
    };

    // Start decoding the back mockup before the collage enters frame so the auto-flip never stalls.
    const preloadObserver = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        preloadObserver.disconnect();
        triggerPredecode();
      },
      { rootMargin: '700px 0px' }
    );
    preloadObserver.observe(collage);

    const finishHintReturn = () => {
      if (hintCleanupTimer) {
        window.clearTimeout(hintCleanupTimer);
        hintCleanupTimer = 0;
      }
      hintCard.classList.remove('is-hint-returning');
    };

    const hintObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (
            !entry.isIntersecting ||
            hintPlayed ||
            userInteracted ||
            document.documentElement.classList.contains('intro-scroll-lock')
          ) {
            continue;
          }
          hintPlayed = true;
          hintObserver.disconnect();
          const decodePromise = triggerPredecode();
          hintStartTimer = window.setTimeout(() => {
            void decodePromise.then(() => {
              if (userInteracted) return;
              requestAnimationFrame(() => {
                if (userInteracted) return;
                hintCard.classList.add('is-hint-flipping');
                hintReturnTimer = window.setTimeout(() => {
                  const onReturnEnd = (evt: TransitionEvent) => {
                    if (evt.propertyName !== 'transform') return;
                    hintInner.removeEventListener('transitionend', onReturnEnd);
                    finishHintReturn();
                  };
                  hintInner.addEventListener('transitionend', onReturnEnd);
                  hintCard.classList.add('is-hint-returning');
                  hintCard.classList.remove('is-hint-flipping');
                  hintCleanupTimer = window.setTimeout(() => {
                    hintInner.removeEventListener('transitionend', onReturnEnd);
                    finishHintReturn();
                  }, HINT_RETURN_FALLBACK_MS);
                }, HINT_HOLD_MS);
              });
            });
          }, HINT_START_DELAY_MS);
        }
      },
      { threshold: 0.35 }
    );
    hintObserver.observe(collage);
  }

  for (const card of cards) {
    const inner = card.querySelector<HTMLElement>('.clients-collage__inner');
    if (!inner) continue;

    let pointerId: number | null = null;
    let startX = 0;
    let startY = 0;
    let lastDx = 0;
    let currentDeg = 0;
    let mode: 'idle' | 'pending' | 'swipe' | 'hold' | 'scroll' = 'idle';
    let holdTimer = 0;
    let suppressClickUntil = 0;

    card.addEventListener('mouseenter', () => {
      userInteracted = true;
      cancelHint();
    });

    const clearHoldTimer = () => {
      if (holdTimer) {
        window.clearTimeout(holdTimer);
        holdTimer = 0;
      }
    };

    const syncFlippedClass = (deg: number) => {
      const isBack = Math.abs(Math.round(deg / 180)) % 2 === 1;
      card.classList.toggle('is-flipped', isBack);
    };

    const applyAngle = (deg: number) => {
      if (deg === 0) {
        inner.style.removeProperty('--flip-deg');
      } else {
        inner.style.setProperty('--flip-deg', `${deg}deg`);
      }
    };

    // Collapse full 360-degree turns back to 0deg after the animation finishes so mouse hover stays consistent.
    inner.addEventListener('transitionend', (e) => {
      if (e.propertyName !== 'transform' || mode !== 'idle') return;
      if (currentDeg !== 0 && currentDeg % 360 === 0) {
        currentDeg = 0;
        card.classList.add('is-dragging');
        inner.style.removeProperty('--flip-deg');
        void inner.offsetWidth;
        card.classList.remove('is-dragging');
      }
    });

    const resetInteraction = () => {
      clearHoldTimer();
      pointerId = null;
      mode = 'idle';
      card.classList.remove('is-dragging', 'is-holding');
    };

    card.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' || e.button !== 0) return;

      userInteracted = true;
      cancelHint();
      clearHoldTimer();
      pointerId = e.pointerId;
      startX = e.clientX;
      startY = e.clientY;
      lastDx = 0;
      mode = 'pending';

      holdTimer = window.setTimeout(() => {
        if (mode !== 'pending') return;
        mode = 'hold';
        suppressClickUntil = Date.now() + 500;
        card.classList.add('is-holding');
        inner.style.setProperty('--flip-deg', `${currentDeg + 180}deg`);
      }, HOLD_DELAY_MS);
    });

    card.addEventListener('pointermove', (e) => {
      if (e.pointerId !== pointerId) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;

      if (mode === 'pending') {
        if (Math.abs(dy) > MOVE_THRESHOLD_PX && Math.abs(dy) > Math.abs(dx)) {
          clearHoldTimer();
          mode = 'scroll';
          return;
        }
        if (Math.abs(dx) > MOVE_THRESHOLD_PX && Math.abs(dx) > Math.abs(dy)) {
          clearHoldTimer();
          mode = 'swipe';
          card.classList.add('is-dragging');
          try {
            card.setPointerCapture(e.pointerId);
          } catch {
            // Ignore capture errors on synthetic touch events.
          }
        }
      }

      if (mode === 'swipe') {
        lastDx = dx;
        const deltaDeg = Math.max(-175, Math.min(175, dx * 1.15));
        inner.style.setProperty('--flip-deg', `${(currentDeg + deltaDeg).toFixed(1)}deg`);
      }
    });

    const finishPointer = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      const activeMode = mode;
      const dx = e.clientX - startX || lastDx;
      resetInteraction();

      if (activeMode === 'hold') {
        suppressClickUntil = Date.now() + 450;
        applyAngle(currentDeg);
      } else if (activeMode === 'swipe') {
        suppressClickUntil = Date.now() + 450;
        if (Math.abs(dx) >= SWIPE_COMMIT_PX) {
          currentDeg += dx > 0 ? 180 : -180;
          syncFlippedClass(currentDeg);
        }
        applyAngle(currentDeg);
      }
    };

    card.addEventListener('pointerup', finishPointer);
    card.addEventListener('pointercancel', finishPointer);

    // Prevent mobile long-press context menu from interrupting hold-to-flip.
    card.addEventListener('contextmenu', (e) => {
      if (pointerId !== null || mode === 'hold' || Date.now() < suppressClickUntil) {
        e.preventDefault();
      }
    });

    card.addEventListener('click', (e) => {
      if (Date.now() < suppressClickUntil) {
        e.preventDefault();
      }
    });
  }
}

export function initLandingHome() {
  initLenis({ lerp: 0.1, wheelMultiplier: 1.15 });
  initMobileMenu();
  initLoginModal();
  initTemplateCatalog();
  initDashboardTabs();
  initDashboardLightbox();
  initAccordionGroup('.faq-item', '.faq-btn', '.faq-content');
  initAccordionGroup('.feature-expand-item', '.addon-trigger', '.addon-content');
  initAccordionGroup('.addon-item', '.addon-trigger', '.addon-content');
  initClientsCollageTouch();
  initPromoPopup();
  initHeroAndScroll();
  initWhatsAppAttribution();
  initWebMcpTools();
}

initLandingHome();
