import { createOgImageBlob } from '../utils/og-generator';
import { formatFgHandleFromUrl } from '../utils/acquisition';
import { normalizeAndValidateGiftEntry } from '../utils/template-helpers';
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
  { containerId: 'cover_slider_container', btnId: 'add_cover_slider_btn', templateId: 'cover_slider_template' },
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

function getSlotCode(index: number): string {
  return index >= 0 && index < 26
    ? `Event ${String.fromCharCode(65 + index)}`
    : `Event ${index + 1}`;
}

function syncDoubleEventUI() {
  const toggle = document.querySelector<HTMLInputElement>('input[name="doubleEventEnabled"]');
  const eventsContainer = document.getElementById('events_container');
  const enabled = Boolean(toggle?.checked);

  if (!eventsContainer) return;

  eventsContainer.querySelectorAll('.repeater-item').forEach((item, index) => {
    const badge = item.querySelector<HTMLElement>('.event-slot-tag');
    const sessionFields = item.querySelectorAll<HTMLElement>('[data-session-label-field]');
    const sessionInput = item.querySelector<HTMLInputElement>('input[name="eventSessionLabel"]');

    sessionFields.forEach((field) => {
      field.hidden = !enabled;
    });

    if (!badge) return;
    if (!enabled) {
      badge.hidden = true;
      badge.textContent = '';
      return;
    }

    badge.hidden = false;
    const slotPrefix = index === 0 ? `${getSlotCode(index)} (Default)` : getSlotCode(index);
    const labelText = sessionInput?.value.trim() || '';
    badge.textContent = labelText ? `${slotPrefix}: ${labelText}` : slotPrefix;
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

  const heroVideoUrlInput = document.getElementById('heroVideoUrlInput') as HTMLInputElement | null;
  const heroVideoEnabledToggle = document.getElementById('heroVideoEnabledToggle') as HTMLInputElement | null;
  if (heroVideoUrlInput && heroVideoEnabledToggle) {
    let manualOff = false;
    heroVideoEnabledToggle.addEventListener('change', () => {
      manualOff = !heroVideoEnabledToggle.checked;
    });
    heroVideoUrlInput.addEventListener('input', () => {
      if (heroVideoUrlInput.value.trim().length > 0 && !heroVideoEnabledToggle.checked && !manualOff) {
        heroVideoEnabledToggle.checked = true;
      }
    });
  }

  const coverSlideshowToggle = document.getElementById('coverSlideshowEnabledToggle') as HTMLInputElement | null;
  const coverSliderPanel = document.getElementById('cover_slider_panel') as HTMLElement | null;
  if (coverSlideshowToggle && coverSliderPanel) {
    const syncCoverSliderPanel = () => {
      coverSliderPanel.hidden = !coverSlideshowToggle.checked;
    };
    coverSlideshowToggle.addEventListener('change', syncCoverSliderPanel);
    syncCoverSliderPanel();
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
  const previewHandle = document.querySelector<HTMLElement>('[data-fg-logo-preview-handle]');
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
    const handleText = formatFgHandleFromUrl(linkInput?.value || '');
    const isWhite = colorSelect?.value === 'white';

    if (previewLabel) {
      previewLabel.textContent = label;
      previewLabel.hidden = !label || (!src && !handleText);
    }

    previewImg.style.filter = isWhite ? 'brightness(0) invert(1)' : 'none';

    if (src) {
      previewImg.src = src;
      previewImg.hidden = false;
      previewImg.style.display = 'block';
      if (previewHandle) {
        previewHandle.hidden = true;
        previewHandle.textContent = '';
      }
      previewBox.hidden = false;
      previewBox.style.display = '';
    } else if (handleText) {
      previewImg.removeAttribute('src');
      previewImg.hidden = true;
      previewImg.style.display = 'none';
      if (previewHandle) {
        previewHandle.textContent = handleText;
        previewHandle.hidden = false;
      }
      previewBox.hidden = false;
      previewBox.style.display = '';
    } else {
      previewImg.removeAttribute('src');
      previewImg.hidden = true;
      previewImg.style.display = 'none';
      if (previewHandle) {
        previewHandle.hidden = true;
        previewHandle.textContent = '';
      }
      previewBox.hidden = true;
      previewBox.style.display = 'none';
    }
  };

  urlInput.addEventListener('input', syncPreview);
  fileInput?.addEventListener('change', syncPreview);
  labelInput?.addEventListener('input', syncPreview);
  linkInput?.addEventListener('input', syncPreview);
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

function initAcquisitionFields() {
  const root = document.querySelector<HTMLElement>('[data-acq-root]');
  if (!root) return;

  const channelSelect = root.querySelector<HTMLSelectElement>('[data-acq-channel]');
  const adsPlatformSelect = root.querySelector<HTMLSelectElement>('[data-acq-platform="ads"]');
  const organicPlatformSelect = root.querySelector<HTMLSelectElement>('[data-acq-platform="organic"]');
  const fgSelect = root.querySelector<HTMLSelectElement>('[data-acq-fg-select]');
  const fgNewInput = root.querySelector<HTMLInputElement>('[data-acq-fg-new]');
  const fgCommInput = root.querySelector<HTMLInputElement>('[data-acq-fg-commission]');
  const campaignInput = root.querySelector<HTMLInputElement>('[data-acq-campaign]');
  const applyIgCheckbox = root.querySelector<HTMLInputElement>('[data-acq-apply-ig]');
  const applyLogoCheckbox = root.querySelector<HTMLInputElement>('[data-acq-apply-logo]');
  const syncLogoBtn = root.querySelector<HTMLButtonElement>('[data-acq-sync-logo-btn]');

  const fgLogoUrlInput = document.querySelector<HTMLInputElement>('[data-fg-logo-url]');
  const fgLogoLabelInput = document.querySelector<HTMLInputElement>('[data-fg-logo-label]');
  const fgLogoLinkInput = document.querySelector<HTMLInputElement>('[data-fg-logo-link]');
  const fgLogoColorSelect = document.querySelector<HTMLSelectElement>('[data-fg-logo-color]');

  if (!channelSelect) return;

  const setGroupVisible = (groupName: string, visible: boolean) => {
    root.querySelectorAll<HTMLElement>(`[data-acq-group="${groupName}"]`).forEach((el) => {
      el.hidden = !visible;
      el.style.display = visible ? '' : 'none';
    });
  };

  const syncVisibility = () => {
    const ch = channelSelect.value;
    const isAds = ch === 'ads';
    const isFg = ch === 'fg';
    const isOrganic = ch === 'organic';
    const hasChannel = Boolean(ch);

    setGroupVisible('ads', isAds);
    setGroupVisible('organic', isOrganic);
    setGroupVisible('fg', isFg);
    setGroupVisible('campaign', hasChannel);

    if (adsPlatformSelect) adsPlatformSelect.disabled = !isAds;
    if (organicPlatformSelect) organicPlatformSelect.disabled = !isOrganic;
    if (fgSelect) fgSelect.disabled = !isFg;
    if (fgNewInput) fgNewInput.disabled = !isFg;
    if (fgCommInput) fgCommInput.disabled = !isFg;
    if (applyIgCheckbox) applyIgCheckbox.disabled = !isFg;
    if (applyLogoCheckbox) applyLogoCheckbox.disabled = !isFg;
    if (campaignInput) campaignInput.disabled = !hasChannel;
  };

  const applySelectedPartnerCredit = (forceOverwrite: boolean, includeLogoOverride?: boolean) => {
    if (!fgSelect) return;
    const selectedOption = fgSelect.options[fgSelect.selectedIndex];
    if (!selectedOption || !selectedOption.value) return;

    const logo = selectedOption.dataset.logo || '';
    const label = selectedOption.dataset.label || '';
    const ig = selectedOption.dataset.ig || '';
    const color = selectedOption.dataset.color === 'white' ? 'white' : 'original';
    const includeIg = forceOverwrite || Boolean(applyIgCheckbox?.checked);
    const includeLogo = includeLogoOverride ?? Boolean(applyLogoCheckbox?.checked);

    if (includeIg) {
      if (fgLogoLabelInput && label && (forceOverwrite || !fgLogoLabelInput.value.trim())) {
        fgLogoLabelInput.value = label;
        fgLogoLabelInput.dispatchEvent(new Event('input', { bubbles: true }));
      }
      if (fgLogoLinkInput && ig && (forceOverwrite || !fgLogoLinkInput.value.trim())) {
        fgLogoLinkInput.value = ig;
        fgLogoLinkInput.dispatchEvent(new Event('input', { bubbles: true }));
      }
    }

    if (includeLogo) {
      if (fgLogoUrlInput && logo && (forceOverwrite || !fgLogoUrlInput.value.trim())) {
        fgLogoUrlInput.value = logo;
        fgLogoUrlInput.dispatchEvent(new Event('input', { bubbles: true }));
      }
      if (fgLogoColorSelect && (forceOverwrite || !fgLogoUrlInput?.value.trim())) {
        fgLogoColorSelect.value = color;
        fgLogoColorSelect.dispatchEvent(new Event('change', { bubbles: true }));
      }
    }
  };

  channelSelect.addEventListener('change', syncVisibility);
  fgSelect?.addEventListener('change', () => {
    if (fgSelect.value && fgNewInput) {
      fgNewInput.value = '';
    }
    applySelectedPartnerCredit(false);
  });
  applyLogoCheckbox?.addEventListener('change', () => {
    if (applyLogoCheckbox.checked) {
      applySelectedPartnerCredit(false, true);
      const fgSection = document.getElementById('sec-fg-logo');
      if (fgSection && !fgLogoUrlInput?.value.trim()) {
        fgSection.classList.remove('is-collapsed');
      }
    }
  });
  fgNewInput?.addEventListener('input', () => {
    if (fgNewInput.value.trim() && fgSelect) {
      fgSelect.value = '';
    }
  });
  syncLogoBtn?.addEventListener('click', () => {
    applySelectedPartnerCredit(true);
    const fgSection = document.getElementById('sec-fg-logo');
    fgSection?.classList.remove('is-collapsed');
    fgSection?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });

  syncVisibility();
}

function initSecondaryQuoteToggle() {
  const addBtn = document.getElementById('add_secondary_quote_btn') as HTMLButtonElement | null;
  const removeBtn = document.getElementById('remove_secondary_quote_btn') as HTMLButtonElement | null;
  const group = document.getElementById('secondary_quote_group') as HTMLElement | null;
  if (!addBtn || !group) return;

  const verseInput = group.querySelector<HTMLTextAreaElement>('textarea[name="introVerseSecondary"]');
  const sourceInput = group.querySelector<HTMLInputElement>('input[name="introVerseSecondarySource"]');

  addBtn.addEventListener('click', () => {
    group.hidden = false;
    addBtn.hidden = true;
    verseInput?.focus();
  });

  removeBtn?.addEventListener('click', () => {
    if (verseInput) verseInput.value = '';
    if (sourceInput) sourceInput.value = '';
    group.hidden = true;
    addBtn.hidden = false;
  });
}

export function initInvitationForm(options: InvitationFormOptions) {
  const form = document.getElementById(options.formId) as HTMLFormElement | null;
  const confirmDelete = Boolean(options.confirmDelete);

  for (const config of DEFAULT_REPEATERS) {
    setupRepeater(config, confirmDelete, config.containerId === 'events_container' ? syncDoubleEventUI : undefined);
  }

  document.querySelector<HTMLInputElement>('input[name="doubleEventEnabled"]')?.addEventListener('change', syncDoubleEventUI);
  document.getElementById('events_container')?.addEventListener('input', (e) => {
    if ((e.target as HTMLElement | null)?.matches('input[name="eventSessionLabel"]')) {
      syncDoubleEventUI();
    }
  });
  syncDoubleEventUI();

  initSettingToggles();
  initFgLogoPreview();
  initAcquisitionFields();
  initSecondaryQuoteToggle();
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

  type FormControl = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

  interface ValidationIssue {
    control: FormControl;
    highlightControls?: FormControl[];
    label: string;
    message: string;
  }

  const validationAlert = document.getElementById('form-validation-alert');
  const validationSummary = validationAlert?.querySelector<HTMLElement>('[data-validation-summary]');
  const validationList = validationAlert?.querySelector<HTMLUListElement>('[data-validation-list]');

  const getControlLabel = (control: FormControl): string => {
    let fieldLabel = '';
    const wrappedLabel = control.closest('label');
    const groupLabel = control.closest('.field-group, .acq-field')?.querySelector('label');
    const explicitLabel = control.id ? document.querySelector<HTMLLabelElement>(`label[for="${CSS.escape(control.id)}"]`) : null;
    const labelEl = wrappedLabel || groupLabel || explicitLabel;

    if (labelEl) {
      const clone = labelEl.cloneNode(true) as HTMLElement;
      clone.querySelectorAll('input, select, textarea, .hint, .acq-hint, small, .required').forEach((n) => n.remove());
      fieldLabel = clone.textContent?.replace(/\s+/g, ' ').trim() || '';
    }

    if (!fieldLabel) {
      fieldLabel = control.getAttribute('name') || 'Kolom';
    }

    const sectionTitle =
      control.closest('.collapsible-section')?.querySelector('.collapsible-header__title h2')?.textContent?.trim() ||
      control.closest('.form-card')?.querySelector('.form-card__header h2')?.textContent?.trim() ||
      '';
    const cardTitle = control.closest('fieldset')?.querySelector('legend')?.textContent?.replace(/\s+/g, ' ').trim() || '';

    const parts = [sectionTitle, cardTitle, fieldLabel].filter(Boolean);
    return parts.filter((part, idx) => parts.indexOf(part) === idx).join(' — ');
  };

  const revealControlSection = (control: HTMLElement) => {
    control.closest('.collapsible-section')?.classList.remove('is-collapsed');
    const secondaryGroup = control.closest<HTMLElement>('#secondary_quote_group');
    if (secondaryGroup?.hidden) {
      secondaryGroup.hidden = false;
      const addSecondaryBtn = document.getElementById('add_secondary_quote_btn') as HTMLButtonElement | null;
      if (addSecondaryBtn) addSecondaryBtn.hidden = true;
    }
  };

  const clearInvalidHighlights = () => {
    if (!form) return;
    form.querySelectorAll<HTMLElement>('.is-field-invalid, [aria-invalid="true"]').forEach((el) => {
      el.classList.remove('is-field-invalid');
      el.removeAttribute('aria-invalid');
    });
  };

  const collectValidationIssues = (): ValidationIssue[] => {
    if (!form) return [];
    const issues: ValidationIssue[] = [];
    const seen = new Set<FormControl>();

    const pushIssue = (control: FormControl, message: string, highlightControls?: FormControl[]) => {
      if (seen.has(control)) return;
      seen.add(control);
      issues.push({
        control,
        highlightControls,
        label: getControlLabel(control),
        message
      });
    };

    for (const raw of Array.from(form.elements)) {
      if (
        !(raw instanceof HTMLInputElement || raw instanceof HTMLSelectElement || raw instanceof HTMLTextAreaElement) ||
        raw.disabled
      ) {
        continue;
      }

      if (!raw.checkValidity()) {
        const msg = raw.validity.valueMissing
          ? 'wajib diisi.'
          : (raw.validationMessage || 'nilai tidak valid.');
        pushIssue(raw, msg);
      }
    }

    const slugInput = form.querySelector<HTMLInputElement>('input[name="slug"]');
    if (slugInput && !slugInput.disabled) {
      const slugVal = slugInput.value.trim();
      if (slugVal && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slugVal)) {
        pushIssue(slugInput, 'hanya boleh huruf kecil, angka, dan tanda hubung (-).');
      }
    }

    const statusSelect = form.querySelector<HTMLSelectElement>('select[name="status"]');
    const isPublished = (statusSelect?.value || '').trim() === 'published';
    const eventItems = Array.from(form.querySelectorAll<HTMLElement>('#events_container .repeater-item'));
    eventItems.forEach((item, index) => {
      const nameInput = item.querySelector<HTMLInputElement>('input[name="eventName"]');
      const dateInput = item.querySelector<HTMLInputElement>('input[name="eventDate"]');
      const venueNameInput = item.querySelector<HTMLInputElement>('input[name="eventVenueName"]');
      const venueAddrInput = item.querySelector<HTMLTextAreaElement>('textarea[name="eventVenueAddress"]');
      const mapsInput = item.querySelector<HTMLInputElement>('input[name="eventMapsUrl"]');

      const hasAnyValue = [nameInput, dateInput, venueNameInput, venueAddrInput, mapsInput].some(
        (el) => Boolean(el?.value.trim())
      );
      if (index > 0 && !hasAnyValue) return;

      if (nameInput && !nameInput.value.trim()) {
        pushIssue(nameInput, 'wajib diisi.');
      }
      if (dateInput && !dateInput.value.trim()) {
        pushIssue(dateInput, 'wajib diisi.');
      }
      if (venueNameInput && venueAddrInput && !venueNameInput.value.trim() && !venueAddrInput.value.trim()) {
        pushIssue(
          venueNameInput,
          'isi minimal Venue Name atau Venue Full Address.',
          [venueNameInput, venueAddrInput]
        );
      }
      if (isPublished && mapsInput && !mapsInput.value.trim()) {
        pushIssue(mapsInput, 'wajib diisi saat status Published.');
      }
    });

    const giftItems = Array.from(form.querySelectorAll<HTMLElement>('#gifts_container .repeater-item'));
    giftItems.forEach((item, index) => {
      const bankInput = item.querySelector<HTMLInputElement>('input[name="giftBankName"]');
      const accNumInput = item.querySelector<HTMLInputElement>('input[name="giftAccountNumber"]');
      const accNameInput = item.querySelector<HTMLInputElement>('input[name="giftAccountName"]');
      const qrisUrlInput = item.querySelector<HTMLInputElement>('input[name="giftQrisUrl"]');
      const qrisFileInput = item.querySelector<HTMLInputElement>('input[name="giftQrisFile"]');

      try {
        normalizeAndValidateGiftEntry(
          {
            bankName: bankInput?.value || '',
            accountNumber: accNumInput?.value || '',
            accountName: accNameInput?.value || '',
            qrisUrl: qrisUrlInput?.value || '',
            hasQrisFile: Boolean(qrisFileInput?.files?.length)
          },
          index
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'data rekening/QR tidak valid.';
        const targetControl =
          (msg.includes('QRIS URL') && qrisUrlInput) ||
          (msg.includes('account number') && accNumInput) ||
          (msg.includes('account name') && accNameInput) ||
          bankInput ||
          accNumInput ||
          accNameInput ||
          qrisUrlInput;
        if (targetControl) {
          pushIssue(targetControl, msg.replace(/^gift \d+\s+/i, ''));
        }
      }
    });

    return issues;
  };

  const renderValidationAlert = (issues: ValidationIssue[], shouldScroll = true) => {
    clearInvalidHighlights();

    if (!issues.length) {
      if (validationAlert) validationAlert.hidden = true;
      if (validationSummary) validationSummary.textContent = '';
      if (validationList) validationList.replaceChildren();
      return true;
    }

    issues.forEach((issue) => {
      revealControlSection(issue.control);
      const targets = issue.highlightControls || [issue.control];
      targets.forEach((el) => {
        el.classList.add('is-field-invalid');
        el.setAttribute('aria-invalid', 'true');
      });
    });

    if (validationAlert && validationSummary && validationList) {
      validationSummary.textContent =
        issues.length === 1
          ? 'Terdapat 1 kolom wajib atau tidak valid yang perlu dilengkapi sebelum menyimpan:'
          : `Terdapat ${issues.length} kolom wajib atau tidak valid yang perlu dilengkapi sebelum menyimpan:`;

      const items = issues.map((issue) => {
        const li = document.createElement('li');
        const jumpBtn = document.createElement('button');
        jumpBtn.type = 'button';
        jumpBtn.className = 'validation-jump-btn';
        jumpBtn.textContent = issue.label;
        jumpBtn.addEventListener('click', () => {
          revealControlSection(issue.control);
          issue.control.scrollIntoView({ behavior: 'smooth', block: 'center' });
          issue.control.focus({ preventScroll: true });
        });

        li.appendChild(jumpBtn);
        li.appendChild(document.createTextNode(` — ${issue.message}`));
        return li;
      });

      validationList.replaceChildren(...items);
      validationAlert.hidden = false;
      if (shouldScroll) {
        validationAlert.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    } else if (shouldScroll) {
      issues[0].control.scrollIntoView({ behavior: 'smooth', block: 'center' });
      issues[0].control.focus({ preventScroll: true });
    }

    return false;
  };

  const validateAndReport = (): boolean => {
    const issues = collectValidationIssues();
    return renderValidationAlert(issues, true);
  };

  if (form) {
    bindAutoMediaCompression(form);

    if (validationAlert) {
      form.noValidate = true;
    }

    form.addEventListener(
      'invalid',
      (e) => {
        const target = e.target;
        if (target instanceof HTMLElement) {
          revealControlSection(target);
        }
      },
      true
    );

    const syncValidationOnEdit = () => {
      if (!validationAlert || validationAlert.hidden) return;
      renderValidationAlert(collectValidationIssues(), false);
    };

    form.addEventListener('input', syncValidationOnEdit);
    form.addEventListener('change', syncValidationOnEdit);

    let isSubmittingAfterOg = false;
    form.addEventListener('submit', async (e) => {
      if (isSubmittingAfterOg) return;
      if (!validateAndReport()) {
        e.preventDefault();
        return;
      }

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
      if (!validateAndReport()) return;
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
