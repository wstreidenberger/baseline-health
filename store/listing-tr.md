# Play Store listing (Türkçe)

Status: maschinell übersetzt aus listing-en.md (03.11.2026, Version 1.2). Nicht von Muttersprachlern geprüft; vor der Veröffentlichung gegenlesen lassen. Fachbegriffe nach src/i18n/glossar.md, Anrede wie in der App. Limits: Titel 30, Kurzbeschreibung 80, Beschreibung 4000 (`node store/check-listings.mjs`). Regeln: Wellness und Information, keine Diagnose-, Heil- oder Therapieversprechen; Aniva nur als gekennzeichneter Empfehlungslink.

## Title
Baseline: Uzun Ömür Takibi

## Short description
Kan, antrenman, uyku, uzun ömür: yerel, kendi yapay zekân, doktor raporu

## Full description
Baseline, biyohacking ve uzun ömür için kişisel sağlık günlüğündür: kan değerleri, antrenman, uyku, beslenme, takviyeler, iyi oluş ve ölçümler tek yerde. Varsayılan olarak verilerin cihazında kalır: hesap yok, reklam yok, takip yok.

BASELINE KONTROLÜYLE BAŞLA

Baseline kontrolü seni başlangıç değerlerinin içinden geçirir: profil, başlangıç kan paneli, kondisyon testleri (VO2max tahmini, kavrama gücü, oturup kalkma testi, tek ayak üzerinde durma), vücut ölçüleri ve ilk antrenman planı.

BASELINE NELER YAPAR

Kan değerleri: laboratuvar sonuçlarını kaydet, her belirteci zaman içinde izle, referans aralıkları, birim dönüştürme, biyolojik yaş.
Antrenman: rotasyonlu planlar, setler, dinlenme sayacı, rekorlar, vücut haritalı animasyonlu hareket dizileri.
Uyku ve toparlanma: uyku evreleri, dinlenme nabzı, KHD, nabız bölgeleri, giyilebilir cihazından gelen toparlanma puanı.
Uzun ömür: yayımlanmış bir norm tablosuyla karşılaştırılan VO2max, kavrama gücü, vücut kompozisyonu, CGM'inden günlük glikoz eğrisi ve özet değerler.
Alım ve enjeksiyonlar: işaretlenecek günlük paketler, zaman içinde düzenlilik, bölge rotasyonlu enjeksiyon kaydı.
İyi oluş ve deneyler: günlük check-in; ölçüm serilerinden iki dönemi karşılaştır (yalnızca istatistik, yorum yok).
Beslenme: kalori ve protein, kendi besin veritabanın.

KENDİ YAPAY ZEKÂN

Koç, kendi API anahtarınla çalışır (Anthropic veya uyumlu bir sağlayıcı). İstediğinde öğünleri, iyi oluşu, alımları, ölçümleri ve antrenman setlerini doğrudan kaydeder; her kaydı 24 saat boyunca geri alabilirsin. Değişiklikleri ve içe aktarmaları (sonuçlar, etiketler, planlar) önce öneri olarak gösterir. Anahtar ve onay olmadan uygulama hiçbir şey göndermez.

İsteğe bağlı olarak Baseline'ı kendi Claude veya ChatGPT hesabına bağlarsın: açık onayından sonra uygulama bunun için özetleri bir sunucuya (Cloudflare, AB) yükler; bunu istediğin zaman silebilirsin. Claude ve ChatGPT yalnızca okuyabilir ve öneride bulunabilir.

DOKTOR RANDEVUSU İÇİN

Doktor raporu, kendi girdiğin verileri (kan değerleri, ilaçlar, yaşamsal bulgular, antrenman, iyi oluş, soruların) PDF olarak, istersen FHIR dosyası olarak derler. Hiçbir değerlendirme içermez. Kimin alacağına sen karar verirsin.

GİZLİLİK

Parmak izi veya cihaz PIN'iyle uygulama kilidi, kendi parolanla şifrelenmiş dışa aktarma, birden çok yerel profil, analiz SDK'sı yok. On dil; Almanca ve İngilizce dışındakilerin hepsi makine çevirisidir.

HEALTH CONNECT

İzin verirsen Baseline adımları, nabzı, dinlenme nabzını, KHD'yi, uykuyu, oksijen satürasyonunu, solunum hızını, kiloyu, vücut yağını, kan basıncını, kaloriyi, VO2max'ı, kan glikozunu ve boyu okur. Hiçbir şeyi geri yazmaz; her izni istediğin zaman geri çekebilirsin.

ÖNEMLİ NOTLAR

Baseline bir tıbbi cihaz değildir ve bilgilendirme amacı taşır. Uygulama tanı koymaz, tedavi veya dozaj önerisi vermez; referans aralıkları yol göstericidir. Raporlar ve yapay zekâ koçunun yanıtları tıbbi tavsiyenin yerini tutmaz ve hata içerebilir. Şikâyet veya acil durumda bir hekime başvur ya da yerel acil numarayı ara.

Reklam notu: Kan değerleri bölümünde ve Baseline kontrolünde Baseline, bir kan testi sağlayıcısına (Aniva) yönlendirir. Bu, öneri olarak işaretlenmiş bir yönlendirme bağlantısıdır; satın alma halinde geliştirici komisyon alabilir. Uygulama o olmadan da çalışır.

Android 8.0 veya üzeri için. Bu sürümde tüm işlevler ücretsizdir.

## Screenshots
Vorgaben und Aufnahmen wie in `store/listing-en.md` (1080 x 1920, dieselben acht Ansichten). Bildunterschriften in dieser Sprache:

| Nr. | Bildunterschrift |
|---|---|
| 1 | Günün bir bakışta |
| 2 | Hareket dizili antrenman |
| 3 | Uyku ve toparlanma |
| 4 | Zaman içinde kan değerleri |
| 5 | Kendi anahtarınla koç |
| 6 | Uzun ömür değerlerin |
| 7 | Randevun için doktor raporu |
| 8 | Verilerin sende kalır |
