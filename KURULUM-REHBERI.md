# Saka & Kanarya Üretim Pro — Kurulum ve Güncelleme Rehberi (v3)

Bu sürümde eşitleme artık veri ezmiyor, güvenlik anahtarı koddan çıktı, çiftlerin birden çok kuluçka turu var, Kanarya/Saka/Topaz/Satinet ayrı bölümlerde ve 30 günlük kür programı eklendi. Uygulama dosyaları **ve** Apps Script kodu birlikte güncellenmelidir; yalnızca biri güncellenirse eşitleme "Apps Script kodu eski sürüm" hatası verir (verileriniz cihazda durmaya devam eder).

---

## A. Mevcut kurulumu v2'ye güncelleme (sırayla)

### 1. Önce yedek alın
Eski uygulamada **Yedek → JSON Dosyası İndir**. Bir sorun olursa bu dosyayı yeni sürümde **Ayarlar → Yedek → Geri Yükle** ile geri yükleyebilirsiniz (eski yedekler kabul edilir).

### 2. GitHub'daki dosyaları değiştirin
Deponuza şu dosyaları yükleyip eskilerinin üzerine yazın:

`index.html`, `styles.css`, `app.js`, `sw.js`, `manifest.webmanifest`, `icons/` klasörü

- `google-apps-script.gs` dosyasını da depoya koyabilirsiniz; içinde artık anahtar yok.
- `google-sites-embed.html` yalnızca Google Sites kullanıyorsanız gerekir (Bölüm D).

### 3. Apps Script kodunu değiştirin
1. Google E-Tablonuzu açın → **Uzantılar → Apps Script**.
2. Eski kodun tamamını silin, yeni `google-apps-script.gs` içeriğini yapıştırın, **Kaydet**.
3. Üstteki işlev listesinden **`anahtarOlustur`** seçin → **Çalıştır**.
   - Google yeniden izin ister (bu sürüm Google Takvim'e de yazdığı için). **Gelişmiş → … sayfasına git → İzin ver**.
   - Alttaki **Yürütme günlüğü**nde `GÜVENLİK ANAHTARINIZ: …` satırı çıkar. Anahtarı kopyalayın.
4. **Dağıt → Dağıtımları yönet** → mevcut dağıtımın yanındaki **kalem** simgesi → **Sürüm: Yeni sürüm** → **Dağıt**.
   - Bu yolla `/exec` adresiniz **değişmez**. ("Yeni dağıtım" seçerseniz adres değişir; o zaman yeni adresi uygulamaya girmeniz gerekir.)

### 4. Uygulamada yeni anahtarı girin
Her cihazda bir kez: **Ayarlar → Güvenlik anahtarı** kutusuna yeni anahtarı yapıştırın → **Ayarları Güncelle ve Eşitle**. `/exec` adresiniz cihazda kayıtlı kalır, yeniden girmeniz gerekmez.

Eski anahtar (`uretim-pro-2026`) artık çalışmaz; GitHub'da herkese açık olduğu için bilerek iptal edildi.

### 5. iPhone'da ana ekrandaki uygulama
Uygulamayı açın, kapatın, tekrar açın. İkinci açılışta yeni sürüm gelir (alt menüde **Bugün** ve **Ayarlar** sekmelerini görüyorsanız günceldir).

---

## B. Yenilikler nasıl çalışır?

### Eski verileriniz ne olur?
İlk açılışta kendiliğinden yeni biçime çevrilir: tarih ve yumurta sayıları çiftin **1. turuna** taşınır, **Dinlenme** durumundaki çiftler **Kür** olur. Kaldırılan **Melez** bölümündeki çiftler **Kanarya** bölümüne alınır; istediğiniz bölüme **Çifti Düzenle → Bölüm** ile taşıyabilirsiniz. Hiçbir kayıt silinmez.

### Eşitleme ve canlı durum göstergesi
Sağ üstteki gösterge her an ne olduğunu söyler:

| Gösterge | Anlamı |
|---|---|
| Kaydediliyor… | Değişiklik cihaza yazıldı, E-Tabloya gönderilmek üzere |
| Eşitleniyor… | Şu an gönderiliyor / alınıyor |
| Eşitlendi 22:41 | Her şey E-Tabloda; saat son eşitleme zamanı |
| Çevrimdışı • bekliyor | İnternet yok; değişiklik cihazda, bağlanınca kendiliğinden gider |
| Eşitlenemedi | Sorun var; başlığın altında nedeni ve **Tekrar Dene** düğmesi çıkar |

- Göstergeye dokunmak hemen eşitler.
- Eşitleme şu anlarda kendiliğinden yapılır: uygulama açılınca, uygulamaya geri dönünce, her veri değişikliğinden yaklaşık 1 saniye sonra, alt menüde sekme değiştirince ve açık kaldığı sürece dakikada bir.
- Geçici bağlantı hatalarında kendiliğinden yeniden dener.
- İki cihazda yapılan değişiklikler **kayıt kayıt birleştirilir**. Aynı çifti iki cihazda birden değiştirirseniz **en son yapılan** geçerli olur.
- **Tüm verileri sil** ve **Geri Yükle** bağlı tüm cihazlara yansır; o cihazlardaki eşitlenmemiş değişiklikler kaybolur.

### Bölümler: Kanarya, Saka, Topaz, Satinet
**Çiftler** sekmesinin üstünden bölüm seçilir. Arama kutusu tüm bölümlerde arar. Her bölümün yumurta, döllülük, çıkış ve yavru özeti ayrıdır. Bir bölümdeyken **+** ile eklenen çift o bölüme kaydedilir.

### Kuluçka turları, çıkış tarihi ve yavru yaşı
- Turda iki tarih vardır: **Yatış tarihi** ve **Yavru çıkış tarihi**.
- Yatış tarihi girince durum kendiliğinden **Kuluçka**, çıkış tarihi girince **Yavru** olur.
- Çıkış tarihi girilince yavruların **kaç günlük** olduğu hesaplanır; çift kartında ve çift detayında görünür.
- **Bugün** ekranındaki takvimde yalnızca **Bilezik Takma** ve **Yeme Düşme / Yavru Ayırma** günleri listelenir.
- Bilezik takma (çıkıştan 6 gün sonra) ve yeme düşme / yavru ayırma (yavru **30 günlükken**, yani çıkış tarihinden 30 gün sonra) günleri çıkış tarihine göre hesaplanır. Çıkış tarihi girilmediyse yatıştan 13 gün sonrası tahmini çıkış sayılır.
- Bu süreleri **Ayarlar → Takvim Süreleri**'nden istediğiniz zaman değiştirebilirsiniz; tüm çiftlerin takvimi ve Google Takvim etkinlikleri yeni sürelere göre güncellenir ve diğer cihazlara da eşitlenir.
- **Yavru bilezikleri:** çift detayında kutuya bilezik numarasını yazıp **Ekle**'ye basın. Anne ve baba, çiftin bileziklerinden kendiliğinden gelir ve E-Tablodaki **Yavrular** sayfasına yazılır.
- **Yeni Tur** önceki turu kapatır; eski turun verisi **Geçmiş Turlar**'da kalır.

### Kafesler
Alt menüdeki **Kafesler** sekmesi tüm kafesleri numara sırasıyla (1, 2, 3 …) 4'lü sıralar hâlinde gösterir; yeni eklenen kafes sırasındaki yerine girer.

- **Yeşil:** kafeste yavru var. **Kırmızı:** yumurta var, henüz çıkmadı. **Beyaz:** yavru da yumurta da yok.
- Her kutuda kafes numarası, bölüm (Kanarya, Saka, Topaz, Satinet) ve çift adı yazar. Yavrulu kafeste yavru sayısı ve kaç günlük oldukları, yumurtalı kafeste yumurta sayısı ve kuluçka günü görünür.
- Yavrulu kafesin hemen altında bilezik kutusu vardır: **Bilezik takıldı** (yeşil çerçeveli) ya da **Bilezik takılmadı** (kırmızı).
- Kutuya dokununca kafesteki çift, anne-baba bileziği, yavru sayısı ve yaşı açılır. Buradan **Bilezik takılmadı / Bilezik takıldı** seçilir.
- Tüm yavruların bilezik numarası girilince durum kendiliğinden "takıldı" olur.
- Kafes numarası çiftin **Kafes** alanından alınır ("Kafes 3", "3" veya "K3" yazılabilir).

### Üretim özeti ve Excel'e aktarma
**Ayarlar → Üretim Özeti** her turda (1. tur, 2. tur …) çıkan toplam yavru sayısını bölüm bölüm gösterir.

- **Tüm Kuşları Excel'e Aktar:** Kanarya, Saka, Topaz ve Satinet ayrı sayfalarda; ayrıca "Yavrular" ve "Tur Özeti" sayfaları.
- **Kanarya / Saka / Topaz / Satinet:** yalnızca o bölümün dosyası.
- Telefonda düğmeye basınca paylaşım menüsü açılır; **Excel**'i seçerseniz dosya Excel'de açılır, **Dosyalara Kaydet** ile saklanır. Telefonda Excel yüklü değilse iPhone'da Numbers, Android'de Google E-Tablolar da açar.

### Üretim öncesi kür (30 gün)
1. **Bakım → Kür Programı**'nda 1. günden 30. güne kadar her gün ne verileceğini yazın veya listeden seçin. Program bir kez yazılır.
2. Bir çifti küre almak için çift detayında durumu **Kür** yapın. Başlangıç bugün sayılır; daha önce başladıysanız **Kür başlangıcı** tarihini değiştirin.
3. O günün uygulaması çiftin kartında ve detayında görünür.
4. 30 gün dolunca uygulama **Hazırlığa Geçir** önerir.

### Geçmiş (yanlışlıkla silmeye karşı)
E-Tablonuzdaki **`_Gecmis`** sayfasında son 30 sürüm saklanır (en sık saatte bir, ayrıca her çift silinmesinden önce).

Geri dönmek için: E-Tabloyu yenileyin → üst menüde **Üretim Pro → Geçmişten geri yükle…** → `_Gecmis` sayfasındaki satır numarasını yazın.

### Google Takvim bildirimleri
Her eşitlemede döl kontrolü, tahmini çıkış, bilezik takma ve ayırma günleri Google Takviminizde **"Üretim Pro"** adlı ayrı bir takvime yazılır (saat 09:00, 30 dakika önce bildirim).

- Telefonda bildirim için Google Takvim uygulamasında (veya iPhone Takvim'e Google hesabınızı eklediyseniz orada) **Üretim Pro** takviminin işaretli olması yeterlidir.
- Tarih değişince etkinlik de güncellenir; çift küre alınınca veya silinince etkinlikleri kalkar.
- İstemiyorsanız Apps Script kodunun başındaki `TAKVIM_ESITLE = true` satırını `false` yapıp yeni sürüm olarak dağıtın. Saat ve bildirim süresi de aynı yerden değişir.

### E-Tablodaki sayfalar
| Sayfa | İçerik |
|---|---|
| Çiftler | Her çift, bölümü, anne-baba bileziği, tur sayısı, toplamlar, döllülük ve çıkış yüzdesi |
| Kuluçka Turları | Her turun yatış ve çıkış tarihi, sayıları |
| Yavrular | Yavru bileziği, baba ve anne bileziği, çift, çıkış tarihi |
| Kür Programı | 30 günlük program |
| Bakım Kayıtları | Gün gün tamamlanan bakımlar |
| `_Gecmis` | Eski sürümler (dokunmayın) |
| `_AppState`, `_Takvim` | Gizli teknik sayfalar (dokunmayın) |

Bu sayfalar her eşitlemede yeniden yazılır; **elle yaptığınız değişiklikler uygulamaya geçmez**. Veriyi uygulamadan düzenleyin.

---

## C. Sıfırdan kurulum

### Uygulamayı yayınlama (GitHub Pages)
1. GitHub'da yeni bir depo oluşturun, dosyaları yükleyin.
2. **Settings → Pages → Branch: `main` / `(root)`** → Kaydet.
3. Birkaç dakika sonra `https://kullaniciadiniz.github.io/depo-adi/` adresi açılır.
4. iPhone **Safari**'de açın → **Paylaş → Ana Ekrana Ekle**.

### Google E-Tablo eşitleme
1. Google Drive'da boş bir **Google E-Tablo** oluşturun.
2. **Uzantılar → Apps Script** → varsayılan kodu silin, `google-apps-script.gs` içeriğini yapıştırın, kaydedin.
3. **`anahtarOlustur`** işlevini çalıştırın, izinleri onaylayın, günlükteki anahtarı kopyalayın.
4. **Dağıt → Yeni dağıtım → Tür: Web uygulaması** → Yürütme: **Ben**, Erişimi olanlar: **Herkes** → **Dağıt**.
5. Verilen `…/exec` adresini ve anahtarı uygulamada **Ayarlar** sekmesine girin → **Bağla ve Eşitle**. Diğer cihazda da aynısını yapın.

---

## D. Google Sites kullanıyorsanız
`google-sites-embed.html` dosyasının tüm içeriğini kopyalayıp Google Sites'ta **Ekle → Yerleştir → Kod yerleştir** kutusuna yapıştırın. Google Sites'ta tarayıcı hafızası kalıcı olmadığı için E-Tablo eşitlemesini mutlaka bağlayın. Ana ekrana tam ekran kurulum için GitHub Pages adresi önerilir.

---

## E. Anahtarı nereden alırım?
Anahtar Google hesabınızda, Apps Script projesinin içinde saklanır; kod dosyasında veya GitHub'da görünmez.

- **İlk kez:** Apps Script editöründe `anahtarOlustur` işlevini çalıştırınca alttaki **Yürütme günlüğü**nde `GÜVENLİK ANAHTARINIZ: …` satırında yazar.
- **Sonradan görmek için (en kolayı):** E-Tabloyu açın → üst menüde **Üretim Pro → Anahtarı göster**. (Menü görünmüyorsa sayfayı yenileyin.)
- **Diğer yol:** Apps Script editöründe soldaki **dişli (Proje Ayarları)** → en altta **Komut dosyası özellikleri** → `SYNC_KEY` satırı.

Bakım listesindeki her satırın sağındaki **kalem** ile bakımın adını ve sıklığını değiştirebilir veya silebilirsiniz.

---

## F. Sorun giderme
| Mesaj | Çözüm |
|---|---|
| Apps Script kodu eski sürüm | Bölüm A-3'ü uygulayın; 4. adımda **Yeni sürüm** seçmeyi unutmayın. |
| Güvenlik anahtarı hatalı | E-Tabloda **Üretim Pro → Anahtarı göster** ile anahtarı görüp yeniden girin (bkz. "Anahtarı nereden alırım?"). |
| Anahtar ayarlanmamış | Apps Script'te `anahtarOlustur` işlevini çalıştırın. |
| Geçersiz yanıt | Dağıtımda erişim **Herkes** olmalı; adres `/exec` ile bitmeli. |
| Takvim: hata… | `anahtarOlustur`'u bir kez daha çalıştırıp takvim iznini onaylayın. |

Anahtarı kaybederseniz veya biriyle paylaştıysanız `anahtarOlustur`'u yeniden çalıştırın; eski anahtar iptal olur, yenisini cihazlarınıza girersiniz.

## Kasa (satış, gelir, gider)

Alt menüdeki **Kasa** sekmesi paranın hesabını tutar. Ayarlar artık sağ üstteki dişli simgesinde.

- **+ Satış:** Çifti seçin, satılan yavruların bilezik numaralarına dokunun (bileziksiz yavrular için adet girin), yavru başı fiyatı yazın. Kaydedince yavrular kafesten düşer, para kasaya gelir yazılır. Aynı düğme çift detayında ve kafes penceresinde **Yavru Sat** adıyla da var.
- **+ Gider:** Tutarı yazın, nereye harcandığını seçin (Yem, Vitamin / İlaç, Kafes / Malzeme, Bilezik, Veteriner, Kuş alımı, Diğer).
- **+ Gelir:** Yavru satışı dışındaki gelirler (örneğin damızlık kuş satışı).
- **Aylık / Yıllık / Toplam:** Üstteki düğmelerle dönemi seçin, oklarla ay ya da yıl değiştirin. Koyu kutuda o dönemin kârı ya da zararı görünür.
- Bir kayda dokunarak düzeltebilir ya da silebilirsiniz. **Satışı silerseniz yavrular kafese geri döner.**
- Bir kafesteki yavruların hepsi satılınca kafes kutusu beyaza döner. Satılan yavrular çiftin üretim sayılarında (Üretim Özeti, Excel) kalmaya devam eder.
- **Kasayı Excel'e Aktar:** "Kasa Hareketleri" ve "Aylık Özet" sayfalarını verir. "Tüm Kuşları Excel'e Aktar" dosyasında da bu iki sayfa bulunur.
- Kasa kayıtları diğer verilerle birlikte eşitlenir. Apps Script'i güncellerseniz E-Tablo'da **Kasa** adlı bir sayfa da oluşur (güncellemeseniz de kayıtlar eşitlenir, yalnızca bu sayfa oluşmaz).

**Önemli:** Uygulamayı kullandığınız bütün telefonlarda yeni sürüm açılmış olmalı. Eski sürümde kalan bir cihaz kayıt yaparsa kasa kayıtlarını buluta yazarken düşürebilir.
