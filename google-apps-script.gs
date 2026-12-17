/**
 * Saka & Kanarya Üretim Pro — Google E-Tablo Eşitleme Servisi (v3)
 *
 * KURULUM (ayrıntısı KURULUM-REHBERI.md içinde):
 * 1. Google E-Tablo → Uzantılar → Apps Script. Bu dosyanın tamamını yapıştırıp kaydedin.
 * 2. Üstteki işlev listesinden "anahtarOlustur" seçip Çalıştır'a basın, izinleri onaylayın.
 *    Alttaki "Yürütme günlüğü"nde çıkan anahtarı kopyalayın (uygulamaya bunu gireceksiniz).
 * 3. Dağıt → Yeni dağıtım → Web uygulaması (Yürütme: Ben, Erişim: Herkes).
 *
 * KODU GÜNCELLERKEN: Dağıt → Dağıtımları yönet → kalem simgesi → Sürüm: "Yeni sürüm" → Dağıt.
 * Böylece /exec adresi değişmez.
 *
 * Güvenlik anahtarı normalde bu dosyada DURMAZ; Komut Dosyası Özellikleri'nde (SYNC_KEY) saklanır.
 * Bu sayede dosyayı GitHub'a koysanız bile anahtarınız görünmez.
 * (İsterseniz aşağıdaki SABIT_ANAHTAR satırına kendiniz yazabilirsiniz; o zaman dosyayı GitHub'a koymayın.)
 */

// ---------------------------- AYARLAR ----------------------------
const SHEET_URL_OR_ID = '';        // Boş bırakın (E-Tablonun içinden kurduysanız). Ayrı kurduysanız E-Tablo linki/ID'si.
const SABIT_ANAHTAR = '';          // İsterseniz anahtarı buraya yazın (en az 8 karakter). Yazarsanız BU DOSYAYI GITHUB'A KOYMAYIN.
const TAKVIM_ESITLE = true;        // true: çıkış, bilezik vb. günler Google Takvim'e yazılır (telefon bildirimi için)
const TAKVIM_ADI = 'Üretim Pro';   // Oluşturulacak takvimin adı
const TAKVIM_SAATI = 9;            // Etkinlik saati (09:00)
const TAKVIM_HATIRLATMA_DK = 30;   // Etkinlikten kaç dakika önce bildirim
const GECMIS_ADET = 30;            // Saklanacak eski sürüm sayısı
const GECMIS_ARALIK_DK = 60;       // En fazla bu sıklıkta sürüm kaydı alınır
// -----------------------------------------------------------------

const API_VERSION = 2;
const STATE_SHEET_NAME = '_AppState';
const HISTORY_SHEET_NAME = '_Gecmis';
const CAL_SHEET_NAME = '_Takvim';
const PAIRS_SHEET_NAME = 'Çiftler';
const CLUTCH_SHEET_NAME = 'Kuluçka Turları';
const CHICKS_SHEET_NAME = 'Yavrular';
const CARE_SHEET_NAME = 'Bakım Kayıtları';
const KUR_SHEET_NAME = 'Kür Programı';
const KASA_SHEET_NAME = 'Kasa';
const CHUNK_SIZE = 40000;          // Hücre sınırı (50.000 karakter) altında kalmak için
const MAX_BODY_CHARS = 3000000;
const MAX_HISTORY_CHUNKS = 20;
const CAL_MAX_CREATE = 40;         // Tek istekte en fazla oluşturulacak etkinlik

const STATUS_LABELS = { kur: 'Kür', dinlenme: 'Kür', hazirlik: 'Hazırlık', kulucka: 'Kuluçka', yavru: 'Yavru' };
const SPECIES_LABELS = { kanarya: 'Kanarya', saka: 'Saka', topaz: 'Topaz', satinet: 'Satinet', melez: 'Kanarya' };

/* ======================= ANAHTAR YÖNETİMİ ======================= */

function getSyncKey_() {
  const fixed = String(SABIT_ANAHTAR || '').trim();
  if (fixed) return fixed;
  return String(PropertiesService.getScriptProperties().getProperty('SYNC_KEY') || '').trim();
}

/** Rastgele bir güvenlik anahtarı üretir ve saklar. Editörden bir kez çalıştırın. */
function anahtarOlustur() {
  if (String(SABIT_ANAHTAR || '').trim()) {
    Logger.log('Anahtar kodun başındaki SABIT_ANAHTAR satırında yazılı: ' + String(SABIT_ANAHTAR).trim());
    bildir_('Anahtarınız kodun başında (SABIT_ANAHTAR) yazılı:\n\n' + String(SABIT_ANAHTAR).trim());
    return String(SABIT_ANAHTAR).trim();
  }
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  let key = '';
  for (let i = 0; i < 24; i++) key += chars.charAt(Math.floor(Math.random() * chars.length));
  PropertiesService.getScriptProperties().setProperty('SYNC_KEY', key);
  Logger.log('GÜVENLİK ANAHTARINIZ: ' + key);
  Logger.log('Bu anahtarı uygulamadaki "Güvenlik Anahtarı" kutusuna yapıştırın. Kimseyle paylaşmayın.');
  bildir_('Güvenlik anahtarınız:\n\n' + key + '\n\nUygulamadaki "Güvenlik Anahtarı" kutusuna yapıştırın.');
  return key;
}

/** Mevcut anahtarı günlüğe yazar. */
function anahtarGoster() {
  const key = getSyncKey_();
  Logger.log(key ? 'GÜVENLİK ANAHTARINIZ: ' + key : 'Henüz anahtar yok. Önce anahtarOlustur işlevini çalıştırın.');
  bildir_(key ? 'Güvenlik anahtarınız:\n\n' + key : 'Henüz anahtar yok. Önce "Anahtar oluştur" seçeneğini kullanın.');
  return key;
}

function bildir_(msg) {
  try { SpreadsheetApp.getUi().alert(msg); } catch (e) { /* editörden çalıştırıldı: günlüğe bakılır */ }
}

function validateKey_(provided) {
  const key = getSyncKey_();
  if (key.length < 8) return false;
  return String(provided || '').trim() === key;
}

/* ========================= YARDIMCILAR ========================== */

function jsonOutput_(obj) {
  obj.api = API_VERSION;
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function getTargetSpreadsheet_() {
  const raw = String(SHEET_URL_OR_ID || '').trim();
  if (raw) {
    const match = raw.match(/\/d\/([a-zA-Z0-9-_]+)/);
    return SpreadsheetApp.openById(match ? match[1] : raw);
  }
  return SpreadsheetApp.getActiveSpreadsheet();
}

function getOrCreateSheet_(ss, name) {
  return ss.getSheetByName(name) || ss.insertSheet(name);
}

function chunkString_(str) {
  const chunks = [];
  for (let i = 0; i < str.length; i += CHUNK_SIZE) chunks.push(str.slice(i, i + CHUNK_SIZE));
  if (chunks.length === 0) chunks.push('{}');
  return chunks;
}

function addDays_(iso, days) {
  const p = String(iso).split('-').map(Number);
  const d = new Date(Date.UTC(p[0], p[1] - 1, p[2] + days));
  return d.toISOString().slice(0, 10);
}

function isDate_(v) {
  return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
}

function activePairs_(state) {
  return (Array.isArray(state.pairs) ? state.pairs : []).filter(function (p) { return p && !p.deleted; });
}

// v1 (turlar yok) ve v2 kayıtlarını aynı biçimde okur
function pairClutches_(p) {
  if (Array.isArray(p.clutches)) return p.clutches.filter(function (c) { return c && typeof c === 'object'; });
  if (p.matingDate || p.incubationStartDate || Number(p.eggCount) || Number(p.fertileCount) || Number(p.chickCount)) {
    return [{
      id: 'tur_' + p.id + '_1', matingDate: p.matingDate || '', incubationStartDate: p.incubationStartDate || '', hatchDate: '',
      eggCount: p.eggCount, fertileCount: p.fertileCount, chickCount: p.chickCount, chicks: [], closed: false
    }];
  }
  return [];
}

function careDoneIds_(entry) {
  if (Array.isArray(entry)) return entry.map(String);
  if (entry && typeof entry === 'object') {
    return Object.keys(entry).filter(function (id) { return entry[id] && entry[id].d; });
  }
  return [];
}

function num_(v) {
  return Number(v) || 0;
}

/* ====================== DURUM OKUMA / YAZMA ===================== */

function readStoredState_(ss) {
  const sheet = ss.getSheetByName(STATE_SHEET_NAME);
  if (!sheet) return null;
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return null;

  const chunkCount = Number(sheet.getRange(1, 1).getValue() || 0);
  const rev = String(sheet.getRange(1, 2).getDisplayValue() || '');
  if (!chunkCount || lastRow < chunkCount + 1) return null;

  const values = sheet.getRange(2, 1, chunkCount, 1).getValues();
  const rawJson = values.map(function (r) { return String(r[0] || ''); }).join('');
  if (!rawJson) return null;

  return { rev: rev, rawJson: rawJson, state: JSON.parse(rawJson) };
}

function writeStoredState_(ss, stateObj, rev) {
  const sheet = getOrCreateSheet_(ss, STATE_SHEET_NAME);
  const chunks = chunkString_(JSON.stringify(stateObj)).map(function (c) { return [c]; });

  sheet.clearContents();
  // Metin biçimi: E-Tablo JSON parçalarını sayı/tarih/formül sanmasın
  sheet.getRange(1, 1, chunks.length + 1, 2).setNumberFormat('@');
  sheet.getRange(1, 1, 1, 2).setValues([[String(chunks.length), rev]]);
  sheet.getRange(2, 1, chunks.length, 1).setValues(chunks);
  if (!sheet.isSheetHidden()) sheet.hideSheet();
}

/* =========================== GEÇMİŞ ============================= */

function getHistorySheet_(ss) {
  let sheet = ss.getSheetByName(HISTORY_SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(HISTORY_SHEET_NAME);
    sheet.getRange(1, 1, sheet.getMaxRows(), sheet.getMaxColumns()).setNumberFormat('@');
    sheet.getRange(1, 1, 1, 5).setValues([['Kayıt Zamanı', 'Çift Sayısı', 'Parça Sayısı', 'Zaman (ms)', 'Veri →']]);
    sheet.getRange(1, 1, 1, 5).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

/** Üzerine yazılmadan önce eski veriyi _Gecmis sayfasına kopyalar. */
function maybeSnapshot_(ss, stored, newState) {
  if (!stored || !stored.rawJson) return;
  const chunks = chunkString_(stored.rawJson);
  if (chunks.length > MAX_HISTORY_CHUNKS) return;

  const sheet = getHistorySheet_(ss);
  const lastRow = sheet.getLastRow();
  const now = Date.now();
  let lastMs = 0;
  if (lastRow >= 2) lastMs = Number(sheet.getRange(lastRow, 4).getDisplayValue()) || 0;

  const oldCount = activePairs_(stored.state).length;
  const newCount = activePairs_(newState).length;
  const epochChanged = String(stored.state.epoch || '') !== String(newState.epoch || '');
  const due = (now - lastMs) >= GECMIS_ARALIK_DK * 60000;
  if (!due && newCount >= oldCount && !epochChanged) return;

  const tz = ss.getSpreadsheetTimeZone();
  const row = [Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd HH:mm:ss'), String(oldCount), String(chunks.length), String(now)].concat(chunks);
  if (sheet.getMaxColumns() < row.length) sheet.insertColumnsAfter(sheet.getMaxColumns(), row.length - sheet.getMaxColumns());
  const target = sheet.getRange(lastRow + 1, 1, 1, row.length);
  target.setNumberFormat('@');
  target.setValues([row]);

  const extra = sheet.getLastRow() - 1 - GECMIS_ADET;
  if (extra > 0) sheet.deleteRows(2, extra);
}

/**
 * _Gecmis sayfasındaki bir satırı geri yükler (satır numarası: sayfadaki sıra, 2 = en eski).
 * Editörden çalıştırmak için: gecmistenGeriYukleSatir(5)
 */
function gecmistenGeriYukleSatir(satir) {
  const ss = getTargetSpreadsheet_();
  const sheet = ss.getSheetByName(HISTORY_SHEET_NAME);
  if (!sheet || satir < 2 || satir > sheet.getLastRow()) throw new Error('Geçersiz satır numarası.');
  const chunkCount = Number(sheet.getRange(satir, 3).getDisplayValue()) || 0;
  if (!chunkCount) throw new Error('Bu satırda veri yok.');
  const rawJson = sheet.getRange(satir, 5, 1, chunkCount).getValues()[0].map(String).join('');
  const state = JSON.parse(rawJson);

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const nowIso = new Date().toISOString();
    // Yeni "dönem": tüm cihazlar bu veriyi esas alır, eski kayıtlarıyla ezmez
    state.epoch = nowIso;
    state.updatedAt = nowIso;
    state.isSample = false;
    const stored = readStoredState_(ss);
    maybeSnapshot_(ss, stored, state);
    writeStoredState_(ss, state, newRev_());
    syncReadableSheets_(ss, state);
  } finally {
    lock.releaseLock();
  }
  return activePairs_(state).length;
}

function gecmistenGeriYukle() {
  const ui = SpreadsheetApp.getUi();
  const res = ui.prompt('Geçmişten Geri Yükle', '"_Gecmis" sayfasında geri dönmek istediğiniz satırın numarasını yazın (ör. 5):', ui.ButtonSet.OK_CANCEL);
  if (res.getSelectedButton() !== ui.Button.OK) return;
  const satir = parseInt(res.getResponseText(), 10);
  try {
    const n = gecmistenGeriYukleSatir(satir);
    ui.alert('Geri yüklendi (' + n + ' çift). Uygulamayı açtığınızda cihazlarınız bu veriyi alacak.');
  } catch (err) {
    ui.alert('Geri yüklenemedi: ' + err.message);
  }
}

function onOpen() {
  try {
    SpreadsheetApp.getUi().createMenu('Üretim Pro')
      .addItem('Anahtar oluştur', 'anahtarOlustur')
      .addItem('Anahtarı göster', 'anahtarGoster')
      .addSeparator()
      .addItem('Geçmişten geri yükle…', 'gecmistenGeriYukle')
      .addToUi();
  } catch (e) { /* arayüz yok */ }
}

/* ===================== OKUNABİLİR SAYFALAR ====================== */

function writeTable_(ss, name, headers, rows, numericCols) {
  const sheet = getOrCreateSheet_(ss, name);
  sheet.clearContents();
  const all = [headers].concat(rows);
  const range = sheet.getRange(1, 1, all.length, headers.length);
  // Bilezik numaralarındaki baştaki sıfırlar kaybolmasın diye metin biçimi
  range.setNumberFormat('@');
  if (rows.length) {
    numericCols.forEach(function (col) {
      sheet.getRange(2, col, rows.length, 1).setNumberFormat('0');
    });
  }
  range.setValues(all);
  sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
  sheet.setFrozenRows(1);
}

function syncReadableSheets_(ss, state) {
  const pairs = activePairs_(state);

  const pairRows = [];
  const clutchRows = [];
  const chickRows = [];

  pairs.forEach(function (p) {
    const clutches = pairClutches_(p);
    let egg = 0, fertile = 0, chick = 0;
    clutches.forEach(function (c, i) {
      egg += num_(c.eggCount); fertile += num_(c.fertileCount); chick += num_(c.chickCount);
      const isCurrent = i === clutches.length - 1 && !c.closed;
      clutchRows.push([
        p.name || '', SPECIES_LABELS[p.speciesType] || '', i + 1, c.incubationStartDate || '', c.hatchDate || '',
        num_(c.eggCount), num_(c.fertileCount), num_(c.chickCount),
        (num_(c.chickCount) || c.hatchDate) ? (c.ringed ? 'Takıldı' : 'Takılmadı') : '',
        isCurrent ? 'Devam ediyor' : 'Tamamlandı', c.note || ''
      ]);
      (Array.isArray(c.chicks) ? c.chicks : []).forEach(function (y) {
        chickRows.push([
          y.ring || '', p.maleRing || '', p.femaleRing || '', p.name || '',
          SPECIES_LABELS[p.speciesType] || '', i + 1, c.hatchDate || ''
        ]);
      });
    });
    pairRows.push([
      p.name || '', p.cage || '', SPECIES_LABELS[p.speciesType] || p.speciesType || '', p.mutation || '',
      p.maleRing || '', p.femaleRing || '', STATUS_LABELS[p.status] || p.status || '',
      (p.status === 'kur' && p.kurStart) ? p.kurStart : '',
      clutches.length, egg, fertile, chick,
      egg ? Math.round((fertile / egg) * 100) : '', fertile ? Math.round((chick / fertile) * 100) : '',
      p.notes || '', p.updatedAt || ''
    ]);
  });

  writeTable_(ss, PAIRS_SHEET_NAME,
    ['Çift Adı / No', 'Kafes', 'Bölüm', 'Mutasyon', 'Baba (Erkek) Bilezik', 'Anne (Dişi) Bilezik', 'Durum', 'Kür Başlangıcı',
      'Tur Sayısı', 'Toplam Yumurta', 'Toplam Dolu', 'Toplam Yavru', 'Döllülük %', 'Çıkış %', 'Notlar', 'Son Güncelleme'],
    pairRows, [9, 10, 11, 12, 13, 14]);

  writeTable_(ss, CLUTCH_SHEET_NAME,
    ['Çift', 'Bölüm', 'Tur No', 'Yatış Tarihi', 'Çıkış Tarihi', 'Yumurta', 'Dolu', 'Yavru', 'Bilezik', 'Durum', 'Not'],
    clutchRows, [3, 6, 7, 8]);

  writeTable_(ss, CHICKS_SHEET_NAME,
    ['Yavru Bilezik No', 'Baba Bilezik', 'Anne Bilezik', 'Çift', 'Bölüm', 'Tur No', 'Çıkış Tarihi'],
    chickRows, [6]);

  const routineMap = {};
  (Array.isArray(state.routines) ? state.routines : []).forEach(function (r) { if (r && r.id) routineMap[r.id] = r.title; });
  const careLogs = state.careLogs && typeof state.careLogs === 'object' ? state.careLogs : {};
  const careRows = Object.keys(careLogs).sort().reverse().map(function (d) {
    const names = careDoneIds_(careLogs[d]).map(function (id) { return routineMap[id] || id; });
    return [d, names.join(', '), names.length];
  }).filter(function (r) { return r[2] > 0; });

  writeTable_(ss, CARE_SHEET_NAME, ['Tarih', 'Tamamlanan Bakımlar', 'Adet'], careRows, [3]);

  const kurDays = state.kurPlan && Array.isArray(state.kurPlan.days) ? state.kurPlan.days : [];
  const kurRows = [];
  for (let d = 0; d < 30; d++) kurRows.push([d + 1, String(kurDays[d] || '')]);
  writeTable_(ss, KUR_SHEET_NAME, ['Gün', 'Uygulama'], kurRows, [1]);

  // Kasa: satışlar, diğer gelirler ve giderler (yeniden eskiye)
  const TYPE_LABELS = { sale: 'Yavru satışı', income: 'Diğer gelir', expense: 'Gider' };
  const ledger = (Array.isArray(state.ledger) ? state.ledger : []).filter(function (e) { return e && !e.deleted; });
  ledger.sort(function (a, b) { return String(b.date || '').localeCompare(String(a.date || '')); });
  let gelir = 0, gider = 0;
  const kasaRows = ledger.map(function (e) {
    const amount = num_(e.amount);
    const isExpense = e.type === 'expense';
    if (isExpense) gider += amount; else gelir += amount;
    return [
      e.date || '', TYPE_LABELS[e.type] || '', e.type === 'sale' ? (SPECIES_LABELS[e.species] || e.category || '') : (e.category || ''),
      e.desc || '', e.pairName || '', (Array.isArray(e.rings) ? e.rings : []).join(', '), e.buyer || '',
      e.type === 'sale' ? num_(e.count) : '', isExpense ? '' : amount, isExpense ? amount : '', e.note || ''
    ];
  });
  if (kasaRows.length) kasaRows.push(['TOPLAM', '', '', '', '', '', '', '', gelir, gider, 'Kâr/Zarar: ' + (gelir - gider)]);
  writeTable_(ss, KASA_SHEET_NAME,
    ['Tarih', 'Tür', 'Kategori', 'Açıklama', 'Çift', 'Yavru Bilezik No', 'Alıcı', 'Adet', 'Gelir (₺)', 'Gider (₺)', 'Not'],
    kasaRows, [8, 9, 10]);
}

/* ======================== GOOGLE TAKVİM ========================= */

function ruleDays_(state, key, def, min, max) {
  const n = Math.round(Number(state.rules && state.rules[key]));
  return (isFinite(n) && n >= min && n <= max) ? n : def;
}

function buildCalendarItems_(state, today) {
  const items = [];
  // Ayarlar'daki "Takvim Süreleri" (uygulamadan gelir)
  const dInc = ruleDays_(state, 'incubationDays', 13, 10, 20);
  const dCandle = ruleDays_(state, 'candlingDay', 6, 3, 10);
  const dRing = ruleDays_(state, 'ringingAge', 6, 3, 15);
  const dWean = ruleDays_(state, 'weaningAge', 30, 20, 60);
  activePairs_(state).forEach(function (p) {
    if (p.status === 'dinlenme' || p.status === 'kur') return;
    const clutches = pairClutches_(p);
    const c = clutches[clutches.length - 1];
    if (!c || c.closed) return;
    const hasInc = isDate_(c.incubationStartDate);
    const hatched = isDate_(c.hatchDate);
    // Eski kayıtlarda yalnızca eşleşme tarihi olabilir → yatış tahmini
    const inc = hasInc ? c.incubationStartDate : (isDate_(c.matingDate) ? addDays_(c.matingDate, 8) : '');
    if (!inc && !hatched) return;
    const hatch = hatched ? c.hatchDate : addDays_(inc, dInc);
    const chicks = Array.isArray(c.chicks) ? c.chicks.length : 0;

    const list = [];
    if (inc && !hasInc) list.push(['incubation', 'Tahmini Yatış', inc]);
    if (inc && !hatched && !num_(c.fertileCount) && !num_(c.chickCount)) list.push(['candling', 'Döl Kontrolü', addDays_(inc, dCandle)]);
    if (!hatched && !num_(c.chickCount)) list.push(['hatch', 'Tahmini Çıkış', hatch]);
    if (!c.ringed && !(chicks > 0 && chicks >= num_(c.chickCount))) list.push(['ringing', 'Bilezik Takma', addDays_(hatch, dRing)]);
    list.push(['weaning', 'Yeme Düşme / Yavru Ayırma', addDays_(hatch, dWean)]);

    list.forEach(function (m) {
      if (m[2] < today) return;
      const title = (p.name || 'Çift') + ': ' + m[1];
      items.push({
        key: [p.id, c.id || '', m[0], m[2], title].join('|'),
        title: title,
        date: m[2],
        desc: 'Kafes: ' + (p.cage || '-') + '\nSaka & Kanarya Üretim Pro tarafından oluşturuldu.'
      });
    });
  });
  return items;
}

function getCalendar_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('CAL_ID');
  let cal = id ? CalendarApp.getCalendarById(id) : null;
  if (!cal) {
    const found = CalendarApp.getOwnedCalendarsByName(TAKVIM_ADI);
    cal = found.length ? found[0] : CalendarApp.createCalendar(TAKVIM_ADI);
    props.setProperty('CAL_ID', cal.getId());
  }
  return cal;
}

function syncCalendar_(ss, state) {
  if (!TAKVIM_ESITLE) return 'kapalı';
  const tz = ss.getSpreadsheetTimeZone();
  const today = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
  const desired = buildCalendarItems_(state, today);
  const desiredKeys = {};
  desired.forEach(function (it) { desiredKeys[it.key] = true; });

  let sheet = ss.getSheetByName(CAL_SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(CAL_SHEET_NAME);
    sheet.hideSheet();
  }
  const lastRow = sheet.getLastRow();
  const existing = lastRow ? sheet.getRange(1, 1, lastRow, 2).getDisplayValues() : [];
  const existingMap = {};
  existing.forEach(function (r) { if (r[0]) existingMap[r[0]] = r[1]; });

  const toDelete = Object.keys(existingMap).filter(function (k) { return !desiredKeys[k]; });
  const toCreate = desired.filter(function (it) { return !existingMap[it.key]; });
  if (!toDelete.length && !toCreate.length) return 'güncel';

  const cal = getCalendar_();
  const keep = {};
  Object.keys(existingMap).forEach(function (k) { if (desiredKeys[k]) keep[k] = existingMap[k]; });

  toDelete.forEach(function (k) {
    const date = k.split('|')[3] || '';
    if (date < today) return; // geçmiş etkinliklere dokunma
    try {
      const ev = cal.getEventById(existingMap[k]);
      if (ev) ev.deleteEvent();
    } catch (e) { /* etkinlik elle silinmiş olabilir */ }
  });

  let created = 0;
  toCreate.slice(0, CAL_MAX_CREATE).forEach(function (it) {
    const hh = ('0' + TAKVIM_SAATI).slice(-2);
    const start = Utilities.parseDate(it.date + ' ' + hh + ':00', tz, 'yyyy-MM-dd HH:mm');
    const end = new Date(start.getTime() + 30 * 60000);
    const ev = cal.createEvent(it.title, start, end, { description: it.desc });
    try { ev.addPopupReminder(TAKVIM_HATIRLATMA_DK); } catch (e) { /* varsayılan bildirim kalır */ }
    keep[it.key] = ev.getId();
    created++;
  });

  const rows = Object.keys(keep).map(function (k) { return [k, keep[k]]; });
  sheet.clearContents();
  if (rows.length) {
    const range = sheet.getRange(1, 1, rows.length, 2);
    range.setNumberFormat('@');
    range.setValues(rows);
  }
  return created + ' eklendi, ' + toDelete.length + ' kaldırıldı';
}

/* ======================== WEB UYGULAMASI ======================== */

function newRev_() {
  return new Date().toISOString() + '-' + Math.random().toString(36).slice(2, 7);
}

/** Tarayıcıdan açıldığında yalnızca servisin çalıştığını gösterir; veri döndürmez. */
function doGet() {
  return jsonOutput_({
    ok: true,
    info: 'Üretim Pro eşitleme servisi çalışıyor.',
    keyReady: getSyncKey_().length >= 8
  });
}

function doPost(e) {
  try {
    const rawBody = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    if (rawBody.length > MAX_BODY_CHARS) return jsonOutput_({ ok: false, error: 'Veri paketi çok büyük.' });
    const body = JSON.parse(rawBody);

    if (getSyncKey_().length < 8) {
      return jsonOutput_({ ok: false, error: 'Anahtar ayarlanmamış. Apps Script editöründe anahtarOlustur işlevini çalıştırın.' });
    }
    if (!validateKey_(body.key)) {
      return jsonOutput_({ ok: false, error: 'Güvenlik anahtarı hatalı.' });
    }

    const ss = getTargetSpreadsheet_();

    // Hafif denetim: yalnızca sürüm etiketini döndürür (cihazlar dakikada bir sorar)
    if (body.action === 'check') {
      const st = ss.getSheetByName(STATE_SHEET_NAME);
      const rev = st && st.getLastRow() >= 2 ? String(st.getRange(1, 2).getDisplayValue() || '') : '';
      return jsonOutput_({ ok: true, rev: rev });
    }

    const lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      const stored = readStoredState_(ss);

      if (body.action === 'pull') {
        if (!stored) return jsonOutput_({ ok: true, empty: true, rev: '' });
        return jsonOutput_({ ok: true, empty: false, rev: stored.rev, state: stored.state });
      }

      if (body.action === 'push') {
        if (!body.state || typeof body.state !== 'object' || !Array.isArray(body.state.pairs)) {
          return jsonOutput_({ ok: false, error: 'Geçersiz veri paketi.' });
        }
        // Bu cihaz veriyi okuduktan sonra başka bir cihaz yazmışsa: ezme, güncel veriyi geri gönder
        if (stored && stored.rev !== String(body.baseRev || '')) {
          return jsonOutput_({ ok: false, conflict: true, empty: false, rev: stored.rev, state: stored.state });
        }

        const rev = newRev_();
        try { maybeSnapshot_(ss, stored, body.state); } catch (err) { /* geçmiş kaydı eşitlemeyi engellemesin */ }
        writeStoredState_(ss, body.state, rev);

        let sheetsNote = 'ok';
        try { syncReadableSheets_(ss, body.state); } catch (err) { sheetsNote = 'hata: ' + err.message; }
        let calendarNote = '';
        try { calendarNote = syncCalendar_(ss, body.state); } catch (err) { calendarNote = 'hata: ' + err.message; }

        return jsonOutput_({
          ok: true,
          rev: rev,
          pairCount: activePairs_(body.state).length,
          sheets: sheetsNote,
          calendar: calendarNote
        });
      }

      return jsonOutput_({ ok: false, error: 'Bilinmeyen işlem.' });
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    return jsonOutput_({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}
