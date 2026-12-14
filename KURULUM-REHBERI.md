# Saka & Kanarya Üretim Pro — Yayınlama ve iPhone Kurulum Rehberi

iPhone cihazlara doğrudan Android `.apk` dosyası kurulamadığı için uygulama standart web teknolojileriyle hazırlanmıştır. İhtiyacınıza göre iki farklı ücretsiz yayınlama yönteminden birini seçebilirsiniz.

> **Önemli Tavsiye:** iPhone Safari'de **"Ana Ekrana Ekle"** yaptığınızda uygulamanın kendi ikonuyla ve tam ekran (adres çubuğu olmadan) açılmasını istiyorsanız **Yöntem 1 (Ücretsiz Statik Hosting)** kullanmanız gerekir. Google Sites gömülü kodu bir `iframe` içinde çalıştırdığı için iPhone tam ekran PWA modunu doğrudan desteklemez.

---

## Yöntem 1: Ücretsiz Web Adresinde Yayınlama ve iPhone'a Uygulama Gibi Kurma (Önerilen)

### A. Netlify Drop ile 1 Dakikada Yayınlama (Kod/Git Gerektirmez)
1. Bilgisayarınızda [https://app.netlify.com/drop](https://app.netlify.com/drop) adresini açın (ücretsiz hesap oluşturabilirsiniz).
2. Bu klasördeki tüm dosyaları (`index.html`, `styles.css`, `app.js`, `manifest.webmanifest`, `sw.js` ve `icons/` klasörü) sürükleyip Netlify Drop alanına bırakın.
3. Netlify size `https://rastgele-ad.netlify.app` şeklinde ücretsiz bir HTTPS adresi verecektir (isterseniz Site Settings'den adını değiştirebilirsiniz).

### B. GitHub Pages ile Ücretsiz Yayınlama
1. GitHub'da ücretsiz yeni bir depo (ör. `kus-uretim-pro`) oluşturun.
2. `index.html`, `styles.css`, `app.js`, `manifest.webmanifest`, `sw.js` ve `icons/` klasörünü depoya yükleyin.
3. Depoda **Settings → Pages → Build and deployment → Branch: `main` / `/ (root)`** seçip kaydedin.
4. Birkaç dakika içinde `https://kullaniciadiniz.github.io/kus-uretim-pro/` adresi açılacaktır.

### C. iPhone Safari'de "Ana Ekrana Ekle" Adımları
1. Yayınladığınız HTTPS adresini **iPhone Safari** tarayıcısında açın (Chrome değil, **Safari** kullanın).
2. Ekranın alt ortasındaki **Paylaş** (yukarı ok simgesi) butonuna dokunun.
3. Listeden **"Ana Ekrana Ekle"** (Add to Home Screen) seçeneğine dokunun.
4. Uygulama adını (`Üretim Pro`) onaylayıp sağ üstten **Ekle**'ye basın.
5. Artık ana ekrandaki simgeden açtığınızda tarayıcı çubuğu olmadan tam ekran bir iPhone uygulaması gibi çalışır ve çevrimdışı da açılır.

---

## Yöntem 2: Google Sites (`sites.google.com`) Üzerinde Ücretsiz Yayınlama

Google Sites sayfalarına dışarıdan `.js`/`.css` dosyası yüklenemediği için hazırlanmış tek dosyalık **`google-sites-embed.html`** dosyasını kullanın:

1. [https://sites.google.com](https://sites.google.com) adresinden yeni bir site oluşturun.
2. Sağ menüden **Ekle (Insert) → Yerleştir (Embed)** seçeneğine tıklayın.
3. Açılan pencerede **Kod yerleştir (Embed code)** sekmesine geçin.
4. Bilgisayarınızda **`google-sites-embed.html`** dosyasını Not Defteri / Metin Düzenleyici ile açıp tüm içeriği kopyalayın (`Ctrl+A`, `Ctrl+C`) ve Google Sites'taki kod kutusuna yapıştırın (`Ctrl+V`).
5. **İleri → Ekle** diyerek bileşeni sayfaya yerleştirin.
6. Yerleşen kutunun kenarlarından tutup yüksekliğini mobil ekranı rahat kaplayacak şekilde uzatın (ör. tam sayfa genişliği ve yüksek bir çerçeve).
7. Sağ üstten **Yayınla (Publish)** butonuna basıp sitenize bir adres verin.

### Google Sites Kullanırken Dikkat Edilecekler (Yedekleme)
- Google Sites gömülü kodları korumalı bir `iframe` içinde çalıştırır. Özellikle iPhone Safari'de tarayıcı gizlilik kuralları `iframe` içindeki `localStorage` verilerini belirli aralıklarla temizleyebilir veya kısıtlayabilir.
- Uygulama böyle bir kısıtlama algıladığında üst kısımda **"Kısıtlı Depolama Modu"** uyarısı gösterir.
- Veri kaybı yaşamamak için **Yedek** sekmesinden düzenli olarak **JSON Dosyası İndir** / **Yedeği Panoya Kopyala** butonunu kullanın ya da aşağıdaki **Google E-Tablo Eşitleme** adımını kurarak tüm verilerinizi kendi Google E-Tablonuzda güvenle saklayın.

---

## Yöntem 3: Google E-Tablo ile Otomatik Bulut Eşitleme (iPhone ↔ Bilgisayar)

Çerezler silinse bile kayıtlarınızın kaybolmaması ve iPhone ile bilgisayar arasında verilerin otomatik eşitlenmesi için kendi ücretsiz **Google E-Tablo** dosyanızı bağlayabilirsiniz:

1. Google Drive'da yeni, boş bir **Google E-Tablo** oluşturun (ör. `Saka Kanarya Üretim Pro`).
2. Üst menüden **Uzantılar → Apps Script** seçeneğine tıklayın.
3. Açılan editördeki varsayılan kodu silin ve klasördeki `google-apps-script.gs` dosyasının tüm içeriğini yapıştırın.
4. En üstteki `SYNC_KEY` satırındaki şifreyi (`uretim-pro-2026`) isterseniz kendi belirlediğiniz bir anahtarla değiştirin ve **Kaydet** simgesine basın.
5. Sağ üstten **Dağıt (Deploy) → Yeni dağıtım (New deployment)** seçin:
   - **Tür:** Web uygulaması (Web app)
   - **Yürütme:** Ben (Me)
   - **Erişimi olanlar:** Herkes (Anyone)
6. **Dağıt** butonuna basın. İlk seferde Google izin onayı ister: *"Bu uygulama Google tarafından doğrulanmadı"* ekranında **Gelişmiş → ... sayfasına git → İzin Ver** adımlarını onaylayın.
7. Verilen `https://script.google.com/macros/s/.../exec` adresini kopyalayın.
8. Uygulamada **Yedek → Google E-Tablo Eşitleme** bölümüne bu URL'yi ve `SYNC_KEY` anahtarını yapıştırıp **"Bağla ve Eşitle"** butonuna dokunun.
9. Aynı URL ve güvenlik anahtarını hem iPhone'unuzda hem bilgisayarınızda bir kez girdiğinizde tüm çiftleriniz ve bakım kayıtlarınız otomatik olarak eşitlenir; ayrıca Google E-Tablonuzda **Çiftler** ve **Bakım Kayıtları** sekmelerinde düzenli tablo olarak görüntülenir.
