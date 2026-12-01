import { createOgImageBlob } from '../utils/og-generator';
import { bindAutoMediaCompression } from './media-compressor';

declare global {
  interface Window {
    showConfirm?: (opts: {
      title: string;
      message: string;
      confirmText?: string;
      cancelText?: string;
      variant?: string;
      icon?: string;
    }) => Promise<boolean>;
  }
}

export interface RepeaterConfig {
  containerId: string;
  btnId: string;
  templateId: string;
}

export interface InvitationFormOptions {
  formId: string;
  confirmDelete?: boolean;
  enableCollapsibles?: boolean;
  enableSaveShortcut?: boolean;
  enablePurchasePriceSync?: boolean;
}

const DEFAULT_REPEATERS: readonly RepeaterConfig[] = [
  { containerId: 'slider_container', btnId: 'add_slider_btn', templateId: 'slider_template' },
  { containerId: 'events_container', btnId: 'add_event_btn', templateId: 'event_template' },
  { containerId: 'stories_container', btnId: 'add_story_btn', templateId: 'story_template' },
  { containerId: 'gallery_container', btnId: 'add_gallery_btn', templateId: 'gallery_template' },
  { containerId: 'gallery_videos_container', btnId: 'add_gallery_video_btn', templateId: 'gallery_video_template' },
  { containerId: 'gifts_container', btnId: 'add_gift_btn', templateId: 'gift_template' }
];

function setupRepeater(
  { containerId, btnId, templateId }: RepeaterConfig,
  confirmDelete: boolean,
  onMutate?: () => void
) {
  const container = document.getElementById(containerId);
  const btn = document.getElementById(btnId);
  const template = document.getElementById(templateId) as HTMLTemplateElement | null;
  if (!container || !btn || !template) return;

  const updateIndexes = () => {
    container.querySelectorAll('.repeater-item').forEach((item, index) => {
      const idxSpan = item.querySelector('.idx');
      if (idxSpan) idxSpan.textContent = String(index + 1);
    });
    onMutate?.();
  };

  btn.addEventListener('click', () => {
    container.appendChild(template.content.cloneNode(true));
    updateIndexes();
  });

  container.addEventListener('click', async (e) => {
    const target = e.target;
    if (!(target instanceof HTMLElement)) return;
    if (!target.closest('.remove-btn')) return;

    if (confirmDelete && typeof window.showConfirm === 'function') {
      const confirmed = await window.showConfirm({
        title: 'Delete Item',
        message: 'Are you sure you want to delete this item?',
        confirmText: 'Delete',
        cancelText: 'Cancel',
        variant: 'danger',
        icon: 'delete'
      });
      if (!confirmed) return;
    }

    const item = target.closest('.repeater-item');
    if (item) {
      item.remove();
      updateIndexes();
    }
  });
}

function syncDoubleEventUI() {
  const toggle = document.querySelector<HTMLInputElement>('input[name="doubleEventEnabled"]');
  const labelsBox = document.querySelector<HTMLElement>('[data-double-event-labels]');
  const eventsContainer = document.getElementById('events_container');
  const enabled = Boolean(toggle?.checked);

  if (labelsBox) labelsBox.hidden = !enabled;
  if (!eventsContainer) return;

  const labelAInput = document.querySelector<HTMLInputElement>('input[name="eventALabel"]');
  const labelBInput = document.querySelector<HTMLInputElement>('input[name="eventBLabel"]');
  const labelAText = labelAInput?.value.trim();
  const labelBText = labelBInput?.value.trim();

  eventsContainer.querySelectorAll('.repeater-item').forEach((item, index) => {
    const badge = item.querySelector<HTMLElement>('.event-slot-tag');
    if (!badge) return;
    if (!enabled) {
      badge.hidden = true;
      badge.textContent = '';
      return;
    }
    badge.hidden = false;
    if (index === 0) {
      badge.textContent = labelAText ? `Event A (Default): ${labelAText}` : 'Event A (Default)';
    } else if (index === 1) {
      badge.textContent = labelBText ? `Event B: ${labelBText}` : 'Event B';
    } else {
      badge.textContent = 'Event Tambahan (Tidak dipakai Double Event)';
    }
  });
}

function initSettingToggles() {
  const settingTargets = document.querySelectorAll<HTMLElement>('[data-setting-target]');

  const syncSettingTargets = () => {
    settingTargets.forEach((target) => {
      const toggleName = target.getAttribute('data-setting-target');
      const toggle = toggleName ? document.querySelector(`input[name="${toggleName}"]`) : null;
      if (toggle instanceof HTMLInputElement) {
        target.hidden = !toggle.checked;
      }
    });
  };

  document
    .querySelectorAll<HTMLInputElement>('.toggle-grid input[type="checkbox"]')
    .forEach((toggle) => toggle.addEventListener('change', syncSettingTargets));
  syncSettingTargets();

  const accessPasswordInput = document.getElementById('accessPasswordInput') as HTMLInputElement | null;
  const passwordProtectionToggle = document.getElementById('passwordProtectionToggle') as HTMLInputElement | null;
  if (accessPasswordInput && passwordProtectionToggle) {
    accessPasswordInput.addEventListener('input', () => {
      if (accessPasswordInput.value.trim().length > 0 && !passwordProtectionToggle.checked) {
        passwordProtectionToggle.checked = true;
      }
    });
  }
}

function initPurchasePriceSync() {
  const templateSelect = document.querySelector('select[name="template"]') as HTMLSelectElement | null;
  const purchasePriceInput = document.getElementById('purchase-price-input') as HTMLInputElement | null;
  if (!templateSelect || !purchasePriceInput) return;

  let halfPrices: Record<string, number> = {};
  try {
    halfPrices = JSON.parse(purchasePriceInput.getAttribute('data-half-prices') || '{}');
  } catch {
    halfPrices = {};
  }

  const getAutoPrice = (tpl: string): string => {
    const val = halfPrices[String(tpl || '').trim().toLowerCase()];
    return typeof val === 'number' ? String(val) : '';
  };

  let isManualPrice =
    purchasePriceInput.value.trim() !== '' &&
    purchasePriceInput.value.trim() !== getAutoPrice(templateSelect.value);

  purchasePriceInput.addEventListener('input', () => {
    const trimmed = purchasePriceInput.value.trim();
    isManualPrice = trimmed !== '' && trimmed !== getAutoPrice(templateSelect.value);
  });

  templateSelect.addEventListener('change', () => {
    if (!isManualPrice || purchasePriceInput.value.trim() === '') {
      purchasePriceInput.value = getAutoPrice(templateSelect.value);
      isManualPrice = false;
    }
  });
}

function initCollapsibleSections() {
  const sections = document.querySelectorAll('.collapsible-section');
  sections.forEach((section) => {
    section.querySelector('.collapsible-header')?.addEventListener('click', () => {
      section.classList.toggle('is-collapsed');
    });
  });

  const setAllCollapsed = (collapsed: boolean) => {
    sections.forEach((section) => section.classList.toggle('is-collapsed', collapsed));
  };

  document.getElementById('global-expand-btn')?.addEventListener('click', () => setAllCollapsed(false));
  document.getElementById('global-collapse-btn')?.addEventListener('click', () => setAllCollapsed(true));
  document.getElementById('sidebar-expand-btn')?.addEventListener('click', () => setAllCollapsed(false));
  document.getElementById('sidebar-collapse-btn')?.addEventListener('click', () => setAllCollapsed(true));
}

function initFgLogoPreview() {
  const urlInput = document.querySelector<HTMLInputElement>('[data-fg-logo-url]');
  const fileInput = document.querySelector<HTMLInputElement>('[data-fg-logo-file]');
  const labelInput = document.querySelector<HTMLInputElement>('[data-fg-logo-label]');
  const linkInput = document.querySelector<HTMLInputElement>('[data-fg-logo-link]');
  const colorSelect = document.querySelector<HTMLSelectElement>('[data-fg-logo-color]');
  const clearBtn = document.querySelector<HTMLButtonElement>('[data-fg-logo-clear]');
  const previewBox = document.querySelector<HTMLElement>('[data-fg-logo-preview]');
  const previewImg = document.querySelector<HTMLImageElement>('[data-fg-logo-preview-img]');
  const previewLabel = document.querySelector<HTMLElement>('[data-fg-logo-preview-label]');

  if (!urlInput || !previewBox || !previewImg) return;

  let activeObjectUrl = '';

  const syncPreview = () => {
    const file = fileInput?.files?.[0];
    let src = '';

    if (file) {
      if (activeObjectUrl) URL.revokeObjectURL(activeObjectUrl);
      activeObjectUrl = URL.createObjectURL(file);
      src = activeObjectUrl;
    } else {
      src = urlInput.dataset.previewSrc && urlInput.value.trim() === (urlInput.dataset.initialUrl || '')
        ? urlInput.dataset.previewSrc
        : urlInput.value.trim();
    }

    const label = (labelInput?.value || '').trim();
    const isWhite = colorSelect?.value === 'white';

    if (previewLabel) {
      previewLabel.textContent = label;
      previewLabel.hidden = !label;
    }

    previewImg.style.filter = isWhite ? 'brightness(0) invert(1)' : 'none';

    if (src) {
      previewImg.src = src;
      previewBox.hidden = false;
      previewBox.style.display = '';
    } else {
      previewImg.removeAttribute('src');
      previewBox.hidden = true;
      previewBox.style.display = 'none';
    }
  };

  urlInput.addEventListener('input', syncPreview);
  fileInput?.addEventListener('change', syncPreview);
  labelInput?.addEventListener('input', syncPreview);
  colorSelect?.addEventListener('change', syncPreview);

  clearBtn?.addEventListener('click', () => {
    urlInput.value = '';
    delete urlInput.dataset.previewSrc;
    delete urlInput.dataset.initialUrl;
    if (fileInput) fileInput.value = '';
    if (labelInput) labelInput.value = '';
    if (linkInput) linkInput.value = '';
    if (colorSelect) colorSelect.value = 'original';
    if (activeObjectUrl) {
      URL.revokeObjectURL(activeObjectUrl);
      activeObjectUrl = '';
    }
    syncPreview();
  });

  syncPreview();
}

export function initInvitationForm(options: InvitationFormOptions) {
  const form = document.getElementById(options.formId) as HTMLFormElement | null;
  const confirmDelete = Boolean(options.confirmDelete);

  for (const config of DEFAULT_REPEATERS) {
    setupRepeater(config, confirmDelete, config.containerId === 'events_container' ? syncDoubleEventUI : undefined);
  }

  document.querySelector<HTMLInputElement>('input[name="doubleEventEnabled"]')?.addEventListener('change', syncDoubleEventUI);
  document.querySelector<HTMLInputElement>('input[name="eventALabel"]')?.addEventListener('input', syncDoubleEventUI);
  document.querySelector<HTMLInputElement>('input[name="eventBLabel"]')?.addEventListener('input', syncDoubleEventUI);
  syncDoubleEventUI();

  initSettingToggles();
  initFgLogoPreview();
  if (options.enablePurchasePriceSync) initPurchasePriceSync();
  if (options.enableCollapsibles) initCollapsibleSections();

  const heroUrlInput = document.getElementById('hero-image-url-input') as HTMLInputElement | null;
  const heroFileInput = document.getElementById('hero-image-file-input') as HTMLInputElement | null;
  const ogFileInput = document.getElementById('og-image-file-input') as HTMLInputElement | null;
  const ogUrlInput = document.getElementById('og-image-url-input') as HTMLInputElement | null;

  const attachOgThumbnail = async (source: File | string) => {
    try {
      const blob = await createOgImageBlob(source);
      if (!ogFileInput) return;
      const file = new File([blob], 'og-thumbnail.jpg', { type: 'image/jpeg' });
      const dt = new DataTransfer();
      dt.items.add(file);
      ogFileInput.files = dt.files;
    } catch (err) {
      console.warn('Auto OG generation error:', err);
    }
  };

  const ensureOgImageGenerated = async () => {
    const sourceFile = heroFileInput?.files?.[0];
    const sourceUrl = heroUrlInput?.value.trim();

    if (sourceFile) {
      await attachOgThumbnail(sourceFile);
    } else if (sourceUrl && !ogUrlInput?.value) {
      await attachOgThumbnail(sourceUrl);
    }
  };

  heroFileInput?.addEventListener('change', () => {
    const file = heroFileInput.files?.[0];
    if (file) attachOgThumbnail(file);
  });

  if (form) {
    bindAutoMediaCompression(form);

    let isSubmittingAfterOg = false;
    form.addEventListener('submit', async (e) => {
      if (isSubmittingAfterOg) return;
      const hasHero = Boolean(heroFileInput?.files?.[0] || heroUrlInput?.value.trim());
      if (hasHero && !ogFileInput?.files?.length && !ogUrlInput?.value.trim()) {
        e.preventDefault();
        isSubmittingAfterOg = true;
        await ensureOgImageGenerated();
        form.submit();
      }
    });
  }

  if (options.enableSaveShortcut && form) {
    const handleSaveSubmit = async () => {
      await ensureOgImageGenerated();
      if (typeof form.requestSubmit === 'function') {
        form.requestSubmit();
      } else {
        form.submit();
      }
    };

    document.getElementById('sidebar-save-trigger')?.addEventListener('click', handleSaveSubmit);
    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSaveSubmit();
      }
    });
  }
}
