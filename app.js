(() => {
  'use strict';

  /* ------------------------------------------------------------------
   * Saka & Kanarya Üretim Pro — v3
   * - Bölümler (Kanarya / Saka / Topaz / Satinet)
   * - Kuluçka turları: yatış + çıkış tarihi, yavru yaşı, bilezik kayıtları
   * - 30 günlük üretim öncesi kür programı
   * - Kayıt bazlı birleştirmeli Google E-Tablo eşitlemesi + canlı durum
   * ------------------------------------------------------------------ */

  const STORAGE_KEY = 'saka_kanarya_uretim_pro_v1';
  const SHEET_CONFIG_KEY = 'saka_kanarya_sheet_config_v1';
  const PREFS_KEY = 'saka_kanarya_prefs_v1';
  const DATA_VERSION = 3;

  // Takvim süreleri (gün). Ayarlar'dan değiştirilebilir; bunlar yalnızca başlangıç değerleri.
  const RULE_DEFS = [
    { key: 'incubationDays', label: 'Kuluçka süresi', hint: 'Yatıştan çıkışa', def: 13, min: 10, max: 20 },
    { key: 'candlingDay', label: 'Döl kontrolü', hint: 'Yatıştan sonra', def: 6, min: 3, max: 10 },
    { key: 'ringingAge', label: 'Bilezik takma', hint: 'Yavru kaç günlükken', def: 6, min: 3, max: 15 },
    { key: 'weaningAge', label: 'Yeme düşme / yavru ayırma', hint: 'Yavru kaç günlükken', def: 30, min: 20, max: 60 }
  ];
  const KUR_DAYS = 30;
  const AGENDA_HORIZON = 60;
  const TOMBSTONE_DAYS = 180;
  const POLL_MS = 60000;        // Diğer cihazdaki değişiklikleri denetleme aralığı
  const RETRY_MS = [15000, 45000, 120000];

  const TR_MONTHS = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
  const TR_DAYS = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];

  const STATUS_LABELS = { kur: 'Kür', hazirlik: 'Hazırlık', kulucka: 'Kuluçka', yavru: 'Yavru' };
  const STATUS_ORDER = ['kur', 'hazirlik', 'kulucka', 'yavru'];

  const SPECIES_LABELS = { kanarya: 'Kanarya', saka: 'Saka', topaz: 'Topaz', satinet: 'Satinet' };
  const SPECIES_ORDER = ['kanarya', 'saka', 'topaz', 'satinet'];

  const TAB_TITLES = { today: 'Bugün', pairs: 'Çiftler', care: 'Bakım', cages: 'Kafesler', kasa: 'Kasa', settings: 'Ayarlar' };

  const EXPENSE_CATS = ['Yem', 'Vitamin / İlaç', 'Kafes / Malzeme', 'Bilezik', 'Veteriner', 'Kuş alımı', 'Diğer'];
  const INCOME_CATS = ['Damızlık kuş satışı', 'Malzeme satışı', 'Diğer'];
  const ENTRY_TYPES = { sale: 'Yavru satışı', income: 'Diğer gelir', expense: 'Gider' };
  const TR_MONTHS_LONG = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];

  const DEFAULT_ROUTINES = [
    { id: 'mama', title: 'Yumurta / Kuru Mama', category: 'Beslenme', frequency: 'Günlük (yavru varsa 2×)', isDefault: true },
    { id: 'vitamin', title: 'Multivitamin / E-Selenyum', category: 'Takviye', frequency: 'Haftada 2 gün', isDefault: true },
    { id: 'probiyotik', title: 'Probiyotik & Sindirim', category: 'Takviye', frequency: 'Haftada 2 gün', isDefault: true },
    { id: 'banyo', title: 'Banyoluk Takviyesi', category: 'Hijyen', frequency: 'Haftada 2-3 gün', isDefault: true },
    { id: 'temizlik', title: 'Kafes & Tava Temizliği', category: 'Hijyen', frequency: 'Haftada 2 gün', isDefault: true },
    { id: 'su_yem', title: 'Taze Su & Tohum Kontrolü', category: 'Günlük', frequency: 'Her gün', isDefault: true }
  ];

  const KUR_SUGGESTIONS = ['Multivitamin', 'E-Selenyum', 'Kalsiyum', 'Probiyotik', 'Karaciğer koruyucu', 'Elma sirkesi', 'Yumurta maması', 'Yalnızca temiz su'];

  /* ---------------------------- Yardımcılar ---------------------------- */

  const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

  function nowIso() {
    return new Date().toISOString();
  }

  function toIsoDate(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function todayIso() {
    return toIsoDate(new Date());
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
    return `${dt.getDate()} ${TR_MONTHS[dt.getMonth()]} ${dt.getFullYear()}, ${TR_DAYS[dt.getDay()]}`;
  }

  function formatClock(iso) {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return '';
    return `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
  }

  function formatDateTime(iso) {
    const dt = new Date(iso);
    return Number.isNaN(dt.getTime()) ? String(iso || '') : dt.toLocaleString('tr-TR');
  }

  function uid(prefix = 'id') {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function clampCount(v) {
    const n = Math.floor(Number(v) || 0);
    return Math.min(99, Math.max(0, n));
  }

  function cleanDate(v) {
    return typeof v === 'string' && DATE_RE.test(v) ? v : '';
  }

  function cleanStr(v, max) {
    return String(v ?? '').slice(0, max);
  }

  function pct(part, whole) {
    if (!whole) return null;
    return Math.round((part / whole) * 100);
  }

  function pctText(part, whole) {
    const v = pct(part, whole);
    return v === null ? '–' : `%${v}`;
  }

  function formatDaysLeft(days) {
    if (days === 0) return 'Bugün';
    if (days === 1) return 'Yarın';
    if (days > 1) return `${days} gün kaldı`;
    return `${Math.abs(days)} gün geçti`;
  }

  /* --------------------------- Veri Modeli ---------------------------- */

  function normalizeChick(c) {
    return { id: String(c.id || uid('yv')), ring: cleanStr(c.ring, 32).trim() };
  }

  function normalizeClutch(c, fallbackId) {
    let egg = clampCount(c.eggCount);
    let fertile = clampCount(c.fertileCount);
    let chick = clampCount(c.chickCount);
    const chicks = Array.isArray(c.chicks)
      ? c.chicks.filter((x) => x && typeof x === 'object').map(normalizeChick)
      : [];
    // Tutarlılık: bilezikli yavru ≤ yavru ≤ dolu ≤ yumurta
    chick = Math.max(chick, chicks.length);
    fertile = Math.max(fertile, chick);
    egg = Math.max(egg, fertile);
    return {
      id: String(c.id || fallbackId || uid('tur')),
      matingDate: cleanDate(c.matingDate),          // yalnızca eski kayıtlar için saklanır
      incubationStartDate: cleanDate(c.incubationStartDate),
      hatchDate: cleanDate(c.hatchDate),
      eggCount: egg,
      fertileCount: fertile,
      chickCount: chick,
      chicks,
      note: cleanStr(c.note, 240),
      ringed: Boolean(c.ringed),          // kullanıcının işaretlediği "bilezik takıldı"
      closed: Boolean(c.closed)
    };
  }

  function normalizePair(p, fallbackTs) {
    const id = String(p.id || uid('pair'));
    const updatedAt = typeof p.updatedAt === 'string' && p.updatedAt ? p.updatedAt : fallbackTs;
    let clutches;
    if (Array.isArray(p.clutches)) {
      clutches = p.clutches
        .filter((c) => c && typeof c === 'object')
        .map((c, i) => normalizeClutch(c, `tur_${id}_${i + 1}`));
    } else {
      // v1 kaydı: tarih ve sayılar doğrudan çiftin üzerindeydi → ilk tura taşı
      const hasData = p.matingDate || p.incubationStartDate ||
        Number(p.eggCount) > 0 || Number(p.fertileCount) > 0 || Number(p.chickCount) > 0;
      clutches = hasData ? [normalizeClutch({
        id: `tur_${id}_1`,
        matingDate: p.matingDate,
        incubationStartDate: p.incubationStartDate,
        eggCount: p.eggCount,
        fertileCount: p.fertileCount,
        chickCount: p.chickCount
      })] : [];
    }
    // Eski "Dinlenme" durumu artık "Kür"
    const status = p.status === 'dinlenme' ? 'kur' : (STATUS_LABELS[p.status] ? p.status : 'hazirlik');
    return {
      id,
      name: cleanStr(p.name || 'İsimsiz Çift', 48),
      cage: cleanStr(p.cage || '-', 32),
      // Kaldırılan "Melez" bölümündeki eski çiftler Kanarya bölümüne alınır
      speciesType: SPECIES_LABELS[p.speciesType] ? p.speciesType : 'kanarya',
      mutation: cleanStr(p.mutation, 50),
      maleRing: cleanStr(p.maleRing, 32),
      femaleRing: cleanStr(p.femaleRing, 32),
      status,
      kurStart: cleanDate(p.kurStart),
      notes: cleanStr(p.notes, 240),
      clutches,
      createdAt: typeof p.createdAt === 'string' && p.createdAt ? p.createdAt : updatedAt,
      updatedAt,
      deleted: Boolean(p.deleted)
    };
  }

  function normalizeRoutine(r) {
    return {
      id: String(r.id),
      title: cleanStr(r.title, 48),
      category: cleanStr(r.category || 'Günlük', 24),
      frequency: cleanStr(r.frequency || 'Günlük', 32),
      isDefault: Boolean(r.isDefault),
      updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : '',
      deleted: Boolean(r.deleted)
    };
  }

  function normalizeRules(r) {
    const out = { updatedAt: r && typeof r.updatedAt === 'string' ? r.updatedAt : '' };
    RULE_DEFS.forEach((d) => {
      const n = Math.round(Number(r && r[d.key]));
      out[d.key] = Number.isFinite(n) && n >= d.min && n <= d.max ? n : d.def;
    });
    return out;
  }

  // Kasa kaydı: yavru satışı, diğer gelir ya da gider
  function normalizeEntry(e, fallbackTs) {
    const type = ENTRY_TYPES[e.type] ? e.type : 'expense';
    const amount = Math.round(Math.max(0, Number(e.amount) || 0) * 100) / 100;
    const updatedAt = typeof e.updatedAt === 'string' && e.updatedAt ? e.updatedAt : fallbackTs;
    const chickIds = Array.isArray(e.chickIds) ? e.chickIds.map(String) : [];
    const unringed = clampCount(e.unringed);
    return {
      id: String(e.id || uid('kasa')),
      type,
      date: cleanDate(e.date) || todayIso(),
      amount,
      category: cleanStr(e.category, 40),
      desc: cleanStr(e.desc, 120),
      buyer: cleanStr(e.buyer, 60),
      note: cleanStr(e.note, 160),
      // Yalnızca satışlarda: hangi turdan, hangi yavrular
      pairId: type === 'sale' ? String(e.pairId || '') : '',
      clutchId: type === 'sale' ? String(e.clutchId || '') : '',
      chickIds: type === 'sale' ? chickIds : [],
      unringed: type === 'sale' ? unringed : 0,
      count: type === 'sale' ? Math.max(1, chickIds.length + unringed) : 0,
      unitPrice: type === 'sale' ? Math.max(0, Number(e.unitPrice) || 0) : 0,
      // Çift sonradan silinse de kayıt okunabilsin diye o anki bilgiler
      pairName: cleanStr(e.pairName, 48),
      cage: cleanStr(e.cage, 32),
      species: SPECIES_LABELS[e.species] ? e.species : '',
      rings: Array.isArray(e.rings) ? e.rings.map((r) => cleanStr(r, 32)) : [],
      createdAt: typeof e.createdAt === 'string' && e.createdAt ? e.createdAt : updatedAt,
      updatedAt,
      deleted: Boolean(e.deleted)
    };
  }

  function normalizeKurPlan(k) {
    const src = k && Array.isArray(k.days) ? k.days : [];
    return {
      days: Array.from({ length: KUR_DAYS }, (_, i) => cleanStr(src[i], 60)),
      updatedAt: k && typeof k.updatedAt === 'string' ? k.updatedAt : ''
    };
  }

  function isExpiredTombstone(rec) {
    if (!rec.deleted || !rec.updatedAt) return false;
    const t = new Date(rec.updatedAt).getTime();
    if (Number.isNaN(t)) return false;
    return Date.now() - t > TOMBSTONE_DAYS * 86400000;
  }

  function emptyState() {
    return {
      version: DATA_VERSION,
      isSample: false,
      epoch: '',
      updatedAt: nowIso(),
      pairs: [],
      routines: DEFAULT_ROUTINES.map((r) => normalizeRoutine(r)),
      careLogs: {},
      kurPlan: normalizeKurPlan(null),
      rules: normalizeRules(null),
      ledger: []
    };
  }

  function normalizeState(raw) {
    const base = emptyState();
    if (!raw || typeof raw !== 'object') return base;

    base.isSample = Boolean(raw.isSample);
    base.epoch = typeof raw.epoch === 'string' ? raw.epoch : '';
    if (typeof raw.updatedAt === 'string' && raw.updatedAt) base.updatedAt = raw.updatedAt;
    const fallbackTs = base.updatedAt;

    if (Array.isArray(raw.pairs)) {
      base.pairs = raw.pairs
        .filter((p) => p && typeof p === 'object')
        .map((p) => normalizePair(p, fallbackTs))
        .filter((p) => !isExpiredTombstone(p));
    }

    if (Array.isArray(raw.routines) && raw.routines.length > 0) {
      // Silinmiş varsayılan bakımların işareti süresiz saklanır ki yeniden eklenmesin
      const list = raw.routines
        .filter((r) => r && r.id && r.title)
        .map(normalizeRoutine)
        .filter((r) => r.isDefault || !isExpiredTombstone(r));
      DEFAULT_ROUTINES.forEach((d) => {
        if (!list.some((r) => r.id === d.id)) list.push(normalizeRoutine(d));
      });
      base.routines = list;
    }

    if (raw.careLogs && typeof raw.careLogs === 'object' && !Array.isArray(raw.careLogs)) {
      Object.entries(raw.careLogs).forEach(([dateKey, items]) => {
        if (!DATE_RE.test(dateKey) || !items) return;
        const day = {};
        if (Array.isArray(items)) {
          items.forEach((id) => { day[String(id)] = { d: 1, t: fallbackTs }; });   // v1 biçimi
        } else if (typeof items === 'object') {
          Object.entries(items).forEach(([id, v]) => {
            if (v && typeof v === 'object') {
              day[id] = { d: v.d ? 1 : 0, t: typeof v.t === 'string' ? v.t : fallbackTs };
            }
          });
        }
        if (Object.keys(day).length) base.careLogs[dateKey] = day;
      });
    }

    base.kurPlan = normalizeKurPlan(raw.kurPlan);
    base.rules = normalizeRules(raw.rules);
    if (Array.isArray(raw.ledger)) {
      base.ledger = raw.ledger
        .filter((e) => e && typeof e === 'object')
        .map((e) => normalizeEntry(e, fallbackTs))
        .filter((e) => !isExpiredTombstone(e));
    }
    return base;
  }

  function buildSampleData() {
    const today = todayIso();
    const ts = nowIso();
    const s = emptyState();
    s.isSample = true;
    s.pairs = [
      normalizePair({
        id: uid('pair'), name: 'Çift 01 - Mozaik', cage: 'Kafes 1', speciesType: 'kanarya',
        mutation: 'Kırmızı Mozaik', maleRing: 'TR-2025-0104', femaleRing: 'TR-2024-0882', status: 'kulucka',
        clutches: [{ incubationStartDate: addDaysIso(today, -11), eggCount: 4, fertileCount: 4 }]
      }, ts),
      normalizePair({
        id: uid('pair'), name: 'Çift 02 - Agat', cage: 'Kafes 2', speciesType: 'kanarya',
        mutation: 'Agat Sarı', maleRing: 'TR-2025-0220', femaleRing: 'TR-2025-0231', status: 'kur',
        kurStart: addDaysIso(today, -4)
      }, ts),
      normalizePair({
        id: uid('pair'), name: 'Çift 03 - Majör', cage: 'Kafes 3', speciesType: 'saka',
        mutation: 'Majör', maleRing: 'TR-2024-4410', femaleRing: 'TR-2025-4419', status: 'yavru',
        clutches: [
          { incubationStartDate: addDaysIso(today, -84), hatchDate: addDaysIso(today, -71), eggCount: 4, fertileCount: 3, chickCount: 3, closed: true,
            chicks: [{ ring: 'TR-2026-0011' }, { ring: 'TR-2026-0012' }, { ring: 'TR-2026-0013' }] },
          { incubationStartDate: addDaysIso(today, -18), hatchDate: addDaysIso(today, -5), eggCount: 5, fertileCount: 4, chickCount: 4 }
        ]
      }, ts),
      normalizePair({
        id: uid('pair'), name: 'Çift 04 - Topaz', cage: 'Kafes 5', speciesType: 'topaz',
        mutation: 'Topaz Sarı', maleRing: 'TR-2025-0712', femaleRing: 'TR-2025-0309', status: 'hazirlik'
      }, ts)
    ];
    s.careLogs = {
      [addDaysIso(today, -2)]: { mama: { d: 1, t: ts }, su_yem: { d: 1, t: ts }, temizlik: { d: 1, t: ts } },
      [addDaysIso(today, -1)]: { mama: { d: 1, t: ts }, vitamin: { d: 1, t: ts }, su_yem: { d: 1, t: ts } },
      [today]: { su_yem: { d: 1, t: ts } }
    };
    const plan = ['Karaciğer koruyucu', 'Karaciğer koruyucu', 'Karaciğer koruyucu', 'Yalnızca temiz su', 'Multivitamin', 'Multivitamin', 'Yalnızca temiz su', 'E-Selenyum', 'E-Selenyum', 'Kalsiyum'];
    s.kurPlan = normalizeKurPlan({ days: plan, updatedAt: ts });
    return s;
  }

  /* ----------------------- Birleştirme (Merge) ------------------------ */

  // Aynı kaydın iki sürümünden yenisini seçer; eşitlikte her cihazda aynı sonucu verir.
  function pickNewer(a, b) {
    const ta = a.updatedAt || '';
    const tb = b.updatedAt || '';
    if (ta > tb) return a;
    if (tb > ta) return b;
    return JSON.stringify(a) >= JSON.stringify(b) ? a : b;
  }

  function mergeById(listA, listB) {
    const map = new Map();
    const order = [];
    listA.forEach((r) => { map.set(r.id, r); order.push(r.id); });
    listB.forEach((r) => {
      if (map.has(r.id)) map.set(r.id, pickNewer(map.get(r.id), r));
      else { map.set(r.id, r); order.push(r.id); }
    });
    return order.map((id) => map.get(id));
  }

  function mergeStates(a, b) {
    const ea = a.epoch || '';
    const eb = b.epoch || '';
    // Sıfırlama / geri yükleme yapılmışsa yeni "dönem" tümüyle kazanır
    if (ea !== eb) return ea > eb ? a : b;

    const pairs = mergeById(a.pairs, b.pairs).sort((x, y) => {
      if (x.createdAt !== y.createdAt) return x.createdAt < y.createdAt ? 1 : -1;
      return x.id < y.id ? -1 : 1;
    });
    const routines = mergeById(a.routines, b.routines);

    const careLogs = {};
    const dates = new Set([...Object.keys(a.careLogs), ...Object.keys(b.careLogs)]);
    dates.forEach((date) => {
      const da = a.careLogs[date] || {};
      const db = b.careLogs[date] || {};
      const day = {};
      new Set([...Object.keys(da), ...Object.keys(db)]).forEach((id) => {
        const va = da[id];
        const vb = db[id];
        if (!va) day[id] = vb;
        else if (!vb) day[id] = va;
        else if (va.t !== vb.t) day[id] = va.t > vb.t ? va : vb;
        else day[id] = va.d >= vb.d ? va : vb;
      });
      careLogs[date] = day;
    });

    return {
      version: DATA_VERSION,
      isSample: false,
      epoch: ea,
      updatedAt: a.updatedAt > b.updatedAt ? a.updatedAt : b.updatedAt,
      pairs,
      routines,
      careLogs,
      kurPlan: pickNewer(a.kurPlan, b.kurPlan),
      rules: pickNewer(a.rules, b.rules),
      ledger: mergeById(a.ledger, b.ledger)
    };
  }

  // İki durumun eşitlenen içeriği aynı mı? (sıra farklarını yok sayar)
  function contentKey(s) {
    const byId = (x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0);
    const care = {};
    Object.keys(s.careLogs).sort().forEach((date) => {
      const day = {};
      Object.keys(s.careLogs[date]).sort().forEach((id) => { day[id] = s.careLogs[date][id]; });
      care[date] = day;
    });
    return JSON.stringify({
      e: s.epoch || '',
      p: [...s.pairs].sort(byId),
      r: [...s.routines].sort(byId),
      c: care,
      k: s.kurPlan,
      u: s.rules,
      l: [...s.ledger].sort(byId)
    });
  }

  /* ---------------------------- Depolama ----------------------------- */

  let storagePersistent = true;
  let legacySettings = null;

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

  function readJson(key) {
    if (!storagePersistent) return null;
    try {
      const raw = window.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }

  function writeJson(key, value) {
    if (!storagePersistent) return false;
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (_) {
      return false;
    }
  }

  function loadState() {
    checkStorageAvailability();
    const raw = readJson(STORAGE_KEY);
    if (raw && typeof raw === 'object') {
      if (raw.settings && typeof raw.settings === 'object') legacySettings = raw.settings;
      return normalizeState(raw);
    }
    return buildSampleData();
  }

  function loadPrefs() {
    const defaults = { theme: 'auto', lastBackupAt: null, species: 'kanarya' };
    const stored = readJson(PREFS_KEY);
    if (stored && typeof stored === 'object') {
      const merged = { ...defaults, ...stored };
      if (!SPECIES_LABELS[merged.species]) merged.species = 'kanarya';
      return merged;
    }
    if (legacySettings) {
      return { ...defaults, theme: legacySettings.theme === 'dark' ? 'dark' : 'auto', lastBackupAt: legacySettings.lastBackupAt || null };
    }
    return defaults;
  }

  function loadSheetConfig() {
    const defaults = { url: '', key: '', autoSync: true, lastSyncAt: null, lastRev: '', pendingPush: false };
    const stored = readJson(SHEET_CONFIG_KEY);
    return stored && typeof stored === 'object' ? { ...defaults, ...stored } : defaults;
  }

  let state = loadState();
  let prefs = loadPrefs();
  let sheetConfig = loadSheetConfig();
  let lastLocalSaveAt = null;

  function persistState() {
    if (storagePersistent && !writeJson(STORAGE_KEY, state)) {
      storagePersistent = false;
      renderStorageBanner();
    }
  }

  function savePrefs() {
    writeJson(PREFS_KEY, prefs);
  }

  function saveSheetConfig() {
    writeJson(SHEET_CONFIG_KEY, sheetConfig);
  }

  let changeSeq = 0;

  // Kullanıcının yaptığı her değişiklikten sonra çağrılır
  function commit() {
    state.isSample = false;
    state.updatedAt = nowIso();
    changeSeq += 1;
    persistState();
    lastLocalSaveAt = state.updatedAt;
    if (sheetConfig.url) {
      sheetConfig.pendingPush = true;
      saveSheetConfig();
      if (sheetConfig.autoSync) scheduleSync();
    }
    renderCloudStatus();
  }

  function touchPair(pair) {
    pair.updatedAt = nowIso();
  }

  /* ------------------------- Hesaplamalar --------------------------- */

  function visiblePairs() {
    return state.pairs.filter((p) => !p.deleted);
  }

  function visibleRoutines() {
    return state.routines.filter((r) => !r.deleted);
  }

  function findPair(id) {
    return state.pairs.find((p) => p.id === id && !p.deleted) || null;
  }

  function currentClutch(pair) {
    const last = pair.clutches[pair.clutches.length - 1];
    return last && !last.closed ? last : null;
  }

  // Satış kayıtlarından: hangi turdan kaç yavru ve hangi bilezikler satıldı
  let soldCache = null;

  function soldIndex() {
    if (soldCache && soldCache.src === state.ledger && soldCache.seq === changeSeq) return soldCache.map;
    const map = new Map();
    state.ledger.forEach((e) => {
      if (e.deleted || e.type !== 'sale' || !e.clutchId) return;
      if (!map.has(e.clutchId)) map.set(e.clutchId, { count: 0, ids: new Set() });
      const rec = map.get(e.clutchId);
      rec.count += e.count;
      e.chickIds.forEach((id) => rec.ids.add(id));
    });
    soldCache = { src: state.ledger, seq: changeSeq, map };
    return map;
  }

  function soldCount(clutch) {
    const rec = soldIndex().get(clutch.id);
    return rec ? Math.min(rec.count, clutch.chickCount) : 0;
  }

  function isChickSold(clutch, chickId) {
    const rec = soldIndex().get(clutch.id);
    return Boolean(rec && rec.ids.has(chickId));
  }

  // Kafeste hâlâ duran yavru sayısı
  function remainingChicks(clutch) {
    return Math.max(0, clutch.chickCount - soldCount(clutch));
  }

  function isSoldOut(clutch) {
    return clutch.chickCount > 0 && remainingChicks(clutch) === 0;
  }

  function isDone(date, routineId) {
    const day = state.careLogs[date];
    return Boolean(day && day[routineId] && day[routineId].d);
  }

  function careProgress(date) {
    const routines = visibleRoutines();
    const done = routines.filter((r) => isDone(date, r.id)).length;
    return { done, total: routines.length, pct: pct(done, routines.length) || 0 };
  }

  function computeMilestones(clutch) {
    if (!clutch) return null;
    const hasInc = Boolean(clutch.incubationStartDate);
    const hatchActual = Boolean(clutch.hatchDate);
    // Eski kayıtlarda yalnızca eşleşme tarihi olabilir → yatış tahmini
    const inc = hasInc ? clutch.incubationStartDate : (clutch.matingDate ? addDaysIso(clutch.matingDate, 8) : '');
    if (!inc && !hatchActual) return null;

    const R = state.rules;
    const hatch = hatchActual ? clutch.hatchDate : addDaysIso(inc, R.incubationDays);
    const list = [];
    if (inc) {
      list.push({ key: 'incubation', title: hasInc ? 'Yatış' : 'Tahmini Yatış', date: inc });
      list.push({ key: 'candling', title: 'Döl Kontrolü', note: `Yatışın ${R.candlingDay}. günü`, date: addDaysIso(inc, R.candlingDay) });
    }
    list.push({ key: 'hatch', title: hatchActual ? 'Yavru Çıkışı' : 'Tahmini Çıkış', note: hatchActual ? '' : `Yatışın ${R.incubationDays}. günü`, date: hatch });
    list.push({ key: 'ringing', title: 'Bilezik Takma', note: `Yavru ${R.ringingAge} günlükken`, date: addDaysIso(hatch, R.ringingAge) });
    list.push({ key: 'weaning', title: 'Yeme Düşme / Yavru Ayırma', note: `Yavru ${R.weaningAge} günlükken`, date: addDaysIso(hatch, R.weaningAge) });

    const today = todayIso();
    // Verisi zaten girilmiş adımlar "yaklaşan" sayılmaz
    const skip = new Set();
    if (hasInc) skip.add('incubation');
    if (hatchActual || clutch.fertileCount > 0 || clutch.chickCount > 0) skip.add('candling');
    if (hatchActual || clutch.chickCount > 0) skip.add('hatch');
    if (clutch.ringed || (clutch.chicks.length > 0 && clutch.chicks.length >= clutch.chickCount)) skip.add('ringing');
    // Yavruların hepsi satıldıysa bekleyen iş kalmaz
    if (isSoldOut(clutch)) { skip.add('ringing'); skip.add('weaning'); }

    const upcoming = list
      .filter((m) => !skip.has(m.key))
      .map((m) => ({ ...m, daysLeft: diffDaysIso(m.date, today) }))
      .filter((m) => m.daysLeft >= 0);

    return {
      milestones: list,
      upcoming,
      next: upcoming[0] || null,
      inc,
      hasInc,
      hatchDate: hatch,
      hatchActual,
      weaningDate: addDaysIso(hatch, R.weaningAge)
    };
  }

  // Yavruların yaşı: çıkış tarihi girildiyse ondan, girilmediyse tahmini çıkıştan hesaplanır
  function chickAge(pair) {
    const clutch = currentClutch(pair);
    const sched = computeMilestones(clutch);
    if (!sched) return null;
    if (!sched.hatchActual && pair.status !== 'yavru') return null;
    const days = diffDaysIso(todayIso(), sched.hatchDate);
    if (days < 0) return null;
    return { days, estimated: !sched.hatchActual, hatchDate: sched.hatchDate, count: clutch.chickCount };
  }

  function kurInfo(pair) {
    if (pair.status !== 'kur') return null;
    const start = pair.kurStart || todayIso();
    const day = Math.max(1, diffDaysIso(todayIso(), start) + 1);
    return {
      start,
      day,
      finished: day > KUR_DAYS,
      text: day <= KUR_DAYS ? (state.kurPlan.days[day - 1] || '') : ''
    };
  }

  // Tarih geçtiği halde durum güncellenmemişse tek dokunuşluk öneri üretir
  function getSuggestion(pair) {
    const today = todayIso();
    const kur = kurInfo(pair);
    if (kur) {
      if (!kur.finished) return null;
      return {
        text: `${KUR_DAYS} günlük kür tamamlandı.`,
        actions: [{ act: 'sug-hazirlik', label: 'Hazırlığa Geçir' }]
      };
    }
    const clutch = currentClutch(pair);
    const sched = computeMilestones(clutch);
    if (!clutch || !sched) return null;

    if (pair.status === 'hazirlik' && sched.hasInc && diffDaysIso(sched.inc, today) <= 0) {
      return {
        text: 'Yatış tarihi girilmiş ama durum hâlâ Hazırlık.',
        actions: [{ act: 'sug-kulucka', label: 'Kuluçkaya Geçir' }]
      };
    }
    if (pair.status === 'kulucka' && !sched.hatchActual) {
      const d = diffDaysIso(sched.hatchDate, today);
      if (d <= 0) {
        return {
          text: d === 0 ? 'Bugün tahmini çıkış günü.' : `Tahmini çıkış günü ${Math.abs(d)} gün önceydi.`,
          actions: [{ act: 'sug-yavru', label: 'Yavrular Çıktı' }]
        };
      }
    }
    if (pair.status === 'yavru' && diffDaysIso(sched.weaningDate, today) < 0) {
      return {
        text: 'Yavru ayırma günü geçti. Bu turu kapatabilirsiniz.',
        actions: [
          { act: 'sug-newclutch', label: 'Yeni Tur Başlat' },
          { act: 'sug-kur', label: 'Küre Al' }
        ]
      };
    }
    return null;
  }

  // Kart üzerindeki ilerleme çubuğu
  function getProgress(pair) {
    const kur = kurInfo(pair);
    if (kur) {
      const d = Math.min(kur.day, KUR_DAYS);
      return { label: `Kür ${d}/${KUR_DAYS}. gün`, pct: Math.round((d / KUR_DAYS) * 100), cls: 'kur', value: `${d}/${KUR_DAYS}` };
    }
    const sched = computeMilestones(currentClutch(pair));
    if (!sched) return null;
    const age = chickAge(pair);
    if (age && isSoldOut(currentClutch(pair))) {
      return { label: 'Yavruların hepsi satıldı', pct: 100, cls: 'yavru', value: 'satıldı' };
    }
    if (age) {
      return {
        label: `Yavrular ${age.days} günlük${age.estimated ? ' (tahmini)' : ''}`,
        pct: Math.min(100, Math.round((age.days / state.rules.weaningAge) * 100)),
        cls: 'yavru',
        value: `${age.days}. gün`
      };
    }
    if (pair.status === 'kulucka' && sched.inc) {
      const total = state.rules.incubationDays;
      const day = Math.min(total, Math.max(0, diffDaysIso(todayIso(), sched.inc)));
      return { label: `Kuluçka ${day}/${total}. gün`, pct: Math.round((day / total) * 100), cls: 'kulucka', value: `${day}/${total}` };
    }
    return null;
  }

  function pairTotals(pair) {
    return pair.clutches.reduce((acc, c) => {
      acc.egg += c.eggCount;
      acc.fertile += c.fertileCount;
      acc.chick += c.chickCount;
      return acc;
    }, { egg: 0, fertile: 0, chick: 0, clutches: pair.clutches.length });
  }

  function totalsOf(pairs) {
    return pairs.reduce((acc, p) => {
      const t = pairTotals(p);
      acc.egg += t.egg; acc.fertile += t.fertile; acc.chick += t.chick; acc.clutches += t.clutches;
      return acc;
    }, { egg: 0, fertile: 0, chick: 0, clutches: 0 });
  }

  /* --------------------------- Arayüz Durumu -------------------------- */

  let activeTab = 'today';
  let searchQuery = '';
  let careView = 'daily';
  let selectedCareDate = todayIso();
  let toastTimer = null;
  let confirmCallback = null;
  let detailPairId = null;

  const $ = (id) => document.getElementById(id);
  const el = {};
  [
    'pageTitle', 'headerKicker', 'syncChip', 'syncChipLabel', 'syncBanner', 'syncBannerText', 'syncRetryBtn',
    'storageAlert', 'todayContent', 'todayNavBadge',
    'speciesTabs', 'pairsSummary', 'searchBox', 'pairSearchInput', 'clearSearchBtn', 'pairsList', 'addPairFab',
    'careViewTabs', 'careDailyView', 'careKurView', 'prevDayBtn', 'nextDayBtn', 'jumpTodayBtn', 'careDateTitle',
    'careDateFull', 'careProgressText', 'careProgressBar', 'careRoutineList', 'openAddRoutineBtn',
    'kurPlanList', 'kurSuggestions',
    'cloudStatusBadge', 'sheetSyncForm', 'sheetUrlInput', 'sheetKeyInput', 'autoSyncCheckbox', 'connectSheetBtn',
    'cloudConnectedActions', 'syncNowBtn', 'disconnectSheetBtn', 'cloudSyncInfo', 'themeTabs',
    'rulesList', 'resetRulesBtn', 'turSummary', 'excelButtons', 'lastBackupInfo', 'exportJsonFileBtn', 'importJsonFileInput', 'copyJsonBtn', 'openPasteImportBtn',
    'loadSampleDataBtn', 'resetAllDataBtn',
    'pairSheet', 'pairSheetTitle', 'pairForm', 'pairIdInput', 'pairNameInput', 'pairCageInput',
    'pairSpeciesInput', 'pairMutationInput', 'maleRingInput', 'femaleRingInput',
    'pairNewDates', 'incubationDateInput', 'pairNotesInput', 'deletePairBtn',
    'cagesContent', 'cageSheet', 'cageTitle', 'cageSub', 'cageBody',
    'detailSheet', 'detailTitle', 'detailSub', 'detailBody',
    'clutchSheet', 'clutchSheetTitle', 'clutchForm', 'clutchPairIdInput', 'clutchIdInput',
    'clutchIncubationInput', 'clutchHatchInput', 'clutchEggInput', 'clutchFertileInput', 'clutchChickInput',
    'clutchNoteInput', 'clutchClosedInput', 'clutchClosedRow', 'deleteClutchBtn',
    'routineSheet', 'routineSheetTitle', 'routineForm', 'routineIdInput', 'routineTitleInput', 'routineFreqInput', 'routineSubmitBtn', 'deleteRoutineBtn',
    'pasteSheet', 'pasteImportForm', 'pasteJsonTextarea',
    'kasaContent', 'settingsBtn',
    'saleSheet', 'saleSheetTitle', 'saleForm', 'saleIdInput', 'saleClutchSelect', 'saleChicksBox', 'salePriceInput', 'saleDateInput',
    'saleBuyerInput', 'saleNoteInput', 'saleTotalBox', 'saleHint', 'deleteSaleBtn', 'saleSubmitBtn',
    'entrySheet', 'entrySheetTitle', 'entryForm', 'entryIdInput', 'entryTypeTabs', 'entryAmountInput', 'entryCatLabel', 'entryCatBox',
    'entryDescInput', 'entryDateInput', 'deleteEntryBtn', 'entrySubmitBtn',
    'confirmSheet', 'confirmTitle', 'confirmMessage', 'confirmOkBtn', 'toast'
  ].forEach((id) => { el[id] = $(id); });

  function showToast(message) {
    el.toast.textContent = message;
    el.toast.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toast.classList.add('hidden'), 3200);
  }

  /* ------------------------------ Tema ------------------------------- */

  const darkQuery = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

  function isDarkActive() {
    if (prefs.theme === 'dark') return true;
    if (prefs.theme === 'light') return false;
    return Boolean(darkQuery && darkQuery.matches);
  }

  function applyTheme() {
    const dark = isDarkActive();
    document.body.classList.toggle('dark', dark);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', dark ? '#15140f' : '#f5f6f2');
    el.themeTabs.querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('active', b.dataset.theme === prefs.theme));
  }

  if (darkQuery && darkQuery.addEventListener) {
    darkQuery.addEventListener('change', () => { if (prefs.theme === 'auto') applyTheme(); });
  }

  /* ----------------------------- Çizimler ----------------------------- */

  function renderStorageBanner() {
    el.storageAlert.classList.toggle('hidden', storagePersistent);
  }

  function renderHeader() {
    el.pageTitle.textContent = TAB_TITLES[activeTab];
    el.headerKicker.textContent = activeTab === 'today' ? formatTrFull(todayIso()) : 'Saka & Kanarya Üretim Pro';
  }

  function suggestionHtml(pair, sug) {
    return `
      <div class="suggest-box">
        <span class="suggest-text">${esc(sug.text)}</span>
        <div class="suggest-actions">
          ${sug.actions.map((a) => `<button type="button" class="btn btn-sm btn-warn" data-act="${a.act}" data-id="${esc(pair.id)}">${esc(a.label)}</button>`).join('')}
        </div>
      </div>`;
  }

  function daysBadgeClass(days) {
    if (days <= 0) return 'badge badge-now';
    if (days <= 2) return 'badge badge-soon';
    return 'badge';
  }

  function speciesTag(pair) {
    return `<span class="species-dot sp-${pair.speciesType}" title="${SPECIES_LABELS[pair.speciesType]}"></span>`;
  }

  function renderToday() {
    const today = todayIso();
    const pairs = visiblePairs();
    const care = careProgress(today);

    // Takvimde yalnızca bilezik takma ve yeme düşme / ayırma günleri gösterilir
    const AGENDA_KEYS = ['ringing', 'weaning'];
    const todos = [];
    const items = [];
    pairs.forEach((pair) => {
      const sug = getSuggestion(pair);
      if (sug) todos.push({ pair, sug });
      if (pair.status === 'kur') return;
      const sched = computeMilestones(currentClutch(pair));
      if (!sched) return;
      sched.upcoming.forEach((m) => {
        if (AGENDA_KEYS.includes(m.key) && m.daysLeft <= AGENDA_HORIZON) items.push({ pair, m });
      });
    });
    items.sort((a, b) => a.m.daysLeft - b.m.daysLeft);

    const badgeCount = todos.length + items.filter((i) => i.m.daysLeft === 0).length;
    el.todayNavBadge.textContent = String(badgeCount);
    el.todayNavBadge.classList.toggle('hidden', badgeCount === 0);

    let html = `
      <button type="button" class="care-summary" data-act="nav" data-tab="care">
        <div class="ring" style="--p:${care.pct}"><span>${care.done}/${care.total}</span></div>
        <div class="care-summary-text">
          <strong>Günlük bakım</strong>
          <span>${care.done === care.total && care.total > 0 ? 'Bugünkü bakım tamamlandı' : `${care.total - care.done} iş kaldı — işaretlemek için dokunun`}</span>
        </div>
        <span class="chev" aria-hidden="true">›</span>
      </button>`;

    if (pairs.length === 0) {
      html += `
        <div class="empty-state">
          <h3>Henüz çift eklenmedi</h3>
          <p>İlk çiftinizi ekleyin; bilezik takma ve yavru ayırma günleri burada sıralansın.</p>
          <button type="button" class="btn btn-primary" data-act="add-pair">+ İlk Çifti Ekle</button>
        </div>`;
      el.todayContent.innerHTML = html;
      return;
    }

    if (todos.length) {
      html += `<h2 class="section-title">Yapılacaklar <span class="badge badge-now">${todos.length}</span></h2><div class="card-list">`;
      html += todos.map(({ pair, sug }) => `
        <div class="todo-card" data-act="open-pair" data-id="${esc(pair.id)}" role="button" tabindex="0">
          <div class="row-head">${speciesTag(pair)}<strong>${esc(pair.name)}</strong><span class="muted-text">${esc(pair.cage)}</span></div>
          ${suggestionHtml(pair, sug)}
        </div>`).join('');
      html += '</div>';
    }

    const groups = [
      { title: 'Bugün', list: items.filter((i) => i.m.daysLeft === 0) },
      { title: 'Bu Hafta', list: items.filter((i) => i.m.daysLeft >= 1 && i.m.daysLeft <= 7) },
      { title: 'Daha Sonra', list: items.filter((i) => i.m.daysLeft > 7) }
    ];

    const agendaRow = ({ pair, m }) => {
      const dt = parseIsoDate(m.date);
      return `
        <div class="list-row" data-act="open-pair" data-id="${esc(pair.id)}" role="button" tabindex="0">
          <div class="date-tile"><strong>${dt.getDate()}</strong><span>${TR_MONTHS[dt.getMonth()]}</span></div>
          <div class="row-body">
            <span class="row-title">${esc(m.title)}</span>
            <span class="row-sub">${esc(pair.name)} • ${esc(pair.cage)}</span>
          </div>
          <span class="${daysBadgeClass(m.daysLeft)}">${esc(formatDaysLeft(m.daysLeft))}</span>
        </div>`;
    };

    let any = false;
    groups.forEach((g) => {
      if (!g.list.length) return;
      any = true;
      html += `<h2 class="section-title">${g.title}</h2><div class="list-card">${g.list.map(agendaRow).join('')}</div>`;
    });

    if (!any && !todos.length) {
      html += `
        <div class="empty-state">
          <h3>Yaklaşan olay yok</h3>
          <p>Bir çifte <strong>yatış</strong> veya <strong>çıkış tarihi</strong> girdiğinizde bilezik takma ve yavru ayırma günleri burada tarih sırasıyla listelenir.</p>
          <button type="button" class="btn btn-outline" data-act="nav" data-tab="pairs">Çiftlere Git</button>
        </div>`;
    }

    el.todayContent.innerHTML = html;
  }

  function renderPairs() {
    const all = visiblePairs();
    const species = prefs.species;

    el.speciesTabs.querySelectorAll('.seg-btn').forEach((b) => {
      const s = b.dataset.species;
      const n = all.filter((p) => p.speciesType === s).length;
      b.innerHTML = `<span class="species-dot sp-${s}" aria-hidden="true"></span><span class="species-name">${SPECIES_LABELS[s]}</span><span class="seg-count">${n} çift</span>`;
      b.classList.toggle('active', s === species);
    });

    const inSpecies = all.filter((p) => p.speciesType === species);
    const t = totalsOf(inSpecies);
    el.pairsSummary.innerHTML = inSpecies.length ? `
      <div><strong>${t.egg}</strong><span>yumurta</span></div>
      <div><strong>${pctText(t.fertile, t.egg)}</strong><span>döllülük</span></div>
      <div><strong>${pctText(t.chick, t.fertile)}</strong><span>çıkış</span></div>
      <div><strong>${t.chick}</strong><span>yavru</span></div>` : '';
    el.pairsSummary.classList.toggle('hidden', !inSpecies.length || t.egg === 0);

    // Az çift varken arama kutusu gereksiz yer kaplamasın
    el.searchBox.classList.toggle('hidden', all.length <= 6 && !searchQuery);

    const q = searchQuery.trim().toLocaleLowerCase('tr');
    // Arama tüm bölümlerde yapılır
    const filtered = (q ? all : inSpecies).filter((p) => {
      if (!q) return true;
      const chickRings = p.clutches.map((c) => c.chicks.map((y) => y.ring).join(' ')).join(' ');
      const hay = `${p.name} ${p.cage} ${p.mutation} ${p.maleRing} ${p.femaleRing} ${chickRings}`.toLocaleLowerCase('tr');
      return hay.includes(q);
    });

    if (filtered.length === 0) {
      const none = inSpecies.length === 0;
      const label = `${SPECIES_LABELS[species].toLocaleLowerCase('tr')} `;
      el.pairsList.innerHTML = `
        <div class="empty-state">
          <h3>${none ? `Henüz ${label}çifti yok` : 'Eşleşen çift bulunamadı'}</h3>
          <p>${none ? 'Sağ alttaki + ile ilk çifti ekleyin.' : 'Aramayı temizleyerek tüm çiftleri görebilirsiniz.'}</p>
          ${none
            ? '<button type="button" class="btn btn-primary" data-act="add-pair">+ Çift Ekle</button>'
            : '<button type="button" class="btn btn-outline" data-act="clear-search">Aramayı Temizle</button>'}
        </div>`;
      return;
    }

    el.pairsList.innerHTML = filtered.map((pair) => {
      const clutch = currentClutch(pair);
      const sched = computeMilestones(clutch);
      const progress = getProgress(pair);
      const sug = getSuggestion(pair);
      const kur = kurInfo(pair);
      const next = !kur && sched ? sched.next : null;

      const sub = [pair.cage];
      if (q) sub.push(SPECIES_LABELS[pair.speciesType]);
      if (pair.mutation) sub.push(pair.mutation);

      let foot = '';
      if (kur && !kur.finished) {
        foot = `<span class="foot-label">Bugün</span><span class="foot-text">${kur.text ? esc(kur.text) : 'Program yazılmadı'}</span>`;
      } else if (next) {
        foot = `<span class="foot-label">Sıradaki</span><span class="foot-text">${esc(next.title)} • ${esc(formatTrShort(next.date))}</span><span class="${daysBadgeClass(next.daysLeft)}">${esc(formatDaysLeft(next.daysLeft))}</span>`;
      } else if (!kur && !sched) {
        foot = '<span class="foot-text muted">Yatış tarihi girilince takvim başlar</span>';
      }

      return `
        <article class="pair-card" data-act="open-pair" data-id="${esc(pair.id)}" role="button" tabindex="0">
          <div class="pair-card-top">
            <div class="pair-title-wrap">
              <h3 class="pair-title">${speciesTag(pair)}${esc(pair.name)}</h3>
              <p class="pair-sub">${esc(sub.join(' • '))}</p>
            </div>
            <span class="status-pill status-${pair.status}">${STATUS_LABELS[pair.status]}</span>
          </div>
          ${progress ? `
            <div class="pair-progress">
              <div class="pair-progress-top"><span>${esc(progress.label)}</span></div>
              <div class="progress-track" aria-hidden="true"><div class="progress-fill ${progress.cls}" style="width:${progress.pct}%"></div></div>
            </div>` : ''}
          ${foot ? `<div class="pair-foot">${foot}</div>` : ''}
          ${sug ? suggestionHtml(pair, sug) : ''}
        </article>`;
    }).join('');
  }

  function clutchSummary(c) {
    const parts = [];
    const start = c.hatchDate || c.incubationStartDate || c.matingDate;
    if (start) parts.push(`${formatTrShort(start)} ${parseIsoDate(start).getFullYear()}`);
    parts.push(`${c.eggCount} yumurta`, `${c.chickCount} yavru`);
    return parts.join(' • ');
  }

  function chicksHtml(pair, clutch, editable) {
    const chips = clutch.chicks.map((y) => (isChickSold(clutch, y.id)
      ? `<span class="ring-chip sold">${esc(y.ring)}<em>satıldı</em></span>`
      : `<span class="ring-chip">${esc(y.ring)}
        <button type="button" data-act="del-chick" data-id="${esc(pair.id)}" data-clutch="${esc(clutch.id)}" data-chick="${esc(y.id)}" aria-label="${esc(y.ring)} bileziğini sil">&times;</button>
      </span>`)).join('');
    const sold = soldCount(clutch);
    const soldNote = sold ? `<p class="muted-text sold-note">${sold} yavru satıldı, ${remainingChicks(clutch)} yavru kafeste.</p>` : '';
    const form = editable ? `
      <form class="ring-add" data-form="add-chick" data-id="${esc(pair.id)}" data-clutch="${esc(clutch.id)}">
        <input type="text" name="ring" placeholder="Yavru bilezik no" maxlength="32" autocapitalize="characters" autocomplete="off" aria-label="Yavru bilezik numarası" required>
        <button type="submit" class="btn btn-sm btn-primary">Ekle</button>
      </form>` : '';
    const sell = remainingChicks(clutch) > 0
      ? `<button type="button" class="btn btn-sm btn-outline w-full sell-btn" data-act="add-sale" data-id="${esc(pair.id)}" data-clutch="${esc(clutch.id)}">Yavru Sat</button>` : '';
    return `${chips ? `<div class="ring-chips">${chips}</div>` : ''}${soldNote}${form}${sell}`;
  }

  function renderDetail() {
    if (!detailPairId) return;
    const pair = findPair(detailPairId);
    if (!pair) { closeSheet(el.detailSheet); return; }

    const today = todayIso();
    const clutch = currentClutch(pair);
    const sched = computeMilestones(clutch);
    const sug = getSuggestion(pair);
    const totals = pairTotals(pair);
    const kur = kurInfo(pair);
    const age = chickAge(pair);
    const past = pair.clutches.filter((c) => c !== clutch);

    el.detailTitle.textContent = pair.name;
    el.detailSub.textContent = [pair.cage, SPECIES_LABELS[pair.speciesType], pair.mutation].filter(Boolean).join(' • ');

    let html = `
      <div class="segmented seg-4" role="group" aria-label="Durum">
        ${STATUS_ORDER.map((s) => `<button type="button" class="seg-btn ${pair.status === s ? 'active' : ''}" data-act="set-status" data-id="${esc(pair.id)}" data-status="${s}">${STATUS_LABELS[s]}</button>`).join('')}
      </div>
      ${sug ? suggestionHtml(pair, sug) : ''}
      <div class="parents">
        <div><span class="meta-label">Baba (erkek)</span><span class="meta-value">${esc(pair.maleRing || '—')}</span></div>
        <div><span class="meta-label">Anne (dişi)</span><span class="meta-value">${esc(pair.femaleRing || '—')}</span></div>
      </div>
      ${pair.notes ? `<p class="pair-notes">${esc(pair.notes)}</p>` : ''}`;

    if (kur) {
      const d = Math.min(kur.day, KUR_DAYS);
      html += `
        <div class="detail-section">
          <div class="section-row-header"><h3>Üretim Öncesi Kür</h3><span class="badge">${d}/${KUR_DAYS}. gün</span></div>
          <div class="progress-track" aria-hidden="true"><div class="progress-fill kur" style="width:${Math.round((d / KUR_DAYS) * 100)}%"></div></div>
          <div class="kur-today">
            <span class="meta-label">${kur.finished ? 'Durum' : `Bugün (${d}. gün)`}</span>
            <span class="meta-value">${kur.finished ? 'Kür tamamlandı' : (kur.text ? esc(kur.text) : 'Bu gün için program yazılmadı')}</span>
          </div>
          <div class="inline-field">
            <label for="kurStartInput">Kür başlangıcı</label>
            <input type="date" id="kurStartInput" data-change="kur-start" data-id="${esc(pair.id)}" value="${esc(kur.start)}" max="${today}">
          </div>
          <button type="button" class="btn btn-sm btn-outline w-full" data-act="nav" data-tab="care" data-view="kur">30 Günlük Programı Düzenle</button>
        </div>`;
    }

    if (clutch) {
      const no = pair.clutches.length;
      html += `
        <div class="detail-section">
          <div class="section-row-header">
            <h3>${no}. Tur</h3>
            <button type="button" class="btn btn-sm btn-outline" data-act="edit-clutch" data-id="${esc(pair.id)}" data-clutch="${esc(clutch.id)}">Güncelle</button>
          </div>
          <div class="stats-grid ${age ? 'stats-grid-4' : ''}">
            <div class="stat-box"><strong>${clutch.eggCount}</strong><span>Yumurta</span></div>
            <div class="stat-box"><strong>${clutch.fertileCount}</strong><span>Dolu</span></div>
            <div class="stat-box"><strong>${clutch.chickCount}</strong><span>Yavru</span></div>
            ${age ? `<div class="stat-box accent"><strong>${age.days}</strong><span>${age.estimated ? 'Günlük ≈' : 'Günlük'}</span></div>` : ''}
          </div>`;
      if (sched) {
        const nextKey = sched.next ? sched.next.key : null;
        html += `<div class="timeline-list">${sched.milestones.map((m) => {
          const diff = diffDaysIso(m.date, today);
          const cls = m.key === nextKey ? 'timeline-item next' : (diff < 0 ? 'timeline-item done' : 'timeline-item');
          return `
            <div class="${cls}">
              <div class="timeline-left"><span class="timeline-dot" aria-hidden="true"></span><span class="timeline-text">${esc(m.title)}${m.note ? `<small>${esc(m.note)}</small>` : ''}</span></div>
              <span class="timeline-date">${esc(formatTrShort(m.date))}</span>
            </div>`;
        }).join('')}</div>`;
      } else {
        html += '<p class="muted-text mt-8">Takvim için yatış tarihini girin.</p>';
      }
      if (clutch.note) html += `<p class="pair-notes">${esc(clutch.note)}</p>`;
      html += `
          <div class="section-row-header mt-12"><h3>Yavru Bilezikleri</h3></div>
          ${hasLiveChicks(clutch) ? ringToggleHtml(pair, clutch) : ''}
          ${chicksHtml(pair, clutch, true)}
        </div>`;
    } else if (!kur) {
      html += `
        <div class="detail-section">
          <div class="empty-inline">
            <p>${pair.clutches.length ? 'Aktif kuluçka turu yok.' : 'Henüz kuluçka turu başlatılmadı.'}</p>
            <button type="button" class="btn btn-primary btn-sm" data-act="new-clutch" data-id="${esc(pair.id)}">Tur Başlat</button>
          </div>
        </div>`;
    }

    if (past.length) {
      html += '<div class="detail-section"><div class="section-row-header"><h3>Geçmiş Turlar</h3></div><div class="past-list">';
      html += past.map((c) => {
        const no = pair.clutches.indexOf(c) + 1;
        return `
          <div class="past-block">
            <div class="past-item" data-act="edit-clutch" data-id="${esc(pair.id)}" data-clutch="${esc(c.id)}" role="button" tabindex="0">
              <span class="badge">${no}. tur</span>
              <span class="past-text">${esc(clutchSummary(c))}</span>
              <span class="chev" aria-hidden="true">›</span>
            </div>
            ${chicksHtml(pair, c, false)}
          </div>`;
      }).join('');
      html += '</div></div>';
    }

    if (totals.clutches > 0 && totals.egg > 0) {
      html += `
        <div class="detail-section">
          <div class="section-row-header"><h3>Çift Performansı</h3></div>
          <div class="stats-grid stats-grid-4">
            <div class="stat-box"><strong>${totals.clutches}</strong><span>Tur</span></div>
            <div class="stat-box"><strong>${pctText(totals.fertile, totals.egg)}</strong><span>Döllülük</span></div>
            <div class="stat-box"><strong>${pctText(totals.chick, totals.fertile)}</strong><span>Çıkış</span></div>
            <div class="stat-box"><strong>${totals.chick}</strong><span>Yavru</span></div>
          </div>
        </div>`;
    }

    html += `
      <div class="sheet-footer">
        ${clutch ? `<button type="button" class="btn btn-outline flex-1" data-act="new-clutch" data-id="${esc(pair.id)}">Yeni Tur</button>` : ''}
        <button type="button" class="btn btn-outline flex-1" data-act="edit-pair" data-id="${esc(pair.id)}">Çifti Düzenle</button>
      </div>`;

    el.detailBody.innerHTML = html;
  }

  function renderCare() {
    el.careViewTabs.querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('active', b.dataset.view === careView));
    el.careDailyView.classList.toggle('hidden', careView !== 'daily');
    el.careKurView.classList.toggle('hidden', careView !== 'kur');
    if (careView === 'kur') { renderKurPlan(); return; }

    const today = todayIso();
    const diff = diffDaysIso(selectedCareDate, today);

    if (diff === 0) el.careDateTitle.textContent = 'Bugün';
    else if (diff === -1) el.careDateTitle.textContent = 'Dün';
    else if (diff === 1) el.careDateTitle.textContent = 'Yarın';
    else el.careDateTitle.textContent = formatTrShort(selectedCareDate);

    el.careDateFull.textContent = formatTrFull(selectedCareDate);
    el.jumpTodayBtn.classList.toggle('hidden', diff === 0);

    const p = careProgress(selectedCareDate);
    el.careProgressText.textContent = `${p.done} / ${p.total}`;
    el.careProgressBar.style.width = `${p.pct}%`;

    const last7 = Array.from({ length: 7 }, (_, i) => addDaysIso(selectedCareDate, i - 6));

    el.careRoutineList.innerHTML = visibleRoutines().map((routine) => {
      const checked = isDone(selectedCareDate, routine.id);
      const dots = last7.map((d) => `<span class="week-dot ${isDone(d, routine.id) ? 'done' : ''}"></span>`).join('');
      return `
        <div class="routine-row ${checked ? 'checked' : ''}" role="checkbox" aria-checked="${checked}" tabindex="0" data-act="toggle-routine" data-id="${esc(routine.id)}">
          <span class="routine-check" aria-hidden="true">
            ${checked ? '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>' : ''}
          </span>
          <div class="row-body">
            <span class="row-title">${esc(routine.title)}</span>
            <span class="row-sub">${esc(routine.frequency)}</span>
          </div>
          <div class="week-dots" aria-label="Son 7 gün">${dots}</div>
          <button type="button" class="row-edit" data-act="edit-routine" data-id="${esc(routine.id)}" aria-label="${esc(routine.title)} bakımını düzenle">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
          </button>
        </div>`;
    }).join('');
  }

  function renderKurPlan() {
    // Yazarken liste yeniden çizilip odağı bozmasın
    if (el.kurPlanList.contains(document.activeElement)) return;

    const byDay = {};
    visiblePairs().forEach((p) => {
      const k = kurInfo(p);
      if (k && !k.finished) (byDay[k.day] = byDay[k.day] || []).push(p.name);
    });

    const options = new Set(KUR_SUGGESTIONS);
    visibleRoutines().forEach((r) => options.add(r.title));
    state.kurPlan.days.forEach((d) => { if (d) options.add(d); });
    el.kurSuggestions.innerHTML = [...options].map((o) => `<option value="${esc(o)}"></option>`).join('');

    el.kurPlanList.innerHTML = state.kurPlan.days.map((text, i) => {
      const day = i + 1;
      const who = byDay[day];
      return `
        <div class="kur-row ${who ? 'current' : ''}">
          <label for="kurDay${day}" class="kur-day"><strong>${day}</strong><span>. gün</span></label>
          <div class="kur-field">
            <input type="text" id="kurDay${day}" list="kurSuggestions" data-change="kur-day" data-day="${i}" value="${esc(text)}" placeholder="Ne verilecek?" maxlength="60" autocomplete="off">
            ${who ? `<span class="kur-who">Bugün: ${esc(who.join(', '))}</span>` : ''}
          </div>
        </div>`;
    }).join('');
  }

  /* --------------------------- Bulut Durumu -------------------------- */

  let syncStatus = 'idle'; // 'idle' | 'syncing' | 'ok' | 'error'
  let syncLastError = '';
  let syncInFlight = false;
  let syncQueued = false;
  let syncTimer = null;
  let retryTimer = null;
  let retryCount = 0;
  let lastCalendarNote = '';

  function isOnline() {
    return navigator.onLine !== false;
  }

  function cloudMode() {
    if (!sheetConfig.url) return 'off';
    if (syncStatus === 'syncing') return 'syncing';
    if (!isOnline()) return 'offline';
    if (syncStatus === 'error') return 'error';
    if (sheetConfig.pendingPush) return 'pending';
    return 'ok';
  }

  function renderCloudStatus() {
    const mode = cloudMode();
    const pending = sheetConfig.pendingPush;
    const chip = {
      off: ['local', lastLocalSaveAt ? `Kaydedildi ${formatClock(lastLocalSaveAt)}` : 'Yalnızca bu cihazda'],
      syncing: ['busy', 'Eşitleniyor…'],
      pending: ['busy', 'Kaydediliyor…'],
      offline: ['warn', pending ? 'Çevrimdışı • bekliyor' : 'Çevrimdışı'],
      error: ['error', 'Eşitlenemedi'],
      ok: ['ok', sheetConfig.lastSyncAt ? `Eşitlendi ${formatClock(sheetConfig.lastSyncAt)}` : 'Bağlı']
    }[mode];
    el.syncChip.className = `sync-chip ${chip[0]}`;
    el.syncChipLabel.textContent = chip[1];

    // Sorun varsa başlığın altında açıklayıcı şerit
    if (mode === 'error') {
      el.syncBannerText.textContent = `Eşitlenemedi: ${syncLastError} Değişiklikleriniz bu cihazda güvende.`;
      el.syncRetryBtn.classList.remove('hidden');
      el.syncBanner.className = 'sync-banner error';
    } else if (mode === 'offline' && pending) {
      el.syncBannerText.textContent = 'Çevrimdışısınız. Değişiklikler cihaza kaydedildi; internet gelince E-Tabloya gönderilecek.';
      el.syncRetryBtn.classList.add('hidden');
      el.syncBanner.className = 'sync-banner';
    } else {
      el.syncBanner.className = 'sync-banner hidden';
    }

    // Ayarlar sekmesi
    const connected = mode !== 'off';
    el.cloudConnectedActions.classList.toggle('hidden', !connected);
    el.connectSheetBtn.textContent = connected ? 'Ayarları Güncelle ve Eşitle' : 'Bağla ve Eşitle';
    const badge = {
      off: ['status-neutral', 'Bağlı Değil'],
      syncing: ['status-hazirlik', 'Eşitleniyor…'],
      pending: ['status-hazirlik', 'Gönderim Bekliyor'],
      offline: ['status-hazirlik', 'Çevrimdışı'],
      error: ['status-alert', 'Eşitleme Hatası'],
      ok: ['status-yavru', 'Eşitlendi']
    }[mode];
    el.cloudStatusBadge.className = `status-pill ${badge[0]}`;
    el.cloudStatusBadge.textContent = badge[1];

    if (!connected) {
      el.cloudSyncInfo.textContent = 'Henüz bir Google E-Tablo bağlı değil. Veriler yalnızca bu cihazda.';
    } else if (mode === 'error') {
      el.cloudSyncInfo.textContent = `Hata: ${syncLastError}`;
    } else if (sheetConfig.lastSyncAt) {
      el.cloudSyncInfo.textContent = `Son eşitleme: ${formatDateTime(sheetConfig.lastSyncAt)}${lastCalendarNote ? ` • Takvim: ${lastCalendarNote}` : ''}`;
    } else {
      el.cloudSyncInfo.textContent = 'Bağlantı hazır.';
    }
  }

  function renderSettings() {
    if (document.activeElement !== el.sheetUrlInput) el.sheetUrlInput.value = sheetConfig.url || '';
    if (document.activeElement !== el.sheetKeyInput) el.sheetKeyInput.value = sheetConfig.key || '';
    el.autoSyncCheckbox.checked = sheetConfig.autoSync !== false;
    renderCloudStatus();
    renderRules();
    renderTurSummary();
    el.lastBackupInfo.textContent = prefs.lastBackupAt
      ? `Son yedek: ${formatDateTime(prefs.lastBackupAt)}`
      : 'Henüz yedek alınmadı.';
  }

  /* ----------------------- Üretim özeti ve Excel ----------------------- */

  // Her tur için (1. tur, 2. tur …) bölüm bölüm toplam yavru ve yumurta
  function turSummary(pairs) {
    const rows = [];
    pairs.forEach((p) => {
      p.clutches.forEach((c, i) => {
        if (!rows[i]) {
          rows[i] = { no: i + 1, egg: 0, chick: 0, by: {} };
          SPECIES_ORDER.forEach((sp) => { rows[i].by[sp] = 0; });
        }
        rows[i].egg += c.eggCount;
        rows[i].chick += c.chickCount;
        rows[i].by[p.speciesType] += c.chickCount;
      });
    });
    return rows.filter(Boolean);
  }

  function renderTurSummary() {
    const rows = turSummary(visiblePairs());
    if (!rows.length) {
      el.turSummary.innerHTML = '<p class="muted-text">Henüz kuluçka turu yok. Tur girdikçe her turda çıkan toplam yavru burada görünür.</p>';
      return;
    }
    const total = { egg: 0, chick: 0, by: {} };
    SPECIES_ORDER.forEach((sp) => { total.by[sp] = 0; });
    rows.forEach((r) => {
      total.egg += r.egg; total.chick += r.chick;
      SPECIES_ORDER.forEach((sp) => { total.by[sp] += r.by[sp]; });
    });
    const line = (label, r, cls) => `
      <tr class="${cls}"><th scope="row">${label}</th>${SPECIES_ORDER.map((sp) => `<td>${r.by[sp]}</td>`).join('')}<td class="sum">${r.chick}</td></tr>`;
    el.turSummary.innerHTML = `
      <table class="tur-table" aria-label="Tur bazında yavru sayıları">
        <thead><tr><th scope="col">Yavru</th>${SPECIES_ORDER.map((sp) => `<th scope="col"><i class="species-dot sp-${sp}"></i>${SPECIES_LABELS[sp]}</th>`).join('')}<th scope="col">Toplam</th></tr></thead>
        <tbody>${rows.map((r) => line(`${r.no}. tur`, r, '')).join('')}${line('Toplam', total, 'total')}</tbody>
      </table>`;
  }

  // --- Küçük bir .xlsx yazıcı (dış kütüphane yok; çevrimdışı da çalışır) ---
  const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  let crcTable = null;

  function crc32(bytes) {
    if (!crcTable) {
      crcTable = new Uint32Array(256);
      for (let n = 0; n < 256; n += 1) {
        let c = n;
        for (let k = 0; k < 8; k += 1) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
        crcTable[n] = c >>> 0;
      }
    }
    let crc = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i += 1) crc = crcTable[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }

  // Sıkıştırmasız ZIP (xlsx bir zip dosyasıdır)
  function zipStore(files) {
    const enc = new TextEncoder();
    const parts = [];
    const central = [];
    let offset = 0;
    files.forEach((f) => {
      const name = enc.encode(f.name);
      const data = enc.encode(f.text);
      const crc = crc32(data);
      const local = new DataView(new ArrayBuffer(30));
      local.setUint32(0, 0x04034b50, true); local.setUint16(4, 20, true); local.setUint16(6, 0x0800, true);
      local.setUint16(8, 0, true); local.setUint16(10, 0, true); local.setUint16(12, 0x21, true);
      local.setUint32(14, crc, true); local.setUint32(18, data.length, true); local.setUint32(22, data.length, true);
      local.setUint16(26, name.length, true); local.setUint16(28, 0, true);
      parts.push(new Uint8Array(local.buffer), name, data);
      const cd = new DataView(new ArrayBuffer(46));
      cd.setUint32(0, 0x02014b50, true); cd.setUint16(4, 20, true); cd.setUint16(6, 20, true); cd.setUint16(8, 0x0800, true);
      cd.setUint16(10, 0, true); cd.setUint16(12, 0, true); cd.setUint16(14, 0x21, true);
      cd.setUint32(16, crc, true); cd.setUint32(20, data.length, true); cd.setUint32(24, data.length, true);
      cd.setUint16(28, name.length, true); cd.setUint32(42, offset, true);
      central.push(new Uint8Array(cd.buffer), name);
      offset += 30 + name.length + data.length;
    });
    const cdSize = central.reduce((n, p) => n + p.length, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
    end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
    return new Blob([...parts, ...central, new Uint8Array(end.buffer)], { type: XLSX_MIME });
  }

  function xmlEsc(v) {
    return String(v ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function colName(i) {
    let n = i + 1;
    let out = '';
    while (n > 0) { out = String.fromCharCode(65 + ((n - 1) % 26)) + out; n = Math.floor((n - 1) / 26); }
    return out;
  }

  // sheets: [{ name, widths: [..], rows: [[hücre]] }]; hücre = değer ya da { v, s } (s: 1 başlık, 2 yeşil, 3 kırmızı, 4 toplam)
  function buildXlsx(sheets) {
    const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
    const ns = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
    const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    const sheetXml = (sh, idx) => {
      const rows = sh.rows.map((row, r) => `<row r="${r + 1}">${row.map((cell, c) => {
        const obj = (cell !== null && typeof cell === 'object') ? cell : { v: cell };
        const style = r === 0 ? 1 : (obj.s || 0);
        const ref = `${colName(c)}${r + 1}`;
        if (obj.v === '' || obj.v === null || obj.v === undefined) return `<c r="${ref}" s="${style}"/>`;
        if (typeof obj.v === 'number' && Number.isFinite(obj.v)) return `<c r="${ref}" s="${style}"><v>${obj.v}</v></c>`;
        return `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${xmlEsc(obj.v)}</t></is></c>`;
      }).join('')}</row>`).join('');
      const cols = sh.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('');
      return `${head}<worksheet xmlns="${ns}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView workbookViewId="0"${idx === 0 ? ' tabSelected="1"' : ''}><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${cols}</cols><sheetData>${rows}</sheetData><pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>`;
    };
    const styles = `${head}<styleSheet xmlns="${ns}">`
      + '<fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>'
      + '<fills count="6"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'
      + '<fill><patternFill patternType="solid"><fgColor rgb="FF1B1A17"/></patternFill></fill>'
      + '<fill><patternFill patternType="solid"><fgColor rgb="FFDFF5E7"/></patternFill></fill>'
      + '<fill><patternFill patternType="solid"><fgColor rgb="FFFDE3E1"/></patternFill></fill>'
      + '<fill><patternFill patternType="solid"><fgColor rgb="FFFDF0C4"/></patternFill></fill></fills>'
      + '<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFD9DAD3"/></left><right style="thin"><color rgb="FFD9DAD3"/></right><top style="thin"><color rgb="FFD9DAD3"/></top><bottom style="thin"><color rgb="FFD9DAD3"/></bottom><diagonal/></border></borders>'
      + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
      + '<cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"/>'
      + '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>'
      + '<xf numFmtId="0" fontId="2" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>'
      + '<xf numFmtId="0" fontId="2" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>'
      + '<xf numFmtId="0" fontId="2" fillId="5" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/></cellXfs>'
      + '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
    const files = [
      { name: '[Content_Types].xml', text: `${head}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>` },
      { name: '_rels/.rels', text: `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
      { name: 'xl/workbook.xml', text: `${head}<workbook xmlns="${ns}" xmlns:r="${rel}"><bookViews><workbookView/></bookViews><sheets>${sheets.map((sh, i) => `<sheet name="${xmlEsc(sh.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>` },
      { name: 'xl/_rels/workbook.xml.rels', text: `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${rel}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="${rel}/styles" Target="styles.xml"/></Relationships>` },
      { name: 'xl/styles.xml', text: styles }
    ];
    sheets.forEach((sh, i) => files.push({ name: `xl/worksheets/sheet${i + 1}.xml`, text: sheetXml(sh, i) }));
    return zipStore(files);
  }

  function trDate(iso) {
    const d = parseIsoDate(iso);
    return d ? `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}` : '';
  }

  function cageSortValue(p) {
    const info = cageInfoOf(p);
    return [info.num === null ? 1 : 0, info.num === null ? 0 : info.num, info.name];
  }

  function byCage(a, b) {
    const x = cageSortValue(a);
    const y = cageSortValue(b);
    return (x[0] - y[0]) || (x[1] - y[1]) || x[2].localeCompare(y[2], 'tr', { numeric: true });
  }

  function speciesSheet(species, pairs) {
    const rows = [['Kafes', 'Çift', 'Mutasyon', 'Baba bilezik', 'Anne bilezik', 'Durum', 'Tur', 'Yatış', 'Çıkış', 'Yumurta', 'Dolu', 'Yavru', 'Satılan', 'Yavru yaşı (gün)', 'Bilezik', 'Yavru bilezik no']];
    const total = { egg: 0, fertile: 0, chick: 0, sold: 0 };
    [...pairs].sort(byCage).forEach((p) => {
      const base = [cageInfoOf(p).name, p.name, p.mutation, p.maleRing, p.femaleRing];
      if (!p.clutches.length) {
        rows.push([...base, STATUS_LABELS[p.status], '', '', '', '', '', '', '', '', '', '']);
        return;
      }
      p.clutches.forEach((c, i) => {
        const current = c === currentClutch(p);
        const age = current ? chickAge(p) : null;
        let ring = '';
        if (hasChicks(c)) ring = (c.ringed || (c.chicks.length > 0 && c.chicks.length >= c.chickCount)) ? { v: 'Takıldı', s: 2 } : { v: 'Takılmadı', s: 3 };
        total.egg += c.eggCount; total.fertile += c.fertileCount; total.chick += c.chickCount; total.sold += soldCount(c);
        rows.push([...base, current ? STATUS_LABELS[p.status] : 'Tamamlandı', i + 1, trDate(c.incubationStartDate), trDate(c.hatchDate),
          c.eggCount, c.fertileCount, c.chickCount, soldCount(c), age ? age.days : '', ring, c.chicks.map((y) => y.ring).join(', ')]);
      });
    });
    const t = (v) => ({ v, s: 4 });
    rows.push([t('TOPLAM'), t(''), t(''), t(''), t(''), t(''), t(''), t(''), t(''), t(total.egg), t(total.fertile), t(total.chick), t(total.sold), t(''), t(''), t('')]);
    return { name: SPECIES_LABELS[species], widths: [10, 22, 18, 16, 16, 12, 6, 12, 12, 9, 7, 7, 8, 15, 12, 40], rows };
  }

  function chicksSheet(pairs) {
    const rows = [['Yavru bilezik no', 'Bölüm', 'Çift', 'Kafes', 'Tur', 'Baba bilezik', 'Anne bilezik', 'Çıkış tarihi']];
    [...pairs].sort(byCage).forEach((p) => {
      p.clutches.forEach((c, i) => {
        c.chicks.forEach((y) => rows.push([y.ring, SPECIES_LABELS[p.speciesType], p.name, cageInfoOf(p).name, i + 1, p.maleRing, p.femaleRing, trDate(c.hatchDate)]));
      });
    });
    return { name: 'Yavrular', widths: [20, 12, 22, 10, 6, 16, 16, 13], rows };
  }

  function turSheet(pairs, speciesList) {
    const rows = [['Tur', ...speciesList.map((sp) => `${SPECIES_LABELS[sp]} yavru`), 'Toplam yavru', 'Toplam yumurta']];
    const data = turSummary(pairs);
    const total = { egg: 0, chick: 0, by: {} };
    speciesList.forEach((sp) => { total.by[sp] = 0; });
    data.forEach((r) => {
      rows.push([`${r.no}. tur`, ...speciesList.map((sp) => r.by[sp]), r.chick, r.egg]);
      total.egg += r.egg; total.chick += r.chick;
      speciesList.forEach((sp) => { total.by[sp] += r.by[sp]; });
    });
    const t = (v) => ({ v, s: 4 });
    rows.push([t('TOPLAM'), ...speciesList.map((sp) => t(total.by[sp])), t(total.chick), t(total.egg)]);
    return { name: 'Tur Özeti', widths: [10, ...speciesList.map(() => 15), 14, 15], rows };
  }

  function kasaSheets() {
    const entries = ledgerEntries().sort((a, b) => (a.date !== b.date ? (a.date < b.date ? 1 : -1) : (a.createdAt < b.createdAt ? 1 : -1)));
    const rows = [['Tarih', 'Tür', 'Kategori', 'Açıklama', 'Çift', 'Kafes', 'Yavru bilezik no', 'Alıcı', 'Adet', 'Gelir (₺)', 'Gider (₺)', 'Not']];
    const tot = ledgerTotals(entries);
    entries.forEach((e) => {
      const sale = e.type === 'sale';
      rows.push([trDate(e.date), ENTRY_TYPES[e.type], sale ? (SPECIES_LABELS[e.species] || e.category) : e.category, e.desc, e.pairName, e.cage,
        sale ? [...e.rings, ...(e.count > e.rings.length ? [`Bileziksiz ${e.count - e.rings.length}`] : [])].join(', ') : '', e.buyer, sale ? e.count : '',
        e.type === 'expense' ? '' : { v: e.amount, s: 2 }, e.type === 'expense' ? { v: e.amount, s: 3 } : '', e.note]);
    });
    const t = (v) => ({ v, s: 4 });
    rows.push([t('TOPLAM'), t(''), t(''), t(''), t(''), t(''), t(''), t(''), t(tot.chicks), t(tot.income), t(tot.expense), t(`Kâr/Zarar: ${tot.profit}`)]);

    const months = {};
    entries.forEach((e) => {
      const k = e.date.slice(0, 7);
      if (!months[k]) months[k] = [];
      months[k].push(e);
    });
    const mrows = [['Ay', 'Satılan yavru', 'Yavru geliri (₺)', 'Diğer gelir (₺)', 'Toplam gelir (₺)', 'Gider (₺)', 'Kâr / Zarar (₺)']];
    Object.keys(months).sort().forEach((k) => {
      const m = ledgerTotals(months[k]);
      mrows.push([`${TR_MONTHS_LONG[Number(k.slice(5, 7)) - 1]} ${k.slice(0, 4)}`, m.chicks, m.saleIncome, m.otherIncome, m.income, m.expense, { v: m.profit, s: m.profit < 0 ? 3 : 2 }]);
    });
    mrows.push([t('TOPLAM'), t(tot.chicks), t(tot.saleIncome), t(tot.otherIncome), t(tot.income), t(tot.expense), t(tot.profit)]);
    return [
      { name: 'Kasa Hareketleri', widths: [12, 14, 20, 26, 22, 10, 34, 18, 7, 12, 12, 26], rows },
      { name: 'Aylık Özet', widths: [16, 14, 16, 16, 16, 12, 16], rows: mrows }
    ];
  }

  async function deliverXlsx(blob, filename) {
    // Telefonda paylaşım menüsü açılır: "Excel'de aç" ya da "Dosyalara Kaydet" seçilir
    const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    if (coarse && typeof File === 'function' && navigator.canShare) {
      try {
        const file = new File([blob], filename, { type: XLSX_MIME });
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({ files: [file], title: filename });
          return;
        }
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }
    try {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      showToast('Excel dosyası indirildi.');
    } catch (_) {
      showToast('Dosya indirilemedi. Tarayıcıda açıp yeniden deneyin.');
    }
  }

  function exportKasa() {
    if (!ledgerEntries().length) { showToast('Kasada aktarılacak kayıt yok.'); return; }
    deliverXlsx(buildXlsx(kasaSheets()), `Uretim-Pro-Kasa-${todayIso()}.xlsx`);
  }

  async function exportExcel(species) {
    const all = visiblePairs();
    const list = species === 'all' ? SPECIES_ORDER : [species];
    const pairs = all.filter((p) => list.includes(p.speciesType));
    if (!pairs.length) {
      showToast(species === 'all' ? 'Aktarılacak çift yok.' : `${SPECIES_LABELS[species]} bölümünde çift yok.`);
      return;
    }
    const sheets = list.map((sp) => speciesSheet(sp, pairs.filter((p) => p.speciesType === sp)));
    sheets.push(chicksSheet(pairs), turSheet(pairs, list));
    if (species === 'all' && ledgerEntries().length) sheets.push(...kasaSheets());
    const blob = buildXlsx(sheets);
    const label = species === 'all' ? 'Tum-Kuslar' : SPECIES_LABELS[species];
    const filename = `Uretim-Pro-${label}-${todayIso()}.xlsx`;

    await deliverXlsx(blob, filename);
  }

  function renderRules() {
    if (el.rulesList.contains(document.activeElement)) return;
    el.rulesList.innerHTML = RULE_DEFS.map((d) => `
      <div class="rule-row">
        <label for="rule_${d.key}"><strong>${esc(d.label)}</strong><span>${esc(d.hint)}</span></label>
        <div class="stepper">
          <button type="button" data-act="rule-step" data-rule="${d.key}" data-step="-1" aria-label="${esc(d.label)} azalt">−</button>
          <input type="number" id="rule_${d.key}" data-change="rule" data-rule="${d.key}" value="${state.rules[d.key]}" min="${d.min}" max="${d.max}" inputmode="numeric">
          <button type="button" data-act="rule-step" data-rule="${d.key}" data-step="1" aria-label="${esc(d.label)} artır">+</button>
        </div>
        <span class="rule-unit">gün</span>
      </div>`).join('');
    const changed = RULE_DEFS.some((d) => state.rules[d.key] !== d.def);
    el.resetRulesBtn.classList.toggle('hidden', !changed);
  }

  function setRule(key, value) {
    const def = RULE_DEFS.find((d) => d.key === key);
    if (!def) return;
    const n = Math.min(def.max, Math.max(def.min, Math.round(Number(value) || def.def)));
    if (state.rules[key] === n) { renderRules(); return; }
    state.rules[key] = n;
    state.rules.updatedAt = nowIso();
    commit();
    renderAll();
  }

  /* ------------------------------- Kasa ------------------------------- */

  let kasaMode = 'month';            // 'month' | 'year' | 'all'
  let kasaYear = new Date().getFullYear();
  let kasaMonth = new Date().getMonth();   // 0-11

  function money(n) {
    const v = Math.round((Number(n) || 0) * 100) / 100;
    return `₺${Math.abs(v).toLocaleString('tr-TR', { minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 })}`;
  }

  function signedMoney(n) {
    return `${n < 0 ? '−' : '+'}${money(n)}`;
  }

  function ledgerEntries() {
    return state.ledger.filter((e) => !e.deleted);
  }

  function inKasaPeriod(e) {
    if (kasaMode === 'all') return true;
    if (kasaMode === 'year') return e.date.slice(0, 4) === String(kasaYear);
    return e.date.slice(0, 7) === `${kasaYear}-${String(kasaMonth + 1).padStart(2, '0')}`;
  }

  function ledgerTotals(list) {
    const t = { saleIncome: 0, otherIncome: 0, expense: 0, chicks: 0, sales: 0, incomes: 0, expenses: 0 };
    list.forEach((e) => {
      if (e.type === 'sale') { t.saleIncome += e.amount; t.chicks += e.count; t.sales += 1; }
      else if (e.type === 'income') { t.otherIncome += e.amount; t.incomes += 1; }
      else { t.expense += e.amount; t.expenses += 1; }
    });
    t.income = t.saleIncome + t.otherIncome;
    t.profit = t.income - t.expense;
    return t;
  }

  function entryTitle(e) {
    if (e.type === 'sale') return `${e.count} yavru satışı`;
    return e.desc || e.category || ENTRY_TYPES[e.type];
  }

  function entrySub(e) {
    if (e.type === 'sale') return [e.pairName, e.buyer].filter(Boolean).join(' · ') || 'Yavru satışı';
    return `${ENTRY_TYPES[e.type]} · ${e.category || 'Diğer'}`;
  }

  function kasaPeriodLabel() {
    if (kasaMode === 'all') return 'Tüm zamanlar';
    if (kasaMode === 'year') return String(kasaYear);
    return `${TR_MONTHS_LONG[kasaMonth]} ${kasaYear}`;
  }

  function renderKasa() {
    const all = ledgerEntries();
    const list = all.filter(inKasaPeriod).sort((a, b) => (a.date !== b.date ? (a.date < b.date ? 1 : -1) : (a.createdAt < b.createdAt ? 1 : -1)));
    const t = ledgerTotals(list);

    const incomeNote = [t.chicks ? `${t.chicks} yavru` : '', t.incomes ? `${t.incomes} diğer` : ''].filter(Boolean).join(' + ');
    let html = `
      <div class="segmented seg-3" id="kasaModeTabs" role="group" aria-label="Dönem">
        ${[['month', 'Aylık'], ['year', 'Yıllık'], ['all', 'Toplam']].map(([m, l]) => `<button type="button" class="seg-btn ${kasaMode === m ? 'active' : ''}" data-act="kasa-mode" data-mode="${m}">${l}</button>`).join('')}
      </div>
      <div class="kasa-period">
        ${kasaMode === 'all' ? '<span></span>' : '<button type="button" class="icon-btn" data-act="kasa-step" data-step="-1" aria-label="Önceki dönem">‹</button>'}
        <strong id="kasaPeriodLabel">${esc(kasaPeriodLabel())}</strong>
        ${kasaMode === 'all' ? '<span></span>' : '<button type="button" class="icon-btn" data-act="kasa-step" data-step="1" aria-label="Sonraki dönem">›</button>'}
      </div>
      <div class="kasa-hero">
        <span class="kasa-hero-label">${t.profit < 0 ? 'Zarar' : 'Kâr'}</span>
        <strong class="kasa-hero-value ${t.profit < 0 ? 'neg' : ''}" id="kasaProfit">${signedMoney(t.profit)}</strong>
        <div class="kasa-hero-two">
          <div><span>Gelir${incomeNote ? ` · ${incomeNote}` : ''}</span><b id="kasaIncome">${money(t.income)}</b></div>
          <div><span>Gider${t.expenses ? ` · ${t.expenses} kayıt` : ''}</span><b id="kasaExpense">${money(t.expense)}</b></div>
        </div>
      </div>
      <div class="kasa-actions">
        <button type="button" class="btn btn-primary" data-act="add-sale">+ Satış</button>
        <button type="button" class="btn btn-outline" data-act="add-income">+ Gelir</button>
        <button type="button" class="btn btn-outline" data-act="add-expense">+ Gider</button>
      </div>`;

    if (!all.length) {
      html += `
        <div class="empty-state">
          <h3>Kasa boş</h3>
          <p>Yavru sattığınızda <strong>+ Satış</strong>, harcama yaptığınızda <strong>+ Gider</strong> ile kaydedin. Kâr ve zarar kendiliğinden hesaplanır.</p>
        </div>`;
      el.kasaContent.innerHTML = html;
      return;
    }

    // Grafik: yıllıkta aylar, toplamda yıllar
    if (kasaMode !== 'month') {
      const buckets = [];
      if (kasaMode === 'year') {
        for (let m = 0; m < 12; m += 1) buckets.push({ label: TR_MONTHS[m][0], key: `${kasaYear}-${String(m + 1).padStart(2, '0')}`, inc: 0, exp: 0 });
        list.forEach((e) => {
          const b = buckets[Number(e.date.slice(5, 7)) - 1];
          if (e.type === 'expense') b.exp += e.amount; else b.inc += e.amount;
        });
      } else {
        const years = [...new Set(list.map((e) => e.date.slice(0, 4)))].sort();
        years.forEach((y) => buckets.push({ label: y, key: y, inc: 0, exp: 0 }));
        list.forEach((e) => {
          const b = buckets.find((x) => x.key === e.date.slice(0, 4));
          if (e.type === 'expense') b.exp += e.amount; else b.inc += e.amount;
        });
      }
      const max = Math.max(1, ...buckets.map((b) => Math.max(b.inc, b.exp)));
      if (buckets.length) {
        html += `
          <div class="card kasa-card">
            <h2>${kasaMode === 'year' ? 'Aylara göre gelir ve gider' : 'Yıllara göre gelir ve gider'}</h2>
            <div class="kasa-legend"><span><i class="inc"></i>Gelir</span><span><i class="exp"></i>Gider</span></div>
            <div class="kasa-bars" role="img" aria-label="Gelir ve gider grafiği">
              ${buckets.map((b) => `<div title="${esc(b.label)}: gelir ${money(b.inc)}, gider ${money(b.exp)}"><u class="inc" style="height:${Math.round((b.inc / max) * 100)}%"></u><u class="exp" style="height:${Math.round((b.exp / max) * 100)}%"></u></div>`).join('')}
            </div>
            <div class="kasa-bars-x">${buckets.map((b) => `<span>${esc(b.label)}</span>`).join('')}</div>
          </div>`;
      }
    }

    // Giderlerin dağılımı
    const cats = {};
    list.forEach((e) => { if (e.type === 'expense') cats[e.category || 'Diğer'] = (cats[e.category || 'Diğer'] || 0) + e.amount; });
    const catList = Object.entries(cats).sort((a, b) => b[1] - a[1]);
    if (catList.length) {
      const top = catList[0][1] || 1;
      html += `
        <div class="card kasa-card">
          <h2>Giderler nereye gitti?</h2>
          ${catList.map(([name, sum]) => `<div class="kasa-cat"><span>${esc(name)}</span><div><u style="width:${Math.max(3, Math.round((sum / top) * 100))}%"></u></div><b>${money(sum)}</b></div>`).join('')}
        </div>`;
    }

    html += `<h2 class="section-title">Hareketler <span class="badge">${list.length}</span></h2>`;
    if (list.length) {
      html += `<div class="list-card">${list.map((e) => {
        const dt = parseIsoDate(e.date);
        return `
          <div class="list-row" data-act="edit-entry" data-id="${esc(e.id)}" role="button" tabindex="0">
            <div class="date-tile"><strong>${dt.getDate()}</strong><span>${TR_MONTHS[dt.getMonth()]}${kasaMode === 'all' ? ` ${String(dt.getFullYear()).slice(2)}` : ''}</span></div>
            <div class="row-body"><span class="row-title">${esc(entryTitle(e))}</span><span class="row-sub">${esc(entrySub(e))}</span></div>
            <span class="kasa-amount ${e.type === 'expense' ? 'neg' : 'pos'}">${e.type === 'expense' ? '−' : '+'}${money(e.amount)}</span>
          </div>`;
      }).join('')}</div>`;
    } else {
      html += '<p class="hint-text">Bu dönemde kayıt yok.</p>';
    }
    html += '<button type="button" class="btn btn-outline w-full mt-12" data-act="export-kasa">Kasayı Excel\'e Aktar</button>';
    el.kasaContent.innerHTML = html;
  }

  // ---- Yavru satışı ----
  let saleDraft = null;   // { pairId, clutchId, selected: Set, unringed }

  function sellableClutches() {
    const out = [];
    [...visiblePairs()].sort(byCage).forEach((p) => {
      p.clutches.forEach((c, i) => {
        if (remainingChicks(c) > 0) out.push({ pair: p, clutch: c, no: i + 1 });
      });
    });
    return out;
  }

  function saleContext() {
    if (!saleDraft) return null;
    const pair = findPair(saleDraft.pairId);
    const clutch = pair && pair.clutches.find((c) => c.id === saleDraft.clutchId);
    return clutch ? { pair, clutch } : null;
  }

  function renderSaleDynamic() {
    const ctx = saleContext();
    if (!ctx) {
      el.saleChicksBox.innerHTML = '<p class="muted-text">Satılabilecek yavru yok. Önce bir turda yavru sayısını girin.</p>';
      el.saleTotalBox.classList.add('hidden');
      el.saleHint.textContent = '';
      return;
    }
    const { pair, clutch } = ctx;
    const liveRinged = clutch.chicks.filter((y) => !isChickSold(clutch, y.id));
    const maxUnringed = Math.max(0, remainingChicks(clutch) - liveRinged.length);
    saleDraft.unringed = Math.min(saleDraft.unringed, maxUnringed);
    const count = saleDraft.selected.size + saleDraft.unringed;

    el.saleChicksBox.innerHTML = `
      ${liveRinged.length ? `<div class="pick-chips">${liveRinged.map((y) => `<button type="button" class="pick-chip ${saleDraft.selected.has(y.id) ? 'active' : ''}" data-act="sale-toggle" data-chick="${esc(y.id)}" aria-pressed="${saleDraft.selected.has(y.id)}">${esc(y.ring)}</button>`).join('')}</div>` : ''}
      ${maxUnringed > 0 ? `
        <div class="rule-row sale-unringed">
          <label><strong>Bileziksiz yavru</strong><span>Kafeste ${maxUnringed} bileziksiz yavru var</span></label>
          <div class="stepper">
            <button type="button" data-act="sale-step" data-step="-1" aria-label="Azalt">−</button>
            <input type="number" id="saleUnringedInput" value="${saleDraft.unringed}" min="0" max="${maxUnringed}" readonly aria-label="Bileziksiz yavru adedi">
            <button type="button" data-act="sale-step" data-step="1" aria-label="Artır">+</button>
          </div>
        </div>` : ''}`;

    const price = Math.max(0, Number(el.salePriceInput.value) || 0);
    el.saleTotalBox.classList.toggle('hidden', count === 0);
    el.saleTotalBox.innerHTML = `<span>${count} yavru × ${money(price)}</span><b>${money(count * price)}</b>`;
    const left = remainingChicks(clutch);
    el.saleHint.textContent = count
      ? `Kaydedince ${count} yavru ${cageInfoOf(pair).name} kafesinden düşer (${left} → ${left - count} yavru) ve ${money(count * price)} kasaya gelir olarak eklenir.`
      : 'Satılan yavruları işaretleyin.';
  }

  function openSaleForm(preset = {}) {
    el.saleForm.reset();
    const options = sellableClutches();
    el.saleIdInput.value = '';
    el.saleSheetTitle.textContent = 'Yavru Satışı';
    el.saleSubmitBtn.textContent = 'Satışı Kaydet';
    el.deleteSaleBtn.classList.add('hidden');
    el.saleClutchSelect.disabled = false;
    el.saleClutchSelect.innerHTML = options.length
      ? options.map((o) => `<option value="${esc(o.pair.id)}|${esc(o.clutch.id)}">${esc(cageInfoOf(o.pair).name)} · ${esc(o.pair.name)}${o.pair.clutches.length > 1 ? ` · ${o.no}. tur` : ''} (${remainingChicks(o.clutch)} yavru)</option>`).join('')
      : '<option value="">Satılabilecek yavru yok</option>';
    let chosen = options.find((o) => o.pair.id === preset.id && o.clutch.id === preset.clutch) || options.find((o) => o.pair.id === preset.id) || options[0];
    if (chosen) el.saleClutchSelect.value = `${chosen.pair.id}|${chosen.clutch.id}`;
    saleDraft = chosen ? { pairId: chosen.pair.id, clutchId: chosen.clutch.id, selected: new Set(), unringed: 0 } : null;
    el.saleDateInput.value = todayIso();
    el.saleDateInput.max = todayIso();
    el.saleSubmitBtn.disabled = !chosen;
    renderSaleDynamic();
    openSheet(el.saleSheet);
  }

  function openSaleEdit(entry) {
    el.saleForm.reset();
    saleDraft = null;
    el.saleIdInput.value = entry.id;
    el.saleSheetTitle.textContent = 'Satışı Düzenle';
    el.saleSubmitBtn.textContent = 'Kaydet';
    el.saleSubmitBtn.disabled = false;
    el.deleteSaleBtn.classList.remove('hidden');
    el.saleClutchSelect.innerHTML = `<option>${esc([entry.cage, entry.pairName].filter(Boolean).join(' · ') || 'Silinmiş çift')}</option>`;
    el.saleClutchSelect.disabled = true;
    const bare = entry.count - entry.rings.length;
    el.saleChicksBox.innerHTML = `<div class="pick-chips">${entry.rings.map((r) => `<span class="pick-chip active static">${esc(r)}</span>`).join('')}${bare > 0 ? `<span class="pick-chip active static">Bileziksiz ${bare}</span>` : ''}</div>`;
    el.salePriceInput.value = entry.unitPrice || (entry.count ? Math.round((entry.amount / entry.count) * 100) / 100 : '');
    el.saleDateInput.value = entry.date;
    el.saleDateInput.max = todayIso();
    el.saleBuyerInput.value = entry.buyer;
    el.saleNoteInput.value = entry.note;
    const price = Number(el.salePriceInput.value) || 0;
    el.saleTotalBox.classList.remove('hidden');
    el.saleTotalBox.innerHTML = `<span>${entry.count} yavru × ${money(price)}</span><b>${money(entry.count * price)}</b>`;
    el.saleHint.textContent = 'Satılan yavruları değiştirmek için bu kaydı silip yeniden girin. Silince yavrular kafese geri döner.';
    openSheet(el.saleSheet);
  }

  // ---- Gider / diğer gelir ----
  let entryType = 'expense';
  let entryCat = EXPENSE_CATS[0];

  function renderEntryForm() {
    el.entryTypeTabs.querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('active', b.dataset.type === entryType));
    const cats = entryType === 'expense' ? EXPENSE_CATS : INCOME_CATS;
    if (!cats.includes(entryCat)) entryCat = cats[0];
    el.entryCatLabel.textContent = entryType === 'expense' ? 'Nereye harcandı?' : 'Gelirin türü';
    el.entryCatBox.innerHTML = cats.map((c) => `<button type="button" class="pick-chip ${c === entryCat ? 'active' : ''}" data-act="entry-cat" data-cat="${esc(c)}" aria-pressed="${c === entryCat}">${esc(c)}</button>`).join('');
    const editing = Boolean(el.entryIdInput.value);
    el.entrySubmitBtn.textContent = editing ? 'Kaydet' : (entryType === 'expense' ? 'Gideri Kaydet' : 'Geliri Kaydet');
  }

  function openEntryForm(type, entry = null) {
    el.entryForm.reset();
    entryType = entry ? entry.type : type;
    entryCat = entry ? entry.category : (entryType === 'expense' ? EXPENSE_CATS[0] : INCOME_CATS[0]);
    el.entryIdInput.value = entry ? entry.id : '';
    el.entrySheetTitle.textContent = entry ? 'Kaydı Düzenle' : 'Yeni Kayıt';
    el.entryAmountInput.value = entry ? entry.amount : '';
    el.entryDescInput.value = entry ? entry.desc : '';
    el.entryDateInput.value = entry ? entry.date : todayIso();
    el.entryDateInput.max = todayIso();
    el.deleteEntryBtn.classList.toggle('hidden', !entry);
    renderEntryForm();
    openSheet(el.entrySheet);
  }

  function deleteEntry(entry, sheet) {
    const sale = entry.type === 'sale';
    openConfirm('Kaydı Sil', sale ? `Bu satış silinsin mi? ${entry.count} yavru kafese geri döner ve ${money(entry.amount)} gelirden düşülür.` : `"${entryTitle(entry)}" kaydı (${money(entry.amount)}) silinsin mi?`, () => {
      entry.deleted = true;
      entry.updatedAt = nowIso();
      commit();
      closeSheet(sheet);
      renderAll();
      showToast(sale ? 'Satış silindi, yavrular kafese döndü.' : 'Kayıt silindi.');
    }, 'Sil');
  }

  /* ------------------------------ Kafesler ---------------------------- */

  let openCageKey = null;

  function hasChicks(clutch) {
    return Boolean(clutch && (clutch.chickCount > 0 || clutch.hatchDate));
  }

  // Yavrusu çıkmış ve hepsi satılmamış
  function hasLiveChicks(clutch) {
    return hasChicks(clutch) && !isSoldOut(clutch);
  }

  // "3", "K3", "Kafes 3", "kafes 3" aynı kafestir; "Kafes 1 / Tava A" gibi özel adlar olduğu gibi kalır
  function cageInfoOf(pair) {
    const name = pair.cage.trim();
    const nums = name.match(/\d+/g);
    const rest = name.replace(/\d+/g, '').replace(/[\s.\-_#:]/g, '').toLocaleLowerCase('tr');
    if (nums && nums.length === 1 && (rest === '' || rest === 'k' || rest === 'kafes')) {
      const num = Number(nums[0]);
      return { key: `n:${num}`, name: `Kafes ${num}`, num };
    }
    return { key: `t:${name.toLocaleLowerCase('tr')}`, name, num: nums ? Number(nums[0]) : null };
  }

  // 'takildi' | 'takilmadi' | 'yok' (yavru yok)
  function ringStateOf(pairs) {
    const withChicks = pairs.map(currentClutch).filter(hasLiveChicks);
    if (!withChicks.length) return 'yok';
    return withChicks.every((c) => c.ringed) ? 'takildi' : 'takilmadi';
  }

  // Kafes numarasına göre sıralı kafes listesi (1, 2, 3 … 10, 11; numarasızlar sonda)
  function getCages() {
    const map = new Map();
    // Kafes içinde çiftler eklenme sırasıyla (eski olan üstte)
    [...visiblePairs()].sort((x, y) => (x.createdAt < y.createdAt ? -1 : x.createdAt > y.createdAt ? 1 : 0)).forEach((p) => {
      const info = cageInfoOf(p);
      if (!map.has(info.key)) map.set(info.key, { ...info, pairs: [] });
      map.get(info.key).pairs.push(p);
    });
    return [...map.values()].sort((a, b) => {
      if (a.num !== null && b.num !== null && a.num !== b.num) return a.num - b.num;
      if ((a.num === null) !== (b.num === null)) return a.num === null ? 1 : -1;
      return a.name.localeCompare(b.name, 'tr', { numeric: true });
    });
  }

  const RING_LABELS = { takildi: 'Bilezik takıldı', takilmadi: 'Bilezik takılmadı', yok: 'Yavru yok' };

  function ringToggleHtml(pair, clutch) {
    const attrs = `data-act="set-ringed" data-id="${esc(pair.id)}" data-clutch="${esc(clutch.id)}"`;
    return `
      <div class="segmented seg-2 ring-toggle" role="group" aria-label="Bilezik durumu">
        <button type="button" class="seg-btn no ${clutch.ringed ? '' : 'active'}" ${attrs} data-value="0">Bilezik takılmadı</button>
        <button type="button" class="seg-btn yes ${clutch.ringed ? 'active' : ''}" ${attrs} data-value="1">Bilezik takıldı</button>
      </div>`;
  }

  // Kafesin rengi: 'yavru' (yeşil) | 'yumurta' (kırmızı, henüz çıkmadı) | 'bos' (beyaz)
  function cageSummary(cage) {
    let chicks = 0;
    let sold = 0;
    let eggs = 0;
    let age = null;
    let incubating = null;
    let live = false;
    cage.pairs.forEach((p) => {
      const c = currentClutch(p);
      if (!c) return;
      if (hasChicks(c)) {
        sold += soldCount(c);
        if (!hasLiveChicks(c)) return;
        live = true;
        chicks += remainingChicks(c);
        const a = chickAge(p);
        if (a && (age === null || a.days > age)) age = a.days;
      } else if (c.eggCount > 0 || c.incubationStartDate) {
        eggs += c.eggCount;
        const pr = getProgress(p);
        if (pr && pr.cls === 'kulucka') incubating = pr.value;
      }
    });
    const first = cage.pairs[0];
    const sameSpecies = cage.pairs.every((p) => p.speciesType === first.speciesType);
    const info = {
      species: sameSpecies ? SPECIES_LABELS[first.speciesType] : 'Karışık',
      speciesCls: sameSpecies ? `sp-${first.speciesType}` : 'sp-mixed',
      name: cage.pairs.length === 1 ? first.name : `${cage.pairs.length} çift`
    };
    if (live) {
      const ageText = age !== null ? `${age} günlük` : '';
      return { ...info, kind: 'yavru', line1: `${chicks} yavru`, line2: ageText, line3: sold ? `${sold} satıldı` : '', ring: ringStateOf(cage.pairs) };
    }
    if (eggs > 0 || incubating) {
      return { ...info, kind: 'yumurta', line1: eggs > 0 ? `${eggs} yumurta` : 'Yumurtada', line2: incubating ? `Kuluçka ${incubating}` : '', ring: 'yok' };
    }
    // Yavruların hepsi satıldıysa kafes boş sayılır
    if (sold > 0) return { ...info, kind: 'bos', line1: 'Satıldı', line2: `${sold} yavru`, ring: 'yok' };
    const pr = cage.pairs.length === 1 ? getProgress(first) : null;
    return { ...info, kind: 'bos', line1: pr ? pr.label.replace('. gün', '') : STATUS_LABELS[first.status], line2: '', ring: 'yok' };
  }

  function renderCages() {
    const cages = getCages();
    if (!cages.length) {
      el.cagesContent.innerHTML = `
        <div class="empty-state">
          <h3>Henüz kafes yok</h3>
          <p>Çift eklerken yazdığınız kafes numaraları burada sırayla görünür.</p>
          <button type="button" class="btn btn-primary" data-act="add-pair">+ Çift Ekle</button>
        </div>`;
      return;
    }
    const counts = { yavru: 0, yumurta: 0, bos: 0 };
    const tiles = cages.map((cage) => {
      const sum = cageSummary(cage);
      counts[sum.kind] += 1;
      const band = sum.ring === 'yok' ? '' : `<span class="cage-band ${sum.ring}">${sum.ring === 'takildi' ? 'Bilezik takıldı' : 'Bilezik takılmadı'}</span>`;
      return `
        <button type="button" class="cage-cell" data-act="open-cage" data-cage="${esc(cage.key)}" aria-label="${esc(cage.name)}, ${esc(sum.name)}, ${esc(sum.line1)}">
          <span class="cage-tile cage-${sum.kind}">
            <span class="cage-top"><strong>${cage.num !== null ? cage.num : esc(cage.name.slice(0, 4))}</strong><i class="species-dot ${sum.speciesCls}"></i></span>
            <span class="cage-species">${esc(sum.species)}</span>
            <span class="cage-name">${esc(sum.name)}</span>
            <span class="cage-l1">${esc(sum.line1)}</span>
            <span class="cage-l2">${esc(sum.line2)}</span>
            ${sum.line3 ? `<span class="cage-l2">${esc(sum.line3)}</span>` : ''}
          </span>
          ${band}
        </button>`;
    }).join('');
    el.cagesContent.innerHTML = `
      <div class="cage-legend">
        <span><i class="cage-dot cage-yavru"></i>Yavru var ${counts.yavru}</span>
        <span><i class="cage-dot cage-yumurta"></i>Yumurtada ${counts.yumurta}</span>
        <span><i class="cage-dot cage-bos"></i>Boş ${counts.bos}</span>
      </div>
      <div class="cage-grid">${tiles}</div>`;
  }

  function renderCageSheet() {
    if (!openCageKey) return;
    const cage = getCages().find((c) => c.key === openCageKey);
    if (!cage) { closeSheet(el.cageSheet); return; }
    el.cageTitle.textContent = cage.name;
    el.cageSub.textContent = RING_LABELS[ringStateOf(cage.pairs)];

    el.cageBody.innerHTML = cage.pairs.map((pair) => {
      const clutch = currentClutch(pair);
      const age = chickAge(pair);
      let chicks;
      if (hasChicks(clutch)) {
        const liveRings = clutch.chicks.filter((y) => !isChickSold(clutch, y.id));
        const sold = soldCount(clutch);
        const rings = liveRings.length
          ? `<div class="ring-chips">${liveRings.map((y) => `<span class="ring-chip static">${esc(y.ring)}</span>`).join('')}</div>`
          : (hasLiveChicks(clutch) ? '<p class="muted-text">Bilezik numarası girilmedi.</p>' : '');
        chicks = `
          <div class="stats-grid">
            <div class="stat-box"><strong>${remainingChicks(clutch)}</strong><span>Yavru</span></div>
            <div class="stat-box"><strong>${age ? age.days : '–'}</strong><span>Günlük</span></div>
            <div class="stat-box"><strong>${sold}</strong><span>Satıldı</span></div>
          </div>
          ${rings}
          ${hasLiveChicks(clutch) ? ringToggleHtml(pair, clutch) : '<p class="muted-text">Bu turun yavrularının hepsi satıldı.</p>'}
          ${hasLiveChicks(clutch) ? `<button type="button" class="btn btn-sm btn-primary w-full" data-act="add-sale" data-id="${esc(pair.id)}" data-clutch="${esc(clutch.id)}">Yavru Sat</button>` : ''}`;
      } else {
        const progress = getProgress(pair);
        chicks = `<p class="muted-text">${progress ? esc(progress.label) + '. ' : ''}Bu çiftte şu an yavru yok.</p>`;
      }
      return `
        <div class="cage-pair">
          <div class="pair-card-top">
            <div class="pair-title-wrap">
              <h3 class="pair-title">${speciesTag(pair)}${esc(pair.name)}</h3>
              <p class="pair-sub">${esc([SPECIES_LABELS[pair.speciesType], pair.mutation].filter(Boolean).join(' • '))}</p>
            </div>
            <span class="status-pill status-${pair.status}">${STATUS_LABELS[pair.status]}</span>
          </div>
          <div class="parents">
            <div><span class="meta-label">Baba (erkek)</span><span class="meta-value">${esc(pair.maleRing || '—')}</span></div>
            <div><span class="meta-label">Anne (dişi)</span><span class="meta-value">${esc(pair.femaleRing || '—')}</span></div>
          </div>
          ${chicks}
          <button type="button" class="btn btn-sm btn-outline w-full" data-act="open-pair" data-id="${esc(pair.id)}">Çift Detayını Aç</button>
        </div>`;
    }).join('');
  }

  function openCage(key) {
    openCageKey = key;
    renderCageSheet();
    if (openCageKey) {
      openSheet(el.cageSheet);
      el.cageBody.scrollTop = 0;
    }
  }

  function renderAll() {
    applyTheme();
    renderStorageBanner();
    renderHeader();
    renderToday();
    renderPairs();
    renderCare();
    renderCages();
    renderKasa();
    renderSettings();
    renderDetail();
    renderCageSheet();
  }

  /* --------------------- Google E-Tablo Eşitleme --------------------- */

  function fatalError(message) {
    const err = new Error(message);
    err.fatal = true;   // otomatik yeniden deneme işe yaramaz (ayar hatası)
    return err;
  }

  async function api(action, extra = {}) {
    let resp;
    try {
      resp = await fetch(sheetConfig.url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ key: sheetConfig.key || '', action, ...extra })
      });
    } catch (_) {
      throw new Error('Bağlantı kurulamadı.');
    }
    if (!resp.ok) throw new Error(`Sunucu yanıtı HTTP ${resp.status}.`);
    let data;
    try {
      data = await resp.json();
    } catch (_) {
      throw fatalError('Geçersiz yanıt. /exec adresini ve dağıtım erişiminin "Herkes" olduğunu kontrol edin.');
    }
    if (!data || !data.api) {
      throw fatalError('Apps Script kodu eski sürüm. Yeni google-apps-script.gs dosyasını yapıştırıp "Yeni sürüm" olarak yeniden dağıtın.');
    }
    if (!data.ok && !data.conflict) throw fatalError(data.error || 'Bilinmeyen hata.');
    return data;
  }

  function exportableState(s) {
    return {
      version: DATA_VERSION,
      isSample: false,
      epoch: s.epoch || '',
      updatedAt: s.updatedAt,
      pairs: s.pairs,
      routines: s.routines,
      careLogs: s.careLogs,
      kurPlan: s.kurPlan,
      rules: s.rules,
      ledger: s.ledger
    };
  }

  async function syncNow(silent = true) {
    if (!sheetConfig.url) return false;
    if (syncInFlight) { syncQueued = true; return false; }
    if (!isOnline()) {
      renderCloudStatus();
      if (!silent) showToast('Çevrimdışısınız. İnternet gelince otomatik eşitlenecek.');
      return false;
    }
    clearTimeout(syncTimer);
    clearTimeout(retryTimer);
    syncInFlight = true;
    syncStatus = 'syncing';
    syncLastError = '';
    renderCloudStatus();

    let ok = false;
    let message = '';
    try {
      let cloud = await api('pull');
      for (let attempt = 0; attempt < 4; attempt += 1) {
        const seqAtStart = changeSeq;
        const local = state;
        let merged;
        let needPush;

        if (cloud.empty || !cloud.state) {
          merged = local;
          needPush = !local.isSample;
          if (local.isSample) message = 'Bağlandı. İlk kaydınızda veriler E-Tabloya gönderilecek.';
        } else {
          const cloudState = normalizeState(cloud.state);
          cloudState.isSample = false;
          if (local.isSample) {
            merged = cloudState;
            needPush = false;
          } else {
            merged = mergeStates(local, cloudState);
            needPush = contentKey(merged) !== contentKey(cloudState) || cloud.state.version !== DATA_VERSION;
          }
        }

        if (needPush) {
          const res = await api('push', { state: exportableState(merged), baseRev: cloud.rev || '' });
          if (res.conflict) {
            // Bu arada başka bir cihaz yazmış: onun verisiyle yeniden birleştir
            cloud = res;
            continue;
          }
          sheetConfig.lastRev = res.rev || '';
          lastCalendarNote = res.calendar || '';
        } else {
          sheetConfig.lastRev = cloud.rev || '';
        }

        if (seqAtStart === changeSeq) {
          state = merged;
          sheetConfig.pendingPush = false;
        } else {
          // Eşitleme sürerken kullanıcı değişiklik yaptı: kaybetme, tekrar eşitle
          state = mergeStates(state, merged);
          syncQueued = true;
        }
        persistState();
        ok = true;
        break;
      }
      if (!ok) throw new Error('Aynı anda çok fazla değişiklik var, birazdan yeniden denenecek.');

      sheetConfig.lastSyncAt = nowIso();
      saveSheetConfig();
      syncStatus = 'ok';
      retryCount = 0;
      renderAll();
      if (!silent) showToast(message || 'Eşitlendi.');
    } catch (err) {
      syncStatus = 'error';
      syncLastError = err && err.message ? err.message : 'Ağ hatası.';
      renderCloudStatus();
      if (!silent) showToast(`Eşitlenemedi: ${syncLastError}`);
      // Geçici hatalarda aralıklarla kendiliğinden yeniden dene
      if (!(err && err.fatal) && sheetConfig.autoSync) {
        const wait = RETRY_MS[Math.min(retryCount, RETRY_MS.length - 1)];
        retryCount += 1;
        retryTimer = setTimeout(() => syncNow(true), wait);
      }
    } finally {
      syncInFlight = false;
      if (syncQueued) {
        syncQueued = false;
        if (syncStatus !== 'error') scheduleSync(300);
      }
    }
    return ok;
  }

  function scheduleSync(delay = 800) {
    clearTimeout(syncTimer);
    syncTimer = setTimeout(() => {
      if (sheetConfig.url && sheetConfig.autoSync) syncNow(true);
    }, delay);
  }

  // Açıkken dakikada bir: diğer cihaz bir şey yazmış mı? (yalnızca küçük bir sürüm denetimi)
  async function pollCloud() {
    if (!sheetConfig.url || !sheetConfig.autoSync || syncInFlight) return;
    if (document.visibilityState !== 'visible' || !isOnline()) return;
    if (syncStatus === 'error') return;
    if (sheetConfig.pendingPush) { syncNow(true); return; }
    try {
      const res = await api('check');
      if ((res.rev || '') !== (sheetConfig.lastRev || '')) {
        syncNow(true);
      } else {
        sheetConfig.lastSyncAt = nowIso();
        saveSheetConfig();
        renderCloudStatus();
      }
    } catch (_) {
      // sessiz geç; asıl eşitleme hatayı gösterir
    }
  }

  setInterval(pollCloud, POLL_MS);

  // Menü geçişlerinde de denetle (art arda dokunuşlarda en fazla 4 saniyede bir)
  let booted = false;
  let lastNavCheckAt = 0;
  function checkOnNavigate() {
    if (!booted || Date.now() - lastNavCheckAt < 4000) return;
    lastNavCheckAt = Date.now();
    pollCloud();
  }

  /* ------------------------ Paneller (Sheet) ------------------------- */

  function openSheet(sheet) {
    sheet.classList.remove('hidden');
  }

  function closeSheet(sheet) {
    sheet.classList.add('hidden');
    if (sheet === el.detailSheet) detailPairId = null;
    if (sheet === el.cageSheet) openCageKey = null;
    if (sheet === el.confirmSheet) confirmCallback = null;
  }

  function closeAllSheets() {
    document.querySelectorAll('.sheet-backdrop:not(.hidden)').forEach(closeSheet);
  }

  function topOpenSheet() {
    const open = Array.from(document.querySelectorAll('.sheet-backdrop:not(.hidden)'));
    return open.length ? open[open.length - 1] : null;
  }

  function switchTab(tabName, view) {
    if (!TAB_TITLES[tabName]) return;
    activeTab = tabName;
    if (tabName === 'care' && view) careView = view;
    closeAllSheets();
    document.querySelectorAll('.tab-panel').forEach((panel) => {
      panel.classList.toggle('active', panel.id === `tab-${tabName}`);
    });
    document.querySelectorAll('.nav-item').forEach((btn) => {
      const on = btn.dataset.tab === tabName;
      btn.classList.toggle('active', on);
      if (on) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    });
    el.addPairFab.classList.toggle('hidden', tabName !== 'pairs');
    el.settingsBtn.classList.toggle('active', tabName === 'settings');
    renderHeader();
    if (tabName === 'care') renderCare();
    window.scrollTo(0, 0);
    checkOnNavigate();
  }

  function openConfirm(title, message, onConfirm, okLabel = 'Evet, Onayla') {
    el.confirmTitle.textContent = title;
    el.confirmMessage.textContent = message;
    el.confirmOkBtn.textContent = okLabel;
    confirmCallback = onConfirm;
    openSheet(el.confirmSheet);
  }

  function openDetail(pairId) {
    if (!findPair(pairId)) return;
    detailPairId = pairId;
    renderDetail();
    openSheet(el.detailSheet);
    el.detailBody.scrollTop = 0;
  }

  function openPairForm(pair = null) {
    el.pairForm.reset();
    if (pair) {
      el.pairSheetTitle.textContent = 'Çifti Düzenle';
      el.pairIdInput.value = pair.id;
      el.pairNameInput.value = pair.name;
      el.pairCageInput.value = pair.cage;
      el.pairSpeciesInput.value = pair.speciesType;
      el.pairMutationInput.value = pair.mutation;
      el.maleRingInput.value = pair.maleRing;
      el.femaleRingInput.value = pair.femaleRing;
      el.pairNotesInput.value = pair.notes;
      el.pairNewDates.classList.add('hidden');
      el.deletePairBtn.classList.remove('hidden');
    } else {
      el.pairSheetTitle.textContent = 'Yeni Çift';
      el.pairIdInput.value = '';
      el.pairSpeciesInput.value = prefs.species;
      el.pairNewDates.classList.remove('hidden');
      el.deletePairBtn.classList.add('hidden');
    }
    openSheet(el.pairSheet);
  }

  function openClutchForm(pair, clutch = null, preset = {}) {
    el.clutchForm.reset();
    el.clutchPairIdInput.value = pair.id;
    if (clutch) {
      const no = pair.clutches.indexOf(clutch) + 1;
      el.clutchSheetTitle.textContent = `${no}. Tur`;
      el.clutchIdInput.value = clutch.id;
      el.clutchIncubationInput.value = clutch.incubationStartDate;
      el.clutchHatchInput.value = clutch.hatchDate || preset.hatchDate || '';
      el.clutchEggInput.value = clutch.eggCount || '';
      el.clutchFertileInput.value = clutch.fertileCount || '';
      el.clutchChickInput.value = clutch.chickCount || '';
      el.clutchNoteInput.value = clutch.note;
      el.clutchClosedInput.checked = clutch.closed;
      el.clutchClosedRow.classList.remove('hidden');
      el.deleteClutchBtn.classList.remove('hidden');
    } else {
      el.clutchSheetTitle.textContent = `${pair.clutches.length + 1}. Turu Başlat`;
      el.clutchIdInput.value = '';
      el.clutchClosedRow.classList.add('hidden');
      el.deleteClutchBtn.classList.add('hidden');
    }
    openSheet(el.clutchSheet);
  }

  /* ----------------------------- Eylemler ---------------------------- */

  function applyStatus(pair, status) {
    pair.status = status;
    if (status === 'kur') {
      // Yeni bir kür dönemi: önceki bitmişse veya hiç yoksa bugünden başlat
      const stale = !pair.kurStart || diffDaysIso(todayIso(), pair.kurStart) >= KUR_DAYS;
      if (stale) pair.kurStart = todayIso();
    }
    touchPair(pair);
  }

  function setStatus(pair, status, toast = true) {
    if (!STATUS_LABELS[status] || pair.status === status) return;
    applyStatus(pair, status);
    commit();
    renderAll();
    if (toast) showToast(`${pair.name}: ${STATUS_LABELS[status]}`);
  }

  function toggleRoutine(routineId) {
    const day = state.careLogs[selectedCareDate] || (state.careLogs[selectedCareDate] = {});
    day[routineId] = { d: isDone(selectedCareDate, routineId) ? 0 : 1, t: nowIso() };
    commit();
    renderCare();
    renderToday();
  }

  function findClutch(d) {
    const pair = findPair(d.id);
    const clutch = pair && pair.clutches.find((x) => x.id === d.clutch);
    return clutch ? { pair, clutch } : null;
  }

  const actions = {
    nav: (d) => switchTab(d.tab, d.view),
    'add-pair': () => openPairForm(),
    'clear-search': () => {
      searchQuery = '';
      el.pairSearchInput.value = '';
      el.clearSearchBtn.classList.add('hidden');
      renderPairs();
    },
    'open-pair': (d) => openDetail(d.id),
    'edit-pair': (d) => { const p = findPair(d.id); if (p) openPairForm(p); },
    'set-status': (d) => { const p = findPair(d.id); if (p) setStatus(p, d.status); },
    'new-clutch': (d) => { const p = findPair(d.id); if (p) openClutchForm(p); },
    'edit-clutch': (d) => { const c = findClutch(d); if (c) openClutchForm(c.pair, c.clutch); },
    'del-chick': (d) => {
      const c = findClutch(d);
      const chick = c && c.clutch.chicks.find((y) => y.id === d.chick);
      if (!chick) return;
      if (isChickSold(c.clutch, chick.id)) {
        showToast('Bu yavru satılmış. Önce Kasa\'daki satış kaydını silin.');
        return;
      }
      openConfirm('Bileziği Sil', `${chick.ring} numaralı yavru kaydı silinsin mi?`, () => {
        c.clutch.chicks = c.clutch.chicks.filter((y) => y.id !== chick.id);
        touchPair(c.pair);
        commit();
        renderAll();
      }, 'Sil');
    },
    'sug-kulucka': (d) => { const p = findPair(d.id); if (p) setStatus(p, 'kulucka'); },
    'sug-hazirlik': (d) => { const p = findPair(d.id); if (p) setStatus(p, 'hazirlik'); },
    'sug-yavru': (d) => {
      const p = findPair(d.id);
      const c = p && currentClutch(p);
      if (!c) return;
      openClutchForm(p, c, { hatchDate: todayIso() });
      showToast('Çıkış tarihini ve yavru sayısını girip kaydedin.');
    },
    'sug-kur': (d) => {
      const p = findPair(d.id);
      if (!p) return;
      const c = currentClutch(p);
      if (c) c.closed = true;
      p.kurStart = '';
      applyStatus(p, 'kur');
      commit();
      renderAll();
      showToast(`${p.name} küre alındı, tur kapatıldı.`);
    },
    'sug-newclutch': (d) => { const p = findPair(d.id); if (p) openClutchForm(p); },
    'toggle-routine': (d) => toggleRoutine(d.id),
    'open-cage': (d) => openCage(d.cage),
    'add-sale': (d) => openSaleForm({ id: d.id, clutch: d.clutch }),
    'add-income': () => openEntryForm('income'),
    'add-expense': () => openEntryForm('expense'),
    'edit-entry': (d) => {
      const entry = ledgerEntries().find((e) => e.id === d.id);
      if (!entry) return;
      if (entry.type === 'sale') openSaleEdit(entry); else openEntryForm(entry.type, entry);
    },
    'kasa-mode': (d) => { kasaMode = d.mode; renderKasa(); },
    'kasa-step': (d) => {
      const step = Number(d.step);
      if (kasaMode === 'year') kasaYear += step;
      else {
        kasaMonth += step;
        if (kasaMonth < 0) { kasaMonth = 11; kasaYear -= 1; }
        if (kasaMonth > 11) { kasaMonth = 0; kasaYear += 1; }
      }
      renderKasa();
    },
    'sale-toggle': (d) => {
      if (!saleDraft) return;
      if (saleDraft.selected.has(d.chick)) saleDraft.selected.delete(d.chick); else saleDraft.selected.add(d.chick);
      renderSaleDynamic();
    },
    'sale-step': (d) => {
      if (!saleDraft) return;
      saleDraft.unringed = Math.max(0, saleDraft.unringed + Number(d.step));
      renderSaleDynamic();
    },
    'entry-cat': (d) => { entryCat = d.cat; renderEntryForm(); },
    'export-kasa': () => exportKasa(),
    'set-ringed': (d) => {
      const c = findClutch(d);
      if (!c) return;
      const value = d.value === '1';
      if (c.clutch.ringed === value) return;
      c.clutch.ringed = value;
      touchPair(c.pair);
      commit();
      renderAll();
      showToast(value ? 'Bilezik takıldı olarak işaretlendi.' : 'Bilezik takılmadı olarak işaretlendi.');
    },
    'rule-step': (d) => setRule(d.rule, state.rules[d.rule] + Number(d.step)),
    'edit-routine': (d) => {
      const target = visibleRoutines().find((r) => r.id === d.id);
      if (target) openRoutineForm(target);
    },
    'close-sheet': (d, node) => { const s = node.closest('.sheet-backdrop'); if (s) closeSheet(s); }
  };

  document.addEventListener('click', (e) => {
    // Satır içindeki form alanlarına dokunmak satırın kendi eylemini tetiklemesin
    if (e.target.closest('input, select, textarea, label, form')) {
      const btn = e.target.closest('button[data-act]');
      if (!btn) return;
    }
    const node = e.target.closest('[data-act]');
    if (node) {
      const fn = actions[node.dataset.act];
      if (fn) fn(node.dataset, node);
      return;
    }
    if (e.target.classList && e.target.classList.contains('sheet-backdrop')) closeSheet(e.target);
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      const top = topOpenSheet();
      if (top) closeSheet(top);
      return;
    }
    if (e.key === 'Enter' || e.key === ' ') {
      const node = e.target;
      if (node && node.dataset && node.dataset.act && node.tagName !== 'BUTTON') {
        e.preventDefault();
        node.click();
      }
    }
  });

  // Dinamik içerikteki alanlar (kür başlangıcı, kür günleri)
  document.addEventListener('change', (e) => {
    const t = e.target;
    if (!t.dataset || !t.dataset.change) return;
    if (t.dataset.change === 'kur-start') {
      const pair = findPair(t.dataset.id);
      const value = cleanDate(t.value);
      if (!pair || !value || value > todayIso()) { renderDetail(); return; }
      pair.kurStart = value;
      touchPair(pair);
      commit();
      renderAll();
    }
    if (t.dataset.change === 'rule') {
      setRule(t.dataset.rule, t.value);
      t.blur();
    }
    if (t.dataset.change === 'kur-day') {
      const i = Number(t.dataset.day);
      const value = cleanStr(t.value.trim(), 60);
      if (state.kurPlan.days[i] === value) return;
      state.kurPlan.days[i] = value;
      state.kurPlan.updatedAt = nowIso();
      commit();
      renderToday();
      renderPairs();
    }
  });

  // Yavru bileziği ekleme (detay panelindeki satır içi form)
  document.addEventListener('submit', (e) => {
    const form = e.target;
    if (!form.dataset || form.dataset.form !== 'add-chick') return;
    e.preventDefault();
    const c = findClutch(form.dataset);
    const ring = cleanStr(form.elements.ring.value, 32).trim().toLocaleUpperCase('en');
    if (!c || !ring) return;
    const dup = visiblePairs().some((p) => p.clutches.some((cl) => cl.chicks.some((y) => y.ring.toLocaleLowerCase('tr') === ring.toLocaleLowerCase('tr'))));
    if (dup) {
      showToast(`${ring} numaralı bilezik zaten kayıtlı.`);
      return;
    }
    const { pair, clutch } = c;
    clutch.chicks.push(normalizeChick({ ring }));
    clutch.chickCount = Math.max(clutch.chickCount, clutch.chicks.length);
    clutch.fertileCount = Math.max(clutch.fertileCount, clutch.chickCount);
    clutch.eggCount = Math.max(clutch.eggCount, clutch.fertileCount);
    // Tüm yavruların bileziği girildiyse kafes kendiliğinden "takıldı" olur
    if (clutch.chicks.length >= clutch.chickCount) clutch.ringed = true;
    touchPair(pair);
    commit();
    renderAll();
    // Arka arkaya bilezik girmek için odağı kutuda tut
    const again = el.detailBody.querySelector('form[data-form="add-chick"] input');
    if (again) again.focus();
  });

  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  el.speciesTabs.addEventListener('click', (e) => {
    const b = e.target.closest('.seg-btn');
    if (!b) return;
    prefs.species = b.dataset.species;
    savePrefs();
    renderPairs();
  });

  el.careViewTabs.addEventListener('click', (e) => {
    const b = e.target.closest('.seg-btn');
    if (!b) return;
    careView = b.dataset.view;
    renderCare();
  });

  el.themeTabs.addEventListener('click', (e) => {
    const b = e.target.closest('.seg-btn');
    if (!b) return;
    prefs.theme = b.dataset.theme;
    savePrefs();
    applyTheme();
  });

  el.pairSearchInput.addEventListener('input', (e) => {
    searchQuery = e.target.value;
    el.clearSearchBtn.classList.toggle('hidden', !searchQuery);
    renderPairs();
  });

  el.clearSearchBtn.addEventListener('click', actions['clear-search']);
  el.addPairFab.addEventListener('click', () => openPairForm());

  // Çift formu
  el.pairForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const id = el.pairIdInput.value.trim();
    const name = el.pairNameInput.value.trim();
    const cage = el.pairCageInput.value.trim();
    if (!name || !cage) return;

    const fields = {
      name,
      cage,
      speciesType: el.pairSpeciesInput.value,
      mutation: el.pairMutationInput.value.trim(),
      maleRing: el.maleRingInput.value.trim(),
      femaleRing: el.femaleRingInput.value.trim(),
      notes: el.pairNotesInput.value.trim()
    };

    if (id) {
      const pair = findPair(id);
      if (!pair) return;
      Object.assign(pair, fields);
      touchPair(pair);
      showToast('Çift bilgileri güncellendi.');
    } else {
      const inc = el.incubationDateInput.value;
      const ts = nowIso();
      const pair = normalizePair({
        ...fields,
        id: uid('pair'),
        createdAt: ts,
        status: inc ? 'kulucka' : 'hazirlik',
        clutches: inc ? [{ incubationStartDate: inc }] : []
      }, ts);
      state.pairs.unshift(pair);
      // Yeni çift, eklendiği tür bölümünde görünsün
      if (prefs.species !== pair.speciesType) {
        prefs.species = pair.speciesType;
        savePrefs();
      }
      showToast('Yeni çift eklendi.');
    }

    commit();
    closeSheet(el.pairSheet);
    renderAll();
  });

  el.deletePairBtn.addEventListener('click', () => {
    const pair = findPair(el.pairIdInput.value.trim());
    if (!pair) return;
    openConfirm('Çifti Sil', `"${pair.name}" ve tüm kuluçka turları kalıcı olarak silinsin mi?`, () => {
      pair.deleted = true;
      pair.clutches = [];
      pair.notes = '';
      touchPair(pair);
      commit();
      closeSheet(el.pairSheet);
      closeSheet(el.detailSheet);
      renderAll();
      showToast('Çift silindi.');
    }, 'Sil');
  });

  // Tur formu
  el.clutchForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const pair = findPair(el.clutchPairIdInput.value);
    if (!pair) return;
    const id = el.clutchIdInput.value;
    const inc = el.clutchIncubationInput.value;
    const hatch = el.clutchHatchInput.value;
    let egg = clampCount(el.clutchEggInput.value);
    let fertile = clampCount(el.clutchFertileInput.value);
    const chick = clampCount(el.clutchChickInput.value);
    const today = todayIso();

    if (inc && hatch && hatch <= inc) {
      showToast('Çıkış tarihi yatış tarihinden sonra olmalı.');
      return;
    }
    if (hatch && hatch > today) {
      showToast('Çıkış tarihi gelecekte olamaz. Henüz çıkmadıysa boş bırakın.');
      return;
    }
    if (fertile > egg) {
      showToast('Dolu yumurta sayısı, toplam yumurtadan fazla olamaz.');
      el.clutchFertileInput.focus();
      return;
    }
    if (chick > fertile && (fertile > 0 || egg > 0)) {
      showToast('Yavru sayısı, dolu yumurta sayısından fazla olamaz.');
      el.clutchChickInput.focus();
      return;
    }
    // Yalnızca yavru sayısı girildiyse diğerlerini ona göre tamamla
    fertile = Math.max(fertile, chick);
    egg = Math.max(egg, fertile);

    const existing = id ? pair.clutches.find((c) => c.id === id) : null;
    if (existing && chick < soldCount(existing)) {
      showToast(`Bu turdan ${soldCount(existing)} yavru satılmış; sayı bundan az olamaz.`);
      el.clutchChickInput.focus();
      return;
    }
    if (existing && chick < existing.chicks.length) {
      showToast(`Bu turda ${existing.chicks.length} bilezikli yavru var; sayı bundan az olamaz.`);
      el.clutchChickInput.focus();
      return;
    }

    const fields = {
      incubationStartDate: inc,
      hatchDate: hatch,
      eggCount: egg,
      fertileCount: fertile,
      chickCount: chick,
      note: el.clutchNoteInput.value.trim()
    };

    let target;
    if (existing) {
      Object.assign(existing, fields, { closed: el.clutchClosedInput.checked });
      target = existing;
    } else {
      pair.clutches.forEach((c) => { c.closed = true; });
      target = normalizeClutch({ ...fields, id: uid('tur') });
      pair.clutches.push(target);
      if (pair.status !== 'hazirlik') pair.status = 'hazirlik';
    }

    // Girilen tarihe göre durumu kendiliğinden ilerlet
    let note = existing ? 'Tur güncellendi.' : `${pair.clutches.length}. tur başlatıldı.`;
    if (currentClutch(pair) === target) {
      if (hatch && pair.status !== 'yavru') {
        pair.status = 'yavru';
        note = 'Çıkış kaydedildi, durum Yavru yapıldı.';
      } else if (inc && !hatch && (pair.status === 'hazirlik' || pair.status === 'kur')) {
        pair.status = 'kulucka';
        note = 'Yatış kaydedildi, durum Kuluçka yapıldı.';
      }
    }

    touchPair(pair);
    commit();
    closeSheet(el.clutchSheet);
    renderAll();
    showToast(note);
  });

  el.deleteClutchBtn.addEventListener('click', () => {
    const pair = findPair(el.clutchPairIdInput.value);
    const id = el.clutchIdInput.value;
    if (!pair || !id) return;
    openConfirm('Turu Sil', 'Bu kuluçka turu ve yavru bilezikleri silinsin mi?', () => {
      pair.clutches = pair.clutches.filter((c) => c.id !== id);
      touchPair(pair);
      commit();
      closeSheet(el.clutchSheet);
      renderAll();
      showToast('Tur silindi.');
    }, 'Sil');
  });

  // Bakım
  el.prevDayBtn.addEventListener('click', () => { selectedCareDate = addDaysIso(selectedCareDate, -1); renderCare(); });
  el.nextDayBtn.addEventListener('click', () => { selectedCareDate = addDaysIso(selectedCareDate, 1); renderCare(); });
  el.jumpTodayBtn.addEventListener('click', () => { selectedCareDate = todayIso(); renderCare(); });

  function openRoutineForm(routine = null) {
    el.routineForm.reset();
    el.routineIdInput.value = routine ? routine.id : '';
    el.routineSheetTitle.textContent = routine ? 'Bakımı Düzenle' : 'Bakım Ekle';
    el.routineSubmitBtn.textContent = routine ? 'Kaydet' : 'Ekle';
    if (routine) {
      el.routineTitleInput.value = routine.title;
      el.routineFreqInput.value = routine.frequency;
    }
    el.deleteRoutineBtn.classList.toggle('hidden', !routine);
    openSheet(el.routineSheet);
  }

  el.openAddRoutineBtn.addEventListener('click', () => openRoutineForm());

  el.routineForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const title = el.routineTitleInput.value.trim();
    if (!title) return;
    const frequency = el.routineFreqInput.value.trim() || 'İhtiyaca göre';
    const existing = visibleRoutines().find((r) => r.id === el.routineIdInput.value);
    if (existing) {
      existing.title = cleanStr(title, 48);
      existing.frequency = cleanStr(frequency, 32);
      existing.updatedAt = nowIso();
    } else {
      state.routines.push(normalizeRoutine({ id: uid('rut'), title, category: 'Özel', frequency, isDefault: false, updatedAt: nowIso() }));
    }
    commit();
    closeSheet(el.routineSheet);
    renderAll();
    showToast(existing ? 'Bakım güncellendi.' : 'Bakım eklendi.');
  });

  el.deleteRoutineBtn.addEventListener('click', () => {
    const target = visibleRoutines().find((r) => r.id === el.routineIdInput.value);
    if (!target) return;
    openConfirm('Bakımı Sil', `"${target.title}" listeden kaldırılsın mı? Geçmiş işaretleri E-Tabloda kalır.`, () => {
      target.deleted = true;
      target.updatedAt = nowIso();
      commit();
      closeSheet(el.routineSheet);
      renderAll();
      showToast('Bakım silindi.');
    }, 'Sil');
  });

  /* ------------------------ JSON Yedek / Geri Yükle ------------------ */

  function getExportPayload() {
    prefs.lastBackupAt = nowIso();
    savePrefs();
    renderSettings();
    return JSON.stringify(exportableState(state), null, 2);
  }

  el.exportJsonFileBtn.addEventListener('click', () => {
    try {
      const blob = new Blob([getExportPayload()], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `saka-kanarya-yedek-${todayIso()}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast('Yedek indirildi.');
    } catch (_) {
      showToast('İndirme engellendi; "Panoya kopyala" seçeneğini kullanın.');
    }
  });

  el.copyJsonBtn.addEventListener('click', async () => {
    const jsonStr = getExportPayload();
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(jsonStr);
        showToast('Yedek panoya kopyalandı.');
        return;
      }
    } catch (_) {
      // eski yönteme düş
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
      showToast('Yedek panoya kopyalandı.');
    } catch (_) {
      showToast('Kopyalama desteklenmedi. Yedeği indirmeyi deneyin.');
    }
    document.body.removeChild(ta);
  });

  // Yedek geri yükleme / sıfırlama: yeni "dönem" başlatır, böylece tüm cihazlarda bu veri geçerli olur
  function replaceAllData(next) {
    next.isSample = false;
    next.epoch = nowIso();
    state = next;
    commit();
    renderAll();
  }

  function importJsonString(jsonText) {
    let parsed;
    try {
      parsed = JSON.parse(jsonText);
    } catch (_) {
      showToast('Dosya okunamadı. Geçerli bir yedek seçin.');
      return false;
    }
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.pairs)) {
      showToast('Geçersiz yedek: çift listesi bulunamadı.');
      return false;
    }
    replaceAllData(normalizeState(parsed));
    showToast(`Yedek geri yüklendi (${visiblePairs().length} çift).`);
    return true;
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
    openSheet(el.pasteSheet);
  });

  el.pasteImportForm.addEventListener('submit', (e) => {
    e.preventDefault();
    if (importJsonString(el.pasteJsonTextarea.value.trim())) closeSheet(el.pasteSheet);
  });

  el.saleClutchSelect.addEventListener('change', () => {
    const [pairId, clutchId] = el.saleClutchSelect.value.split('|');
    saleDraft = pairId && clutchId ? { pairId, clutchId, selected: new Set(), unringed: 0 } : null;
    renderSaleDynamic();
  });

  el.salePriceInput.addEventListener('input', () => {
    if (saleDraft) { renderSaleDynamicTotalsOnly(); return; }
    const entry = ledgerEntries().find((e) => e.id === el.saleIdInput.value);
    if (!entry) return;
    const price = Math.max(0, Number(el.salePriceInput.value) || 0);
    el.saleTotalBox.innerHTML = `<span>${entry.count} yavru × ${money(price)}</span><b>${money(entry.count * price)}</b>`;
  });

  // Fiyat yazarken seçim kutuları yeniden çizilmesin (odak bozulmasın)
  function renderSaleDynamicTotalsOnly() {
    const ctx = saleContext();
    if (!ctx) return;
    const count = saleDraft.selected.size + saleDraft.unringed;
    const price = Math.max(0, Number(el.salePriceInput.value) || 0);
    el.saleTotalBox.classList.toggle('hidden', count === 0);
    el.saleTotalBox.innerHTML = `<span>${count} yavru × ${money(price)}</span><b>${money(count * price)}</b>`;
    const left = remainingChicks(ctx.clutch);
    if (count) el.saleHint.textContent = `Kaydedince ${count} yavru ${cageInfoOf(ctx.pair).name} kafesinden düşer (${left} → ${left - count} yavru) ve ${money(count * price)} kasaya gelir olarak eklenir.`;
  }

  el.saleForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const price = Math.round(Math.max(0, Number(el.salePriceInput.value) || 0) * 100) / 100;
    const date = cleanDate(el.saleDateInput.value) || todayIso();
    if (date > todayIso()) { showToast('Satış tarihi gelecekte olamaz.'); return; }
    if (!(price > 0)) { showToast('Yavru başı fiyatı yazın.'); el.salePriceInput.focus(); return; }
    const buyer = el.saleBuyerInput.value.trim();
    const note = el.saleNoteInput.value.trim();

    const editing = ledgerEntries().find((x) => x.id === el.saleIdInput.value);
    if (editing) {
      Object.assign(editing, { unitPrice: price, amount: Math.round(price * editing.count * 100) / 100, date, buyer: cleanStr(buyer, 60), note: cleanStr(note, 160), updatedAt: nowIso() });
      commit();
      closeSheet(el.saleSheet);
      renderAll();
      showToast('Satış güncellendi.');
      return;
    }

    const ctx = saleContext();
    if (!ctx) { showToast('Satılabilecek yavru yok.'); return; }
    const { pair, clutch } = ctx;
    const ids = [...saleDraft.selected].filter((id) => clutch.chicks.some((y) => y.id === id) && !isChickSold(clutch, id));
    const count = ids.length + saleDraft.unringed;
    if (count < 1) { showToast('Satılan yavruları işaretleyin.'); return; }
    if (count > remainingChicks(clutch)) { showToast('Kafeste bu kadar yavru yok.'); return; }
    const ts = nowIso();
    state.ledger.push(normalizeEntry({
      id: uid('kasa'), type: 'sale', date, amount: price * count, unitPrice: price,
      category: SPECIES_LABELS[pair.speciesType], buyer, note,
      pairId: pair.id, clutchId: clutch.id, chickIds: ids, unringed: saleDraft.unringed,
      pairName: pair.name, cage: cageInfoOf(pair).name, species: pair.speciesType,
      rings: ids.map((id) => clutch.chicks.find((y) => y.id === id).ring),
      createdAt: ts, updatedAt: ts
    }, ts));
    commit();
    closeSheet(el.saleSheet);
    renderAll();
    showToast(`${count} yavru satıldı, ${money(price * count)} kasaya eklendi.`);
  });

  el.deleteSaleBtn.addEventListener('click', () => {
    const entry = ledgerEntries().find((x) => x.id === el.saleIdInput.value);
    if (entry) deleteEntry(entry, el.saleSheet);
  });

  el.entryTypeTabs.addEventListener('click', (e) => {
    const b = e.target.closest('.seg-btn');
    if (!b) return;
    entryType = b.dataset.type;
    renderEntryForm();
  });

  el.entryForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const amount = Math.round(Math.max(0, Number(el.entryAmountInput.value) || 0) * 100) / 100;
    if (!(amount > 0)) { showToast('Tutarı yazın.'); el.entryAmountInput.focus(); return; }
    const date = cleanDate(el.entryDateInput.value) || todayIso();
    if (date > todayIso()) { showToast('Tarih gelecekte olamaz.'); return; }
    const fields = { type: entryType, amount, category: entryCat, desc: cleanStr(el.entryDescInput.value.trim(), 120), date };
    const editing = ledgerEntries().find((x) => x.id === el.entryIdInput.value);
    const ts = nowIso();
    if (editing) Object.assign(editing, fields, { updatedAt: ts });
    else state.ledger.push(normalizeEntry({ ...fields, id: uid('kasa'), createdAt: ts, updatedAt: ts }, ts));
    commit();
    closeSheet(el.entrySheet);
    renderAll();
    showToast(editing ? 'Kayıt güncellendi.' : (entryType === 'expense' ? `${money(amount)} gider kaydedildi.` : `${money(amount)} gelir kaydedildi.`));
  });

  el.deleteEntryBtn.addEventListener('click', () => {
    const entry = ledgerEntries().find((x) => x.id === el.entryIdInput.value);
    if (entry) deleteEntry(entry, el.entrySheet);
  });

  el.settingsBtn.addEventListener('click', () => switchTab('settings'));

  el.excelButtons.addEventListener('click', (e) => {
    const b = e.target.closest('[data-export]');
    if (b) exportExcel(b.dataset.export);
  });

  el.resetRulesBtn.addEventListener('click', () => {
    state.rules = normalizeRules({ updatedAt: nowIso() });
    commit();
    renderAll();
    showToast('Süreler başlangıç değerlerine döndü.');
  });

  el.loadSampleDataBtn.addEventListener('click', () => {
    openConfirm('Örnek Verileri Göster', 'Bu cihazdaki kayıtların yerine örnek çiftler gösterilsin mi? Örnek veriler E-Tabloya gönderilmez.', () => {
      state = buildSampleData();
      persistState();
      renderAll();
      showToast('Örnek veriler yüklendi.');
    });
  });

  el.resetAllDataBtn.addEventListener('click', () => {
    const cloudNote = sheetConfig.url ? ' Bu işlem bağlı tüm cihazlara ve E-Tabloya da yansır.' : '';
    openConfirm('Tüm Verileri Sil', `Tüm çiftleriniz, turlarınız, kür programınız ve bakım geçmişiniz silinecek.${cloudNote} Önce yedek almanız önerilir.`, () => {
      replaceAllData(emptyState());
      showToast('Tüm veriler silindi.');
    }, 'Hepsini Sil');
  });

  /* ----------------------- Eşitleme Formu ---------------------------- */

  el.syncChip.addEventListener('click', () => {
    if (!sheetConfig.url) { switchTab('settings'); return; }
    syncNow(false);
  });

  el.syncRetryBtn.addEventListener('click', () => syncNow(false));

  el.sheetSyncForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const url = el.sheetUrlInput.value.trim();
    const key = el.sheetKeyInput.value.trim();

    if (!/^https:\/\/script\.google\.com\/.+\/exec$/.test(url)) {
      showToast('Adres https://script.google.com/…/exec biçiminde olmalı.');
      return;
    }
    if (key.length < 8) {
      showToast('Güvenlik anahtarı en az 8 karakter olmalı.');
      return;
    }

    sheetConfig.url = url;
    sheetConfig.key = key;
    sheetConfig.autoSync = el.autoSyncCheckbox.checked;
    saveSheetConfig();
    retryCount = 0;
    syncNow(false);
  });

  el.autoSyncCheckbox.addEventListener('change', () => {
    sheetConfig.autoSync = el.autoSyncCheckbox.checked;
    saveSheetConfig();
  });

  el.syncNowBtn.addEventListener('click', () => syncNow(false));

  el.disconnectSheetBtn.addEventListener('click', () => {
    openConfirm('Bağlantıyı Kes', 'Bu cihazdaki Google E-Tablo eşitlemesi durdurulsun mu? Kayıtlarınız cihazda ve E-Tabloda kalır.', () => {
      clearTimeout(syncTimer);
      clearTimeout(retryTimer);
      sheetConfig = { ...sheetConfig, url: '', key: '', lastSyncAt: null, lastRev: '', pendingPush: false };
      syncStatus = 'idle';
      syncLastError = '';
      saveSheetConfig();
      renderSettings();
      showToast('Google E-Tablo bağlantısı kaldırıldı.');
    }, 'Bağlantıyı Kes');
  });

  window.addEventListener('online', () => {
    renderCloudStatus();
    if (sheetConfig.url && sheetConfig.autoSync) syncNow(true);
  });

  window.addEventListener('offline', renderCloudStatus);

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      // Uygulamadan çıkılırken bekleyen değişikliği hemen göndermeyi dene
      if (sheetConfig.url && sheetConfig.autoSync && sheetConfig.pendingPush) syncNow(true);
      return;
    }
    // Gün değişmiş olabilir: sayaçları tazele
    renderHeader();
    renderToday();
    renderPairs();
    if (sheetConfig.url && sheetConfig.autoSync) syncNow(true);
  });

  el.confirmOkBtn.addEventListener('click', () => {
    const cb = confirmCallback;
    closeSheet(el.confirmSheet);
    if (typeof cb === 'function') cb();
  });

  /* --------------------------- Service Worker ------------------------ */

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then((reg) => {
        if (reg && typeof reg.update === 'function') reg.update().catch(() => {});
      }).catch(() => {});
    });
  }

  /* ------------------------------ Açılış ----------------------------- */

  persistState();   // eski sürüm verisi varsa yeni biçimde kaydedilir
  savePrefs();
  switchTab('today');
  renderAll();
  if (sheetConfig.url && sheetConfig.autoSync) syncNow(true);
  booted = true;
})();
