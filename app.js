(() => {
  'use strict';

  const STORAGE_KEY = 'saka_kanarya_uretim_pro_v1';
  const SHEET_CONFIG_KEY = 'saka_kanarya_sheet_config_v1';
  const TR_MONTHS = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
  const TR_DAYS = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];

  const STATUS_LABELS = {
    hazirlik: 'Hazırlık',
    kulucka: 'Kuluçka',
    yavru: 'Yavru',
    dinlenme: 'Dinlenme'
  };

  const SPECIES_LABELS = {
    kanarya: 'Kanarya × Kanarya',
    saka: 'Saka × Saka',
    melez: 'Saka × Kanarya (Melez)'
  };

  const DEFAULT_ROUTINES = [
    { id: 'mama', title: 'Yumurta / Kuru Mama', category: 'Beslenme', frequency: 'Günlük (yavru varsa 2×)', isDefault: true },
    { id: 'vitamin', title: 'Multivitamin / E-Selenyum', category: 'Takviye', frequency: 'Haftada 2 gün', isDefault: true },
    { id: 'probiyotik', title: 'Probiyotik & Sindirim', category: 'Takviye', frequency: 'Haftada 2 gün', isDefault: true },
    { id: 'banyo', title: 'Banyoluk Takviyesi', category: 'Hijyen', frequency: 'Haftada 2-3 gün', isDefault: true },
    { id: 'temizlik', title: 'Kafes & Tava Temizliği', category: 'Hijyen', frequency: 'Haftada 2 gün', isDefault: true },
    { id: 'su_yem', title: 'Taze Su & Tohum Kontrolü', category: 'Günlük', frequency: 'Her gün', isDefault: true }
  ];

  // Yerel tarih yardımcıları (UTC kayması olmadan)
  function todayIso() {
    const d = new Date();
    return toIsoDate(d);
  }

  function toIsoDate(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function parseIsoDate(iso) {
    if (!iso || typeof iso !== 'string') return null;
    const parts = iso.split('-').map(Number);
    if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
    return new Date(parts[0], parts[1] - 1, parts[2]);
  }

  function addDaysIso(iso, days) {
    const dt = parseIsoDate(iso);
    if (!dt) return '';
    dt.setDate(dt.getDate() + days);
    return toIsoDate(dt);
  }

  function diffDaysIso(targetIso, baseIso) {
    const t = parseIsoDate(targetIso);
    const b = parseIsoDate(baseIso);
    if (!t || !b) return 0;
    return Math.round((t.getTime() - b.getTime()) / 86400000);
  }

  function formatTrShort(iso) {
    const dt = parseIsoDate(iso);
    if (!dt) return '-';
    return `${dt.getDate()} ${TR_MONTHS[dt.getMonth()]}`;
  }

  function formatTrFull(iso) {
    const dt = parseIsoDate(iso);
    if (!dt) return '-';
    return `${dt.getDate()} ${TR_MONTHS[dt.getMonth()]} ${dt.getFullYear()} • ${TR_DAYS[dt.getDay()]}`;
  }

  function uid(prefix = 'id') {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function buildSampleData() {
    const today = todayIso();
    return {
      version: 1,
      isSample: true,
      updatedAt: new Date().toISOString(),
      settings: {
        theme: 'light',
        lastBackupAt: null
      },
      pairs: [
        {
          id: uid('pair'),
          name: 'Çift 01 - Mozaik',
          cage: 'Kafes 1 / Tava A',
          speciesType: 'kanarya',
          mutation: 'Kırmızı Mozaik',
          maleRing: 'TR-2025-0104',
          femaleRing: 'TR-2024-0882',
          status: 'kulucka',
          matingDate: addDaysIso(today, -19),
          incubationStartDate: addDaysIso(today, -11),
          eggCount: 4,
          fertileCount: 4,
          chickCount: 0,
          notes: '4 dolu yumurta mevcut, çıkıma 2 gün kaldı.',
          updatedAt: new Date().toISOString()
        },
        {
          id: uid('pair'),
          name: 'Çift 02 - Majör Saka',
          cage: 'Kafes 3 / Tava B',
          speciesType: 'saka',
          mutation: 'Agat Taşıyıcı',
          maleRing: 'TR-2024-4410',
          femaleRing: 'TR-2025-4419',
          status: 'yavru',
          matingDate: addDaysIso(today, -26),
          incubationStartDate: addDaysIso(today, -18),
          eggCount: 5,
          fertileCount: 4,
          chickCount: 4,
          notes: 'Yavrular sağlıklı, yarın bilezik takılacak.',
          updatedAt: new Date().toISOString()
        },
        {
          id: uid('pair'),
          name: 'Çift 03 - Melez',
          cage: 'Kafes 5 / Tava A',
          speciesType: 'melez',
          mutation: 'Klasik Saka × Malinois',
          maleRing: 'TR-2025-0712',
          femaleRing: 'TR-2025-0309',
          status: 'hazirlik',
          matingDate: addDaysIso(today, -2),
          incubationStartDate: '',
          eggCount: 0,
          fertileCount: 0,
          chickCount: 0,
          notes: 'E-Selenyum ve nijer takviyesi devam ediyor.',
          updatedAt: new Date().toISOString()
        }
      ],
      routines: DEFAULT_ROUTINES.map((r) => ({ ...r })),
      careLogs: {
        [addDaysIso(today, -2)]: ['mama', 'su_yem', 'temizlik'],
        [addDaysIso(today, -1)]: ['mama', 'vitamin', 'su_yem'],
        [today]: ['su_yem']
      }
    };
  }

  // Güvenli localStorage erişimi (Google Sites iframe kısıtlarına dayanıklı)
  let storagePersistent = true;
  let memoryFallback = null;

  function checkStorageAvailability() {
    try {
      const testKey = '__uretim_pro_test__';
      window.localStorage.setItem(testKey, '1');
      window.localStorage.removeItem(testKey);
      storagePersistent = true;
    } catch (_) {
      storagePersistent = false;
    }
    return storagePersistent;
  }

  function normalizeState(raw) {
    const base = {
      version: 1,
      isSample: Boolean(raw && raw.isSample),
      updatedAt: (raw && typeof raw.updatedAt === 'string') ? raw.updatedAt : new Date().toISOString(),
      settings: { theme: 'light', lastBackupAt: null },
      pairs: [],
      routines: DEFAULT_ROUTINES.map((r) => ({ ...r })),
      careLogs: {}
    };

    if (!raw || typeof raw !== 'object') return base;

    if (raw.settings && typeof raw.settings === 'object') {
      base.settings.theme = raw.settings.theme === 'dark' ? 'dark' : 'light';
      base.settings.lastBackupAt = raw.settings.lastBackupAt || null;
    }

    if (Array.isArray(raw.pairs)) {
      base.pairs = raw.pairs.filter((p) => p && typeof p === 'object').map((p) => ({
        id: String(p.id || uid('pair')),
        name: String(p.name || 'İsimsiz Çift'),
        cage: String(p.cage || '-'),
        speciesType: SPECIES_LABELS[p.speciesType] ? p.speciesType : 'kanarya',
        mutation: String(p.mutation || ''),
        maleRing: String(p.maleRing || ''),
        femaleRing: String(p.femaleRing || ''),
        status: STATUS_LABELS[p.status] ? p.status : 'hazirlik',
        matingDate: typeof p.matingDate === 'string' ? p.matingDate : '',
        incubationStartDate: typeof p.incubationStartDate === 'string' ? p.incubationStartDate : '',
        eggCount: Math.max(0, Number(p.eggCount) || 0),
        fertileCount: Math.max(0, Number(p.fertileCount) || 0),
        chickCount: Math.max(0, Number(p.chickCount) || 0),
        notes: String(p.notes || ''),
        updatedAt: p.updatedAt || new Date().toISOString()
      }));
    }

    if (Array.isArray(raw.routines) && raw.routines.length > 0) {
      base.routines = raw.routines.filter((r) => r && r.id && r.title).map((r) => ({
        id: String(r.id),
        title: String(r.title),
        category: String(r.category || 'Günlük'),
        frequency: String(r.frequency || 'Günlük'),
        isDefault: Boolean(r.isDefault)
      }));
    }

    if (raw.careLogs && typeof raw.careLogs === 'object' && !Array.isArray(raw.careLogs)) {
      Object.entries(raw.careLogs).forEach(([dateKey, items]) => {
        if (/^\d{4}-\d{2}-\d{2}$/.test(dateKey) && Array.isArray(items)) {
          base.careLogs[dateKey] = Array.from(new Set(items.map(String)));
        }
      });
    }

    return base;
  }

  function loadState() {
    checkStorageAvailability();
    if (storagePersistent) {
      try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (raw) {
          return normalizeState(JSON.parse(raw));
        }
        const sample = buildSampleData();
        saveState(sample);
        return sample;
      } catch (_) {
        storagePersistent = false;
      }
    }
    if (!memoryFallback) {
      memoryFallback = buildSampleData();
    }
    return memoryFallback;
  }

  function saveState(nextState, opts = {}) {
    if (opts.markDirty) {
      nextState.isSample = false;
      nextState.updatedAt = new Date().toISOString();
    }
    memoryFallback = nextState;
    if (storagePersistent) {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(nextState));
      } catch (_) {
        storagePersistent = false;
        renderStorageBanner();
      }
    }
    if (opts.markDirty && sheetConfig.url) {
      sheetConfig.pendingPush = true;
      saveSheetConfig();
      if (sheetConfig.autoSync) {
        scheduleAutoPush();
      } else {
        renderCloudStatus();
      }
    }
  }

  // Google E-Tablo Eşitleme Ayarları
  let memorySheetConfig = null;
  function loadSheetConfig() {
    const defaults = {
      url: '',
      key: 'uretim-pro-2026',
      autoSync: true,
      lastSyncAt: null,
      lastCloudUpdatedAt: null,
      pendingPush: false
    };
    if (storagePersistent) {
      try {
        const raw = window.localStorage.getItem(SHEET_CONFIG_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          return { ...defaults, ...parsed };
        }
      } catch (_) {
        // bellek yedeğine düş
      }
    }
    return memorySheetConfig || defaults;
  }

  function saveSheetConfig() {
    memorySheetConfig = sheetConfig;
    if (storagePersistent) {
      try {
        window.localStorage.setItem(SHEET_CONFIG_KEY, JSON.stringify(sheetConfig));
      } catch (_) {
        // yoksay
      }
    }
  }

  let sheetConfig = loadSheetConfig();
  let syncStateStatus = 'idle'; // 'idle' | 'syncing' | 'ok' | 'error'
  let syncLastError = '';
  let autoPushTimer = null;
  let pendingCloudState = null;

  // Uygulama Durumu
  let state = loadState();
  let activeTab = 'pairs';
  let statusFilter = 'all';
  let searchQuery = '';
  let selectedCareDate = todayIso();
  let toastTimer = null;
  let confirmCallback = null;

  // DOM Referansları
  const el = {
    headerSubtitle: document.getElementById('headerSubtitle'),
    headerSyncBtn: document.getElementById('headerSyncBtn'),
    headerSyncLabel: document.getElementById('headerSyncLabel'),
    themeToggleBtn: document.getElementById('themeToggleBtn'),
    themeIconSun: document.getElementById('themeIconSun'),
    themeIconMoon: document.getElementById('themeIconMoon'),
    storageAlert: document.getElementById('storageAlert'),
    pairsSummaryStrip: document.getElementById('pairsSummaryStrip'),
    pairSearchInput: document.getElementById('pairSearchInput'),
    clearSearchBtn: document.getElementById('clearSearchBtn'),
    statusFilterChips: document.getElementById('statusFilterChips'),
    pairsList: document.getElementById('pairsList'),
    calendarActiveCount: document.getElementById('calendarActiveCount'),
    calendarList: document.getElementById('calendarList'),
    calendarNavBadge: document.getElementById('calendarNavBadge'),
    prevDayBtn: document.getElementById('prevDayBtn'),
    nextDayBtn: document.getElementById('nextDayBtn'),
    jumpTodayBtn: document.getElementById('jumpTodayBtn'),
    careDateTitle: document.getElementById('careDateTitle'),
    careDateFull: document.getElementById('careDateFull'),
    careProgressText: document.getElementById('careProgressText'),
    careProgressBar: document.getElementById('careProgressBar'),
    careRoutineList: document.getElementById('careRoutineList'),
    openAddRoutineBtn: document.getElementById('openAddRoutineBtn'),
    addPairFab: document.getElementById('addPairFab'),
    storageStatusBadge: document.getElementById('storageStatusBadge'),
    backupStatsGrid: document.getElementById('backupStatsGrid'),
    lastBackupInfo: document.getElementById('lastBackupInfo'),
    exportJsonFileBtn: document.getElementById('exportJsonFileBtn'),
    copyJsonBtn: document.getElementById('copyJsonBtn'),
    importJsonFileInput: document.getElementById('importJsonFileInput'),
    openPasteImportBtn: document.getElementById('openPasteImportBtn'),
    loadSampleDataBtn: document.getElementById('loadSampleDataBtn'),
    resetAllDataBtn: document.getElementById('resetAllDataBtn'),
    // Google E-Tablo Eşitleme
    cloudStatusBadge: document.getElementById('cloudStatusBadge'),
    sheetSyncForm: document.getElementById('sheetSyncForm'),
    sheetUrlInput: document.getElementById('sheetUrlInput'),
    sheetKeyInput: document.getElementById('sheetKeyInput'),
    autoSyncCheckbox: document.getElementById('autoSyncCheckbox'),
    connectSheetBtn: document.getElementById('connectSheetBtn'),
    cloudConnectedActions: document.getElementById('cloudConnectedActions'),
    pushSheetBtn: document.getElementById('pushSheetBtn'),
    pullSheetBtn: document.getElementById('pullSheetBtn'),
    disconnectSheetBtn: document.getElementById('disconnectSheetBtn'),
    cloudSyncInfo: document.getElementById('cloudSyncInfo'),
    syncChoiceBackdrop: document.getElementById('syncChoiceBackdrop'),
    closeSyncChoiceBtn: document.getElementById('closeSyncChoiceBtn'),
    syncUseCloudBtn: document.getElementById('syncUseCloudBtn'),
    syncUseLocalBtn: document.getElementById('syncUseLocalBtn'),
    // Çift Sheet
    pairSheetBackdrop: document.getElementById('pairSheetBackdrop'),
    pairSheetTitle: document.getElementById('pairSheetTitle'),
    closePairSheetBtn: document.getElementById('closePairSheetBtn'),
    pairForm: document.getElementById('pairForm'),
    pairIdInput: document.getElementById('pairIdInput'),
    pairNameInput: document.getElementById('pairNameInput'),
    pairCageInput: document.getElementById('pairCageInput'),
    pairSpeciesInput: document.getElementById('pairSpeciesInput'),
    pairStatusInput: document.getElementById('pairStatusInput'),
    pairMutationInput: document.getElementById('pairMutationInput'),
    maleRingInput: document.getElementById('maleRingInput'),
    femaleRingInput: document.getElementById('femaleRingInput'),
    matingDateInput: document.getElementById('matingDateInput'),
    incubationDateInput: document.getElementById('incubationDateInput'),
    eggCountInput: document.getElementById('eggCountInput'),
    fertileCountInput: document.getElementById('fertileCountInput'),
    chickCountInput: document.getElementById('chickCountInput'),
    pairNotesInput: document.getElementById('pairNotesInput'),
    deletePairBtn: document.getElementById('deletePairBtn'),
    // Rutin Sheet
    routineSheetBackdrop: document.getElementById('routineSheetBackdrop'),
    closeRoutineSheetBtn: document.getElementById('closeRoutineSheetBtn'),
    routineForm: document.getElementById('routineForm'),
    routineTitleInput: document.getElementById('routineTitleInput'),
    routineCategoryInput: document.getElementById('routineCategoryInput'),
    routineFreqInput: document.getElementById('routineFreqInput'),
    // Yapıştır Sheet
    pasteImportBackdrop: document.getElementById('pasteImportBackdrop'),
    closePasteImportBtn: document.getElementById('closePasteImportBtn'),
    pasteImportForm: document.getElementById('pasteImportForm'),
    pasteJsonTextarea: document.getElementById('pasteJsonTextarea'),
    // Onay Sheet
    confirmSheetBackdrop: document.getElementById('confirmSheetBackdrop'),
    confirmTitle: document.getElementById('confirmTitle'),
    confirmMessage: document.getElementById('confirmMessage'),
    confirmCancelXBtn: document.getElementById('confirmCancelXBtn'),
    confirmCancelBtn: document.getElementById('confirmCancelBtn'),
    confirmOkBtn: document.getElementById('confirmOkBtn'),
    toast: document.getElementById('toast')
  };

  function showToast(message) {
    el.toast.textContent = message;
    el.toast.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.toast.classList.add('hidden');
    }, 2800);
  }

  function applyTheme() {
    const isDark = state.settings.theme === 'dark';
    document.body.classList.toggle('dark', isDark);
    el.themeIconSun.classList.toggle('hidden', isDark);
    el.themeIconMoon.classList.toggle('hidden', !isDark);
  }

  function renderStorageBanner() {
    el.storageAlert.classList.toggle('hidden', storagePersistent);
  }

  // Kuluçka & Üretim Zaman Çizelgesi Hesaplayıcı
  function computeMilestones(pair) {
    const hasMating = Boolean(pair.matingDate);
    const hasInc = Boolean(pair.incubationStartDate);
    if (!hasMating && !hasInc) return null;

    const milestones = [];
    const incStart = hasInc ? pair.incubationStartDate : addDaysIso(pair.matingDate, 8);

    if (hasMating) {
      milestones.push({ key: 'mating', title: 'Eşleşme', date: pair.matingDate });
      milestones.push({ key: 'firstEgg', title: 'Tahmini İlk Yumurta', date: addDaysIso(pair.matingDate, 5) });
    }
    milestones.push({
      key: 'incubation',
      title: hasInc ? 'Kuluçka Başlangıcı (Yatış)' : 'Tahmini Yatış Başlangıcı',
      date: incStart
    });
    milestones.push({ key: 'candling', title: 'Döl Kontrolü (6. Gün)', date: addDaysIso(incStart, 6) });
    milestones.push({ key: 'hatch', title: 'Tahmini Çıkım (13-14. Gün)', date: addDaysIso(incStart, 13) });
    milestones.push({ key: 'ringing', title: 'Bilezik Takma (+6. Gün)', date: addDaysIso(incStart, 19) });
    milestones.push({ key: 'weaning', title: 'Yeme Düşme / Ayırma', date: addDaysIso(incStart, 42) });

    const today = todayIso();
    let nextMilestone = null;
    for (const m of milestones) {
      const diff = diffDaysIso(m.date, today);
      if (diff >= 0) {
        nextMilestone = { ...m, daysLeft: diff };
        break;
      }
    }

    return {
      milestones,
      nextMilestone,
      hatchDate: addDaysIso(incStart, 13)
    };
  }

  function formatDaysLeft(days) {
    if (days === 0) return 'Bugün!';
    if (days === 1) return 'Yarın';
    if (days > 1) return `${days} gün kaldı`;
    return `${Math.abs(days)} gün geçti`;
  }

  function renderHeader() {
    const activeCount = state.pairs.filter((p) => p.status !== 'dinlenme').length;
    el.headerSubtitle.textContent = `Üretim Pro • ${state.pairs.length} Çift (${activeCount} Aktif)`;
  }

  function renderPairs() {
    const counts = {
      all: state.pairs.length,
      hazirlik: state.pairs.filter((p) => p.status === 'hazirlik').length,
      kulucka: state.pairs.filter((p) => p.status === 'kulucka').length,
      yavru: state.pairs.filter((p) => p.status === 'yavru').length,
      dinlenme: state.pairs.filter((p) => p.status === 'dinlenme').length
    };

    el.pairsSummaryStrip.innerHTML = `
      <div class="summary-tile"><strong>${counts.all}</strong><span>Toplam</span></div>
      <div class="summary-tile"><strong>${counts.kulucka}</strong><span>Kuluçka</span></div>
      <div class="summary-tile"><strong>${counts.yavru}</strong><span>Yavru</span></div>
      <div class="summary-tile"><strong>${counts.hazirlik}</strong><span>Hazırlık</span></div>
    `;

    const q = searchQuery.trim().toLocaleLowerCase('tr');
    const filtered = state.pairs.filter((p) => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (!q) return true;
      const hay = `${p.name} ${p.cage} ${p.mutation} ${p.maleRing} ${p.femaleRing} ${SPECIES_LABELS[p.speciesType]}`.toLocaleLowerCase('tr');
      return hay.includes(q);
    });

    if (filtered.length === 0) {
      el.pairsList.innerHTML = `
        <div class="empty-state">
          <h3>${state.pairs.length === 0 ? 'Henüz Çift Eklenmedi' : 'Eşleşen Çift Bulunamadı'}</h3>
          <p>${state.pairs.length === 0 ? 'İlk saka veya kanarya çiftinizi ekleyerek kuluçka takibini başlatın.' : 'Arama veya durum filtresini temizleyerek tüm çiftleri görebilirsiniz.'}</p>
          ${state.pairs.length === 0
            ? '<button type="button" class="btn btn-primary" data-action="add-pair">+ İlk Çifti Ekle</button>'
            : '<button type="button" class="btn btn-outline" data-action="clear-filters">Filtreleri Temizle</button>'
          }
        </div>
      `;
      return;
    }

    el.pairsList.innerHTML = filtered.map((pair) => {
      const schedule = computeMilestones(pair);
      const nextText = schedule && schedule.nextMilestone
        ? `${schedule.nextMilestone.title} • ${formatDaysLeft(schedule.nextMilestone.daysLeft)}`
        : 'Tarih girilmedi';

      const statsBadges = [];
      if (pair.eggCount > 0) statsBadges.push(`<span class="mini-stat">${pair.eggCount} Yumurta</span>`);
      if (pair.fertileCount > 0) statsBadges.push(`<span class="mini-stat">${pair.fertileCount} Dolu</span>`);
      if (pair.chickCount > 0) statsBadges.push(`<span class="mini-stat">${pair.chickCount} Yavru</span>`);

      return `
        <article class="pair-card">
          <div class="pair-card-top">
            <div class="pair-title-wrap">
              <h3 class="pair-title">${escapeHtml(pair.name)}</h3>
              <p class="pair-sub">${escapeHtml(pair.cage)} • ${escapeHtml(SPECIES_LABELS[pair.speciesType])}${pair.mutation ? ` (${escapeHtml(pair.mutation)})` : ''}</p>
            </div>
            <span class="status-pill status-${pair.status}">${STATUS_LABELS[pair.status]}</span>
          </div>

          <div class="pair-meta-grid">
            <div class="meta-cell">
              <span class="meta-label">Erkek Bilezik</span>
              <span class="meta-value">${escapeHtml(pair.maleRing || 'Belirtilmedi')}</span>
            </div>
            <div class="meta-cell">
              <span class="meta-label">Dişi Bilezik</span>
              <span class="meta-value">${escapeHtml(pair.femaleRing || 'Belirtilmedi')}</span>
            </div>
            <div class="meta-cell">
              <span class="meta-label">Eşleşme / Yatış</span>
              <span class="meta-value">${pair.incubationStartDate ? `Yatış: ${formatTrShort(pair.incubationStartDate)}` : (pair.matingDate ? `Eş: ${formatTrShort(pair.matingDate)}` : 'Girilmedi')}</span>
            </div>
            <div class="meta-cell">
              <span class="meta-label">Sıradaki Olay</span>
              <span class="meta-value">${escapeHtml(nextText)}</span>
            </div>
          </div>

          ${statsBadges.length ? `<div class="pair-stats-row">${statsBadges.join('')}</div>` : ''}
          ${pair.notes ? `<p class="pair-notes">${escapeHtml(pair.notes)}</p>` : ''}

          <div class="pair-actions">
            <select class="quick-status-select" data-pair-status="${pair.id}" aria-label="${escapeHtml(pair.name)} durumu">
              <option value="hazirlik" ${pair.status === 'hazirlik' ? 'selected' : ''}>Durum: Hazırlık</option>
              <option value="kulucka" ${pair.status === 'kulucka' ? 'selected' : ''}>Durum: Kuluçka</option>
              <option value="yavru" ${pair.status === 'yavru' ? 'selected' : ''}>Durum: Yavru</option>
              <option value="dinlenme" ${pair.status === 'dinlenme' ? 'selected' : ''}>Durum: Dinlenme</option>
            </select>
            <button type="button" class="btn btn-sm btn-outline" data-edit-pair="${pair.id}">Düzenle</button>
          </div>
        </article>
      `;
    }).join('');
  }

  function renderCalendar() {
    const today = todayIso();
    const activeWithDates = state.pairs
      .filter((p) => p.status !== 'dinlenme' && (p.matingDate || p.incubationStartDate))
      .map((pair) => ({ pair, schedule: computeMilestones(pair) }))
      .filter((item) => item.schedule !== null)
      .sort((a, b) => {
        const aDays = a.schedule.nextMilestone ? a.schedule.nextMilestone.daysLeft : 9999;
        const bDays = b.schedule.nextMilestone ? b.schedule.nextMilestone.daysLeft : 9999;
        return aDays - bDays;
      });

    el.calendarActiveCount.textContent = `${activeWithDates.length} Aktif`;

    const urgentCount = activeWithDates.filter(
      (item) => item.schedule.nextMilestone && item.schedule.nextMilestone.daysLeft <= 2
    ).length;

    if (urgentCount > 0) {
      el.calendarNavBadge.textContent = String(urgentCount);
      el.calendarNavBadge.classList.remove('hidden');
    } else {
      el.calendarNavBadge.classList.add('hidden');
    }

    if (activeWithDates.length === 0) {
      el.calendarList.innerHTML = `
        <div class="empty-state">
          <h3>Takvimde Aktif Eşleşme Yok</h3>
          <p>Çift kartına <strong>Eşleşme Tarihi</strong> veya <strong>Yatış Tarihi</strong> eklediğinizde çıkım ve bilezik günleri burada otomatik listelenir.</p>
          <button type="button" class="btn btn-primary" data-nav="pairs">Çiftlere Dön</button>
        </div>
      `;
      return;
    }

    el.calendarList.innerHTML = activeWithDates.map(({ pair, schedule }) => {
      const next = schedule.nextMilestone;
      const boxClass = next
        ? (next.daysLeft <= 1 ? 'countdown-box urgent' : (next.daysLeft <= 3 ? 'countdown-box soon' : 'countdown-box'))
        : 'countdown-box';

      const nextTitle = next ? next.title : 'Üretim Döngüsü Tamamlandı';
      const nextBadge = next ? formatDaysLeft(next.daysLeft) : 'Tamam';

      const timelineHtml = schedule.milestones.map((m) => {
        const diff = diffDaysIso(m.date, today);
        const isDone = diff < 0;
        const isNext = next && next.key === m.key;
        const cls = isNext ? 'timeline-item next' : (isDone ? 'timeline-item done' : 'timeline-item');
        return `
          <div class="${cls}">
            <div class="timeline-left">
              <span class="timeline-dot" aria-hidden="true"></span>
              <span>${escapeHtml(m.title)}</span>
            </div>
            <span class="timeline-date">${formatTrShort(m.date)}</span>
          </div>
        `;
      }).join('');

      return `
        <article class="calendar-card">
          <div class="calendar-card-head">
            <div>
              <h3 class="pair-title">${escapeHtml(pair.name)}</h3>
              <p class="pair-sub">${escapeHtml(pair.cage)} • ${escapeHtml(SPECIES_LABELS[pair.speciesType])}</p>
            </div>
            <span class="status-pill status-${pair.status}">${STATUS_LABELS[pair.status]}</span>
          </div>

          <div class="${boxClass}">
            <div>
              <span class="countdown-label">Sıradaki Kritik Gün</span>
              <strong class="countdown-title">${escapeHtml(nextTitle)}</strong>
            </div>
            <span class="countdown-days">${escapeHtml(nextBadge)}</span>
          </div>

          <div class="timeline-list">${timelineHtml}</div>

          <div class="pair-actions">
            <button type="button" class="btn btn-sm btn-outline flex-1" data-edit-pair="${pair.id}">Tarih / Yumurta Güncelle</button>
          </div>
        </article>
      `;
    }).join('');
  }

  function renderCare() {
    const today = todayIso();
    const diff = diffDaysIso(selectedCareDate, today);

    if (diff === 0) el.careDateTitle.textContent = 'Bugün';
    else if (diff === -1) el.careDateTitle.textContent = 'Dün';
    else if (diff === 1) el.careDateTitle.textContent = 'Yarın';
    else el.careDateTitle.textContent = formatTrShort(selectedCareDate);

    el.careDateFull.textContent = formatTrFull(selectedCareDate);
    el.jumpTodayBtn.classList.toggle('hidden', diff === 0);

    const dayLogs = state.careLogs[selectedCareDate] || [];
    const total = state.routines.length;
    const doneCount = state.routines.filter((r) => dayLogs.includes(r.id)).length;
    const pct = total > 0 ? Math.round((doneCount / total) * 100) : 0;

    el.careProgressText.textContent = `${doneCount} / ${total} (%${pct})`;
    el.careProgressBar.style.width = `${pct}%`;

    const last7Dates = Array.from({ length: 7 }, (_, idx) => addDaysIso(selectedCareDate, idx - 6));

    el.careRoutineList.innerHTML = state.routines.map((routine) => {
      const isChecked = dayLogs.includes(routine.id);
      const dotsHtml = last7Dates.map((dIso) => {
        const dLogs = state.careLogs[dIso] || [];
        return `<span class="week-dot ${dLogs.includes(routine.id) ? 'done' : ''}" title="${formatTrShort(dIso)}"></span>`;
      }).join('');

      return `
        <div class="routine-card ${isChecked ? 'checked' : ''}" role="checkbox" aria-checked="${isChecked}" tabindex="0" data-toggle-routine="${routine.id}">
          <span class="routine-check" aria-hidden="true">
            ${isChecked ? '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>' : ''}
          </span>
          <div class="routine-body">
            <span class="routine-title">${escapeHtml(routine.title)}</span>
            <span class="routine-meta">${escapeHtml(routine.category)} • ${escapeHtml(routine.frequency)}</span>
            <div class="week-dots" aria-label="Son 7 gün devamlılığı">${dotsHtml}</div>
          </div>
          ${!routine.isDefault ? `
            <button type="button" class="routine-delete-btn" data-delete-routine="${routine.id}" aria-label="${escapeHtml(routine.title)} rutinini sil" title="Sil">
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>
            </button>
          ` : ''}
        </div>
      `;
    }).join('');
  }

  function renderCloudStatus() {
    const connected = Boolean(sheetConfig.url);
    el.headerSyncBtn.classList.toggle('hidden', !connected);
    el.cloudConnectedActions.classList.toggle('hidden', !connected);

    if (!connected) {
      el.cloudStatusBadge.textContent = 'Bağlı Değil';
      el.cloudStatusBadge.className = 'status-pill status-dinlenme';
      el.cloudSyncInfo.textContent = 'Henüz bir Google E-Tablo bağlı değil.';
      el.connectSheetBtn.textContent = 'Bağla ve Eşitle';
      return;
    }

    el.connectSheetBtn.textContent = 'Ayarları Güncelle ve Eşitle';
    el.headerSyncBtn.classList.remove('syncing', 'error');

    if (syncStateStatus === 'syncing') {
      el.cloudStatusBadge.textContent = 'Eşitleniyor...';
      el.cloudStatusBadge.className = 'status-pill status-hazirlik';
      el.headerSyncBtn.classList.add('syncing');
      el.headerSyncLabel.textContent = 'Eşitleniyor';
    } else if (syncStateStatus === 'error') {
      el.cloudStatusBadge.textContent = 'Bağlantı Hatası';
      el.cloudStatusBadge.className = 'status-pill status-kulucka';
      el.headerSyncBtn.classList.add('error');
      el.headerSyncLabel.textContent = 'Hata';
    } else if (sheetConfig.pendingPush) {
      el.cloudStatusBadge.textContent = 'Gönderim Bekliyor';
      el.cloudStatusBadge.className = 'status-pill status-hazirlik';
      el.headerSyncBtn.classList.add('syncing');
      el.headerSyncLabel.textContent = 'Bekliyor';
    } else {
      el.cloudStatusBadge.textContent = 'Bağlı • Eşitlendi';
      el.cloudStatusBadge.className = 'status-pill status-yavru';
      el.headerSyncLabel.textContent = 'E-Tablo';
    }

    if (syncStateStatus === 'error' && syncLastError) {
      el.cloudSyncInfo.textContent = `Hata: ${syncLastError}`;
    } else if (sheetConfig.lastSyncAt) {
      const dt = new Date(sheetConfig.lastSyncAt);
      const formatted = Number.isNaN(dt.getTime()) ? sheetConfig.lastSyncAt : dt.toLocaleString('tr-TR');
      el.cloudSyncInfo.textContent = `Son eşitleme: ${formatted}`;
    } else {
      el.cloudSyncInfo.textContent = 'Google E-Tablo bağlantısı hazır.';
    }
  }

  function renderBackup() {
    el.sheetUrlInput.value = sheetConfig.url || '';
    el.sheetKeyInput.value = sheetConfig.key || '';
    el.autoSyncCheckbox.checked = sheetConfig.autoSync !== false;
    renderCloudStatus();

    if (storagePersistent) {
      el.storageStatusBadge.textContent = 'Cihaz Hafızası Aktif';
      el.storageStatusBadge.className = 'status-pill status-yavru';
    } else {
      el.storageStatusBadge.textContent = 'Kısıtlı Oturum Modu';
      el.storageStatusBadge.className = 'status-pill status-hazirlik';
    }

    const totalCareDays = Object.values(state.careLogs).filter((arr) => Array.isArray(arr) && arr.length > 0).length;
    el.backupStatsGrid.innerHTML = `
      <div class="stat-box"><strong>${state.pairs.length}</strong><span>Çift</span></div>
      <div class="stat-box"><strong>${state.routines.length}</strong><span>Bakım Rutini</span></div>
      <div class="stat-box"><strong>${totalCareDays}</strong><span>Bakım Günü</span></div>
    `;

    if (state.settings.lastBackupAt) {
      const dt = new Date(state.settings.lastBackupAt);
      const formatted = Number.isNaN(dt.getTime()) ? state.settings.lastBackupAt : dt.toLocaleString('tr-TR');
      el.lastBackupInfo.textContent = `Son yedekleme: ${formatted}`;
    } else {
      el.lastBackupInfo.textContent = 'Henüz JSON yedeği alınmadı.';
    }
  }

  function renderAll() {
    applyTheme();
    renderStorageBanner();
    renderHeader();
    renderPairs();
    renderCalendar();
    renderCare();
    renderBackup();
  }

  // Google E-Tablo Ağ İstekleri
  function buildSheetGetUrl(url, key) {
    const sep = url.includes('?') ? '&' : '?';
    return `${url}${sep}key=${encodeURIComponent(key || '')}&t=${Date.now()}`;
  }

  async function fetchCloudState(url, key) {
    const resp = await fetch(buildSheetGetUrl(url, key), { method: 'GET', cache: 'no-store' });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = await resp.json();
    if (!data || !data.ok) {
      throw new Error((data && data.error) || 'Google E-Tablo yanıt vermedi.');
    }
    return data;
  }

  async function pushToSheet(silent = false) {
    if (!sheetConfig.url) return false;
    syncStateStatus = 'syncing';
    syncLastError = '';
    renderCloudStatus();

    try {
      const payload = {
        key: sheetConfig.key || '',
        state: {
          version: state.version,
          isSample: Boolean(state.isSample),
          updatedAt: state.updatedAt || new Date().toISOString(),
          settings: state.settings,
          pairs: state.pairs,
          routines: state.routines,
          careLogs: state.careLogs
        }
      };
      const resp = await fetch(sheetConfig.url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload)
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();
      if (!data || !data.ok) {
        throw new Error((data && data.error) || 'Buluta yazılamadı.');
      }
      sheetConfig.lastSyncAt = new Date().toISOString();
      sheetConfig.lastCloudUpdatedAt = data.updatedAt || payload.state.updatedAt;
      sheetConfig.pendingPush = false;
      saveSheetConfig();
      syncStateStatus = 'ok';
      renderCloudStatus();
      if (!silent) showToast('Veriler Google E-Tabloya gönderildi.');
      return true;
    } catch (err) {
      syncStateStatus = 'error';
      syncLastError = err && err.message ? err.message : 'Ağ hatası';
      renderCloudStatus();
      if (!silent) showToast(`Buluta gönderilemedi: ${syncLastError}`);
      return false;
    }
  }

  async function pullFromSheet(silent = false) {
    if (!sheetConfig.url) return false;
    syncStateStatus = 'syncing';
    syncLastError = '';
    renderCloudStatus();

    try {
      const data = await fetchCloudState(sheetConfig.url, sheetConfig.key);
      sheetConfig.lastSyncAt = new Date().toISOString();

      if (data.empty || !data.state) {
        saveSheetConfig();
        syncStateStatus = 'ok';
        renderCloudStatus();
        if (!silent) showToast('Google E-Tablo henüz boş.');
        return true;
      }

      const cloudUpdatedAt = data.updatedAt || data.state.updatedAt || '';
      const shouldApply = !silent || (!sheetConfig.pendingPush && cloudUpdatedAt && cloudUpdatedAt !== sheetConfig.lastCloudUpdatedAt);

      if (shouldApply) {
        const currentTheme = state.settings.theme;
        state = normalizeState(data.state);
        if (!state.settings.theme) state.settings.theme = currentTheme;
        state.isSample = false;
        saveState(state, { markDirty: false });
        sheetConfig.lastCloudUpdatedAt = cloudUpdatedAt;
        sheetConfig.pendingPush = false;
        saveSheetConfig();
        syncStateStatus = 'ok';
        renderAll();
        if (!silent) showToast(`Google E-Tablodan güncellendi (${state.pairs.length} çift).`);
      } else {
        saveSheetConfig();
        syncStateStatus = 'ok';
        renderCloudStatus();
      }
      return true;
    } catch (err) {
      syncStateStatus = 'error';
      syncLastError = err && err.message ? err.message : 'Ağ hatası';
      renderCloudStatus();
      if (!silent) showToast(`Buluttan çekilemedi: ${syncLastError}`);
      return false;
    }
  }

  function scheduleAutoPush() {
    clearTimeout(autoPushTimer);
    renderCloudStatus();
    autoPushTimer = setTimeout(() => {
      if (sheetConfig.url && sheetConfig.autoSync && sheetConfig.pendingPush) {
        pushToSheet(true);
      }
    }, 1200);
  }

  // Sekme Değişimi
  function switchTab(tabName) {
    activeTab = tabName;
    document.querySelectorAll('.tab-panel').forEach((panel) => {
      panel.classList.toggle('active', panel.id === `tab-${tabName}`);
    });
    document.querySelectorAll('.nav-item').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === tabName);
    });
    el.addPairFab.classList.toggle('hidden', tabName !== 'pairs');
  }

  // Modal Aç / Kapat Yardımcıları
  function openPairSheet(pair = null) {
    el.pairForm.reset();
    if (pair) {
      el.pairSheetTitle.textContent = 'Çifti Düzenle';
      el.pairIdInput.value = pair.id;
      el.pairNameInput.value = pair.name;
      el.pairCageInput.value = pair.cage;
      el.pairSpeciesInput.value = pair.speciesType;
      el.pairStatusInput.value = pair.status;
      el.pairMutationInput.value = pair.mutation;
      el.maleRingInput.value = pair.maleRing;
      el.femaleRingInput.value = pair.femaleRing;
      el.matingDateInput.value = pair.matingDate;
      el.incubationDateInput.value = pair.incubationStartDate;
      el.eggCountInput.value = pair.eggCount || '';
      el.fertileCountInput.value = pair.fertileCount || '';
      el.chickCountInput.value = pair.chickCount || '';
      el.pairNotesInput.value = pair.notes;
      el.deletePairBtn.classList.remove('hidden');
    } else {
      el.pairSheetTitle.textContent = 'Yeni Çift Ekle';
      el.pairIdInput.value = '';
      el.deletePairBtn.classList.add('hidden');
    }
    el.pairSheetBackdrop.classList.remove('hidden');
    el.pairNameInput.focus();
  }

  function closePairSheet() {
    el.pairSheetBackdrop.classList.add('hidden');
  }

  function openConfirm(title, message, onConfirm) {
    el.confirmTitle.textContent = title;
    el.confirmMessage.textContent = message;
    confirmCallback = onConfirm;
    el.confirmSheetBackdrop.classList.remove('hidden');
  }

  function closeConfirm() {
    el.confirmSheetBackdrop.classList.add('hidden');
    confirmCallback = null;
  }

  // Olay Dinleyicileri
  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  document.addEventListener('click', (e) => {
    const navTrigger = e.target.closest('[data-nav]');
    if (navTrigger) {
      switchTab(navTrigger.dataset.nav);
      return;
    }

    const editBtn = e.target.closest('[data-edit-pair]');
    if (editBtn) {
      const found = state.pairs.find((p) => p.id === editBtn.dataset.editPair);
      if (found) openPairSheet(found);
      return;
    }

    const actionBtn = e.target.closest('[data-action]');
    if (actionBtn) {
      const act = actionBtn.dataset.action;
      if (act === 'add-pair') openPairSheet();
      if (act === 'clear-filters') {
        statusFilter = 'all';
        searchQuery = '';
        el.pairSearchInput.value = '';
        el.clearSearchBtn.classList.add('hidden');
        document.querySelectorAll('#statusFilterChips .chip').forEach((c) => {
          c.classList.toggle('active', c.dataset.filter === 'all');
        });
        renderPairs();
      }
      return;
    }

    const deleteRoutineBtn = e.target.closest('[data-delete-routine]');
    if (deleteRoutineBtn) {
      e.stopPropagation();
      const rid = deleteRoutineBtn.dataset.deleteRoutine;
      const target = state.routines.find((r) => r.id === rid);
      if (!target) return;
      openConfirm('Rutini Sil', `"${target.title}" rutinini kaldırmak istiyor musunuz?`, () => {
        state.routines = state.routines.filter((r) => r.id !== rid);
        saveState(state, { markDirty: true });
        renderAll();
        showToast('Bakım rutini silindi.');
      });
      return;
    }

    const routineCard = e.target.closest('[data-toggle-routine]');
    if (routineCard) {
      toggleRoutineForDate(routineCard.dataset.toggleRoutine);
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      const routineCard = e.target.closest('[data-toggle-routine]');
      if (routineCard) {
        e.preventDefault();
        toggleRoutineForDate(routineCard.dataset.toggleRoutine);
      }
    }
  });

  function toggleRoutineForDate(routineId) {
    const current = state.careLogs[selectedCareDate] || [];
    if (current.includes(routineId)) {
      state.careLogs[selectedCareDate] = current.filter((id) => id !== routineId);
    } else {
      state.careLogs[selectedCareDate] = [...current, routineId];
    }
    saveState(state, { markDirty: true });
    renderCare();
    renderBackup();
  }

  document.addEventListener('change', (e) => {
    const statusSelect = e.target.closest('[data-pair-status]');
    if (statusSelect) {
      const pair = state.pairs.find((p) => p.id === statusSelect.dataset.pairStatus);
      if (pair) {
        pair.status = statusSelect.value;
        pair.updatedAt = new Date().toISOString();
        saveState(state, { markDirty: true });
        renderAll();
        showToast(`${pair.name} durumu "${STATUS_LABELS[pair.status]}" olarak güncellendi.`);
      }
    }
  });

  // Arama & Filtreler
  el.pairSearchInput.addEventListener('input', (e) => {
    searchQuery = e.target.value;
    el.clearSearchBtn.classList.toggle('hidden', !searchQuery);
    renderPairs();
  });

  el.clearSearchBtn.addEventListener('click', () => {
    searchQuery = '';
    el.pairSearchInput.value = '';
    el.clearSearchBtn.classList.add('hidden');
    renderPairs();
  });

  el.statusFilterChips.addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    statusFilter = chip.dataset.filter;
    el.statusFilterChips.querySelectorAll('.chip').forEach((c) => {
      c.classList.toggle('active', c === chip);
    });
    renderPairs();
  });

  // Tema Değişimi
  el.themeToggleBtn.addEventListener('click', () => {
    state.settings.theme = state.settings.theme === 'dark' ? 'light' : 'dark';
    saveState(state);
    applyTheme();
  });

  // Çift Formu
  el.addPairFab.addEventListener('click', () => openPairSheet());
  el.closePairSheetBtn.addEventListener('click', closePairSheet);
  el.pairSheetBackdrop.addEventListener('click', (e) => {
    if (e.target === el.pairSheetBackdrop) closePairSheet();
  });

  el.pairForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const id = el.pairIdInput.value.trim();
    const name = el.pairNameInput.value.trim();
    const cage = el.pairCageInput.value.trim();
    if (!name || !cage) return;

    const payload = {
      id: id || uid('pair'),
      name,
      cage,
      speciesType: el.pairSpeciesInput.value,
      status: el.pairStatusInput.value,
      mutation: el.pairMutationInput.value.trim(),
      maleRing: el.maleRingInput.value.trim(),
      femaleRing: el.femaleRingInput.value.trim(),
      matingDate: el.matingDateInput.value,
      incubationStartDate: el.incubationDateInput.value,
      eggCount: Math.max(0, Number(el.eggCountInput.value) || 0),
      fertileCount: Math.max(0, Number(el.fertileCountInput.value) || 0),
      chickCount: Math.max(0, Number(el.chickCountInput.value) || 0),
      notes: el.pairNotesInput.value.trim(),
      updatedAt: new Date().toISOString()
    };

    if (id) {
      state.pairs = state.pairs.map((p) => (p.id === id ? payload : p));
      showToast('Çift bilgileri güncellendi.');
    } else {
      state.pairs.unshift(payload);
      showToast('Yeni çift eklendi.');
    }

    saveState(state, { markDirty: true });
    closePairSheet();
    renderAll();
  });

  el.deletePairBtn.addEventListener('click', () => {
    const id = el.pairIdInput.value.trim();
    const pair = state.pairs.find((p) => p.id === id);
    if (!pair) return;
    openConfirm('Çifti Sil', `"${pair.name}" kaydını kalıcı olarak silmek istiyor musunuz?`, () => {
      state.pairs = state.pairs.filter((p) => p.id !== id);
      saveState(state, { markDirty: true });
      closePairSheet();
      renderAll();
      showToast('Çift silindi.');
    });
  });

  // Bakım Tarih Gezinimi & Özel Rutin
  el.prevDayBtn.addEventListener('click', () => {
    selectedCareDate = addDaysIso(selectedCareDate, -1);
    renderCare();
  });

  el.nextDayBtn.addEventListener('click', () => {
    selectedCareDate = addDaysIso(selectedCareDate, 1);
    renderCare();
  });

  el.jumpTodayBtn.addEventListener('click', () => {
    selectedCareDate = todayIso();
    renderCare();
  });

  el.openAddRoutineBtn.addEventListener('click', () => {
    el.routineForm.reset();
    el.routineSheetBackdrop.classList.remove('hidden');
    el.routineTitleInput.focus();
  });

  el.closeRoutineSheetBtn.addEventListener('click', () => {
    el.routineSheetBackdrop.classList.add('hidden');
  });

  el.routineSheetBackdrop.addEventListener('click', (e) => {
    if (e.target === el.routineSheetBackdrop) el.routineSheetBackdrop.classList.add('hidden');
  });

  el.routineForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const title = el.routineTitleInput.value.trim();
    if (!title) return;
    state.routines.push({
      id: uid('rut'),
      title,
      category: el.routineCategoryInput.value,
      frequency: el.routineFreqInput.value.trim() || 'İhtiyaca göre',
      isDefault: false
    });
    saveState(state, { markDirty: true });
    el.routineSheetBackdrop.classList.add('hidden');
    renderCare();
    renderBackup();
    showToast('Özel bakım rutini eklendi.');
  });

  // JSON Dışa Aktar / İçe Aktar
  function getExportPayload() {
    state.settings.lastBackupAt = new Date().toISOString();
    saveState(state);
    renderBackup();
    return JSON.stringify(state, null, 2);
  }

  el.exportJsonFileBtn.addEventListener('click', () => {
    try {
      const jsonStr = getExportPayload();
      const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `saka-kanarya-yedek-${todayIso()}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast('JSON yedeği indirildi.');
    } catch (_) {
      showToast('Dosya indirme engellendi; "Panoya Kopyala" butonunu kullanın.');
    }
  });

  el.copyJsonBtn.addEventListener('click', async () => {
    const jsonStr = getExportPayload();
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(jsonStr);
        showToast('JSON yedeği panoya kopyalandı.');
        return;
      }
    } catch (_) {
      // Yedek kopyalama yöntemine geç
    }
    const ta = document.createElement('textarea');
    ta.value = jsonStr;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    try {
      document.execCommand('copy');
      showToast('JSON yedeği panoya kopyalandı.');
    } catch (_) {
      showToast('Kopyalama desteklenmedi. JSON Dosyası İndir seçeneğini deneyin.');
    }
    document.body.removeChild(ta);
  });

  function importJsonString(jsonText) {
    try {
      const parsed = JSON.parse(jsonText);
      if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.pairs)) {
        showToast('Geçersiz yedek formatı: "pairs" listesi bulunamadı.');
        return false;
      }
      state = normalizeState(parsed);
      saveState(state, { markDirty: true });
      renderAll();
      showToast(`Yedek geri yüklendi (${state.pairs.length} çift).`);
      return true;
    } catch (_) {
      showToast('JSON okunamadı. Lütfen geçerli bir yedek seçin.');
      return false;
    }
  }

  el.importJsonFileInput.addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      importJsonString(String(reader.result || ''));
      el.importJsonFileInput.value = '';
    };
    reader.readAsText(file, 'utf-8');
  });

  el.openPasteImportBtn.addEventListener('click', () => {
    el.pasteJsonTextarea.value = '';
    el.pasteImportBackdrop.classList.remove('hidden');
    el.pasteJsonTextarea.focus();
  });

  el.closePasteImportBtn.addEventListener('click', () => {
    el.pasteImportBackdrop.classList.add('hidden');
  });

  el.pasteImportBackdrop.addEventListener('click', (e) => {
    if (e.target === el.pasteImportBackdrop) el.pasteImportBackdrop.classList.add('hidden');
  });

  el.pasteImportForm.addEventListener('submit', (e) => {
    e.preventDefault();
    if (importJsonString(el.pasteJsonTextarea.value.trim())) {
      el.pasteImportBackdrop.classList.add('hidden');
    }
  });

  // Örnek Veri & Sıfırlama
  el.loadSampleDataBtn.addEventListener('click', () => {
    openConfirm('Örnek Verileri Yükle', 'Mevcut kayıtların yerine örnek Saka, Kanarya ve Melez çift verileri yüklensin mi?', () => {
      const currentTheme = state.settings.theme;
      state = buildSampleData();
      state.settings.theme = currentTheme;
      saveState(state);
      renderAll();
      showToast('Örnek veriler yüklendi.');
    });
  });

  el.resetAllDataBtn.addEventListener('click', () => {
    openConfirm('Tüm Verileri Sıfırla', 'Tüm çiftleriniz ve bakım geçmişiniz silinecek. Devam etmeden önce JSON yedeği aldığınızdan emin olun.', () => {
      state = {
        version: 1,
        isSample: false,
        updatedAt: new Date().toISOString(),
        settings: { theme: state.settings.theme, lastBackupAt: null },
        pairs: [],
        routines: DEFAULT_ROUTINES.map((r) => ({ ...r })),
        careLogs: {}
      };
      saveState(state, { markDirty: true });
      renderAll();
      showToast('Tüm veriler temizlendi.');
    });
  });

  // Google E-Tablo Form & Aksiyon Dinleyicileri
  el.headerSyncBtn.addEventListener('click', () => {
    if (!sheetConfig.url) {
      switchTab('backup');
      return;
    }
    if (sheetConfig.pendingPush) {
      pushToSheet(false);
    } else {
      pullFromSheet(false);
    }
  });

  el.sheetSyncForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const url = el.sheetUrlInput.value.trim();
    const key = el.sheetKeyInput.value.trim();
    const autoSync = el.autoSyncCheckbox.checked;

    if (!url || !url.startsWith('https://')) {
      showToast('Lütfen geçerli bir https:// Apps Script adresi girin.');
      return;
    }

    sheetConfig.url = url;
    sheetConfig.key = key;
    sheetConfig.autoSync = autoSync;
    saveSheetConfig();

    syncStateStatus = 'syncing';
    syncLastError = '';
    renderCloudStatus();

    try {
      const data = await fetchCloudState(url, key);
      if (data.empty || !data.state) {
        await pushToSheet(false);
      } else if (state.isSample || state.pairs.length === 0) {
        state = normalizeState(data.state);
        state.isSample = false;
        saveState(state, { markDirty: false });
        sheetConfig.lastSyncAt = new Date().toISOString();
        sheetConfig.lastCloudUpdatedAt = data.updatedAt || data.state.updatedAt || '';
        sheetConfig.pendingPush = false;
        saveSheetConfig();
        syncStateStatus = 'ok';
        renderAll();
        showToast(`Google E-Tablodaki veriler indirildi (${state.pairs.length} çift).`);
      } else {
        pendingCloudState = data;
        syncStateStatus = 'ok';
        renderCloudStatus();
        el.syncChoiceBackdrop.classList.remove('hidden');
      }
    } catch (err) {
      syncStateStatus = 'error';
      syncLastError = err && err.message ? err.message : 'Bağlantı başarısız';
      renderCloudStatus();
      showToast(`Bağlantı hatası: ${syncLastError}`);
    }
  });

  el.autoSyncCheckbox.addEventListener('change', () => {
    sheetConfig.autoSync = el.autoSyncCheckbox.checked;
    saveSheetConfig();
  });

  el.pushSheetBtn.addEventListener('click', () => pushToSheet(false));
  el.pullSheetBtn.addEventListener('click', () => pullFromSheet(false));

  el.disconnectSheetBtn.addEventListener('click', () => {
    openConfirm('Google E-Tablo Bağlantısını Kes', 'Bu cihazdaki Google E-Tablo eşitlemesi durdurulsun mu? Mevcut kayıtlarınız cihazda kalır.', () => {
      sheetConfig.url = '';
      sheetConfig.lastSyncAt = null;
      sheetConfig.lastCloudUpdatedAt = null;
      sheetConfig.pendingPush = false;
      syncStateStatus = 'idle';
      syncLastError = '';
      saveSheetConfig();
      renderBackup();
      showToast('Google E-Tablo bağlantısı kaldırıldı.');
    });
  });

  function closeSyncChoice() {
    el.syncChoiceBackdrop.classList.add('hidden');
    pendingCloudState = null;
  }

  el.closeSyncChoiceBtn.addEventListener('click', closeSyncChoice);
  el.syncChoiceBackdrop.addEventListener('click', (e) => {
    if (e.target === el.syncChoiceBackdrop) closeSyncChoice();
  });

  el.syncUseCloudBtn.addEventListener('click', () => {
    if (pendingCloudState && pendingCloudState.state) {
      state = normalizeState(pendingCloudState.state);
      state.isSample = false;
      saveState(state, { markDirty: false });
      sheetConfig.lastSyncAt = new Date().toISOString();
      sheetConfig.lastCloudUpdatedAt = pendingCloudState.updatedAt || pendingCloudState.state.updatedAt || '';
      sheetConfig.pendingPush = false;
      saveSheetConfig();
      syncStateStatus = 'ok';
      renderAll();
      showToast(`Buluttaki veriler indirildi (${state.pairs.length} çift).`);
    }
    closeSyncChoice();
  });

  el.syncUseLocalBtn.addEventListener('click', async () => {
    closeSyncChoice();
    await pushToSheet(false);
  });

  window.addEventListener('online', () => {
    if (sheetConfig.url && sheetConfig.autoSync && sheetConfig.pendingPush) {
      pushToSheet(true);
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && sheetConfig.url && sheetConfig.autoSync) {
      if (sheetConfig.pendingPush) {
        pushToSheet(true);
      } else {
        pullFromSheet(true);
      }
    }
  });

  // Onay Penceresi
  el.confirmCancelXBtn.addEventListener('click', closeConfirm);
  el.confirmCancelBtn.addEventListener('click', closeConfirm);
  el.confirmSheetBackdrop.addEventListener('click', (e) => {
    if (e.target === el.confirmSheetBackdrop) closeConfirm();
  });
  el.confirmOkBtn.addEventListener('click', () => {
    const cb = confirmCallback;
    closeConfirm();
    if (typeof cb === 'function') cb();
  });

  // Service Worker Kaydı (Yalnızca HTTP/HTTPS standart web ortamında)
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then((reg) => {
        if (reg && typeof reg.update === 'function') reg.update().catch(() => {});
      }).catch(() => {});
    });
  }

  // İlk Çizim ve Açılış Eşitlemesi
  renderAll();
  if (sheetConfig.url && sheetConfig.autoSync) {
    if (sheetConfig.pendingPush) {
      pushToSheet(true);
    } else {
      pullFromSheet(true);
    }
  }
})();
