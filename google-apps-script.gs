/**
 * Saka & Kanarya Üretim Pro — Google E-Tablo Eşitleme Servisi
 *
 * Kurulum:
 * 1. Google Drive'da yeni bir Google E-Tablo oluşturun.
 * 2. Üst menüden: Uzantılar -> Apps Script yolunu izleyin.
 * 3. Bu dosyanın tüm içeriğini yapıştırın ve SYNC_KEY değerini kendi şifrenizle değiştirin.
 * 4. Sağ üstten: Dağıt -> Yeni dağıtım -> Tür: Web uygulaması
 *    - Yürütme: Ben (Me)
 *    - Erişimi olanlar: Herkes (Anyone)
 * 5. Çıkan /exec ile biten Web Uygulaması URL'sini uygulamadaki "Yedek" sekmesine yapıştırın.
 */

const SYNC_KEY = 'uretim-pro-2026'; // İsteğe bağlı: Kendi gizli anahtarınızla değiştirin
const STATE_SHEET_NAME = '_AppState';
const PAIRS_SHEET_NAME = 'Çiftler';
const CARE_SHEET_NAME = 'Bakım Kayıtları';
const CHUNK_SIZE = 40000; // Google Sheets hücre sınırı (50.000 karakter) altında kalmak için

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

function jsonOutput(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function validateKey(providedKey) {
  if (!SYNC_KEY) return true;
  return String(providedKey || '').trim() === String(SYNC_KEY).trim();
}

function getOrCreateSheet(ss, name) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
  }
  return sheet;
}

function readStoredState(ss) {
  const sheet = ss.getSheetByName(STATE_SHEET_NAME);
  if (!sheet) return null;
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return null;

  const updatedAt = String(sheet.getRange(1, 2).getValue() || '');
  const chunkCount = Number(sheet.getRange(1, 1).getValue() || 0);
  if (!chunkCount || lastRow < chunkCount + 1) return null;

  const values = sheet.getRange(2, 1, chunkCount, 1).getValues();
  const rawJson = values.map((r) => String(r[0] || '')).join('');
  if (!rawJson) return null;

  return {
    updatedAt,
    state: JSON.parse(rawJson)
  };
}

function writeStoredState(ss, stateObj, updatedAt) {
  const sheet = getOrCreateSheet(ss, STATE_SHEET_NAME);
  const rawJson = JSON.stringify(stateObj);
  const chunks = [];
  for (let i = 0; i < rawJson.length; i += CHUNK_SIZE) {
    chunks.push([rawJson.slice(i, i + CHUNK_SIZE)]);
  }
  if (chunks.length === 0) chunks.push(['{}']);

  sheet.clearContents();
  sheet.getRange(1, 1).setValue(chunks.length);
  sheet.getRange(1, 2).setValue(updatedAt);
  sheet.getRange(2, 1, chunks.length, 1).setValues(chunks);
  if (!sheet.isSheetHidden()) {
    sheet.hideSheet();
  }
}

function syncReadableSheets(ss, stateObj) {
  // 1. Çiftler Tablosu
  const pairsSheet = getOrCreateSheet(ss, PAIRS_SHEET_NAME);
  pairsSheet.clearContents();
  const pairHeaders = [[
    'Çift Adı / No',
    'Kafes / Tava',
    'Tür / Eşleşme',
    'Mutasyon',
    'Erkek Bilezik',
    'Dişi Bilezik',
    'Durum',
    'Eşleşme Tarihi',
    'Yatış Tarihi',
    'Yumurta',
    'Dolu',
    'Yavru',
    'Notlar',
    'Son Güncelleme'
  ]];
  const pairs = Array.isArray(stateObj.pairs) ? stateObj.pairs : [];
  const pairRows = pairs.map((p) => [
    p.name || '',
    p.cage || '',
    SPECIES_LABELS[p.speciesType] || p.speciesType || '',
    p.mutation || '',
    p.maleRing || '',
    p.femaleRing || '',
    STATUS_LABELS[p.status] || p.status || '',
    p.matingDate || '',
    p.incubationStartDate || '',
    Number(p.eggCount) || 0,
    Number(p.fertileCount) || 0,
    Number(p.chickCount) || 0,
    p.notes || '',
    p.updatedAt || ''
  ]);

  const allPairRows = pairHeaders.concat(pairRows);
  pairsSheet.getRange(1, 1, allPairRows.length, pairHeaders[0].length).setValues(allPairRows);
  pairsSheet.getRange(1, 1, 1, pairHeaders[0].length).setFontWeight('bold');
  pairsSheet.setFrozenRows(1);

  // 2. Bakım Kayıtları Tablosu
  const careSheet = getOrCreateSheet(ss, CARE_SHEET_NAME);
  careSheet.clearContents();
  const routines = Array.isArray(stateObj.routines) ? stateObj.routines : [];
  const routineMap = {};
  routines.forEach((r) => { routineMap[r.id] = r.title; });

  const careHeaders = [['Tarih', 'Tamamlanan Bakımlar', 'Adet']];
  const careLogs = stateObj.careLogs && typeof stateObj.careLogs === 'object' ? stateObj.careLogs : {};
  const sortedDates = Object.keys(careLogs).sort().reverse();
  const careRows = sortedDates
    .filter((d) => Array.isArray(careLogs[d]) && careLogs[d].length > 0)
    .map((d) => {
      const names = careLogs[d].map((id) => routineMap[id] || id);
      return [d, names.join(', '), names.length];
    });

  const allCareRows = careHeaders.concat(careRows);
  careSheet.getRange(1, 1, allCareRows.length, 3).setValues(allCareRows);
  careSheet.getRange(1, 1, 1, 3).setFontWeight('bold');
  careSheet.setFrozenRows(1);
}

function doGet(e) {
  try {
    const params = (e && e.parameter) ? e.parameter : {};
    if (!validateKey(params.key)) {
      return jsonOutput({ ok: false, error: 'Geçersiz güvenlik anahtarı.' });
    }

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const stored = readStoredState(ss);
    if (!stored) {
      return jsonOutput({ ok: true, empty: true, updatedAt: null });
    }

    return jsonOutput({
      ok: true,
      empty: false,
      updatedAt: stored.updatedAt,
      state: stored.state
    });
  } catch (err) {
    return jsonOutput({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

function doPost(e) {
  try {
    const rawBody = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    const body = JSON.parse(rawBody);

    if (!validateKey(body.key)) {
      return jsonOutput({ ok: false, error: 'Geçersiz güvenlik anahtarı.' });
    }
    if (!body.state || typeof body.state !== 'object') {
      return jsonOutput({ ok: false, error: 'Geçersiz veri paketi.' });
    }

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const lock = LockService.getScriptLock();
    lock.waitLock(10000);

    try {
      const updatedAt = body.state.updatedAt || new Date().toISOString();
      writeStoredState(ss, body.state, updatedAt);
      syncReadableSheets(ss, body.state);

      return jsonOutput({
        ok: true,
        updatedAt: updatedAt,
        pairCount: Array.isArray(body.state.pairs) ? body.state.pairs.length : 0
      });
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    return jsonOutput({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}
