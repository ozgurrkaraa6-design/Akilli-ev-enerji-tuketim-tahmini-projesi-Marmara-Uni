# 🏠 Akıllı Ev Enerji Tüketim Tahmini Projesi

> **Marmara Üniversitesi — Yazılım Mühendisliğine Giriş Dersi Kapsamında Geliştirilmiştir.**  
> Anlık sensör verileri, zaman ve takvim değişkenleri ile geçmiş tüketim alışkanlıklarını kullanarak bir sonraki saatin enerji ihtiyacını yüksek başarım oranıyla tahmin eden uçtan uca Makine Öğrenmesi (ML) ve Web mimarisi.

---

## 📌 Proje Hakkında ve Motivasyon

Enerji verimliliği ve sürdürülebilirlik, günümüz akıllı şehir ve akıllı ev konseptlerinin en kritik yapı taşlarından biridir. Bu proje; evlerde, şirketlerde ve dükkanlarda enerji tüketim alışkanlıklarını analiz ederek gelecekteki enerji ihtiyacını önceden kestirmeyi amaçlamaktadır.

Tüketimin zaman serisi (*time-series*) karakteristiği göz önünde bulundurularak, geçmiş ölçümlerden zamansal bağımlılıkları yansıtan öznitelikler (`lag features`) türetilmiştir. Sistem, saatlik tüketim verilerini işleyerek olası enerji israflarının önüne geçilmesine ve bütçe planlamasının optimize edilmesine imkan tanır.

---

## ✨ Öne Çıkan Özellikler

- **⏱️ Zamansal Öznitelik Mühendisliği (Lag Features):** Dün ve önceki saatlere ait tüketim verileri modele aktarılarak yüksek zamansal korelasyon yakalanmıştır.
- **🧠 Açıklanabilir Yapay Zekâ (Explainable AI - XAI):** Random Forest modeli üzerinden yapılan *Feature Importance* analizi ile tahminleri yönlendiren kritik faktörler (anlık tüketim vs. sıcaklık/saat) şeffaf hale getirilmiştir.
- **⚙️ Hiperparametre Optimizasyonu:** `GridSearchCV` kullanılarak aşırı öğrenme (*overfitting*) engellenmiş ve model başarımı en üst seviyeye çıkarılmıştır.
- **🖥️ Canlı Web Arayüzü & Bütçe Uyarısı:** Eğitilen model `.joblib` olarak aktarılarak etkileşimli kullanıcı arayüzü ile entegre edilmiş, dinamik bütçe limiti uyarı sistemleri eklenmiştir.
- **📐 Uçtan Uca Yazılım Mimarisi:** Veri ön işlemeden arayüze, UML diyagramlarından REST API hazırlığına kadar şelale (*waterfall*) modeli ilkelerine uygun yapı kurulmuştur.

---

## 🏗️ Sistem Mimarisi ve İş Akışı

Proje geliştirme süreci 5 temel aşamadan oluşan modüler bir boru hattı (*pipeline*) üzerinde yürütülmektedir:

1. **Veri Toplama:** Açık kaynaklı akademik ve endüstriyel veri depolarından (Kaggle / UCI) ham verilerin temini.
2. **Ön İşleme & Temizlik:** Eksik verilerin doldurulması (*imputation*), gürültülerin arındırılması ve aykırı değer analizi.
3. **Öznitelik Mühendisliği:** Geçmiş saatlik ölçümlerden `lag` değişkenlerinin ve takvim/zaman özniteliklerinin türetilmesi.
4. **Modelleme & Doğrulama:** Baseline (Linear Regression) yaklaşımı ile başlangıç performansı ölçümü, ardından optimize edilmiş Random Forest modelleri ile eğitimin tamamlanması.
5. **Yaygınlaştırma (Deployment):** Modelin `.joblib` formatında dışa aktarılması, arayüz entegrasyonu ve FastAPI / Docker servisine dönüştürülmesi.

---

## 📊 Veri Seti ve İkincil Veri Analizi

Projede halka açık ve güvenilir **Appliances Energy Prediction** veri seti (*ikincil veri analizi*) kullanılmıştır.

- **Veri İçeriği:** Evsel cihazların enerji tüketim değerleri (Wh), zaman damgaları (*timestamp*), iç ve dış ortam iklimsel değişkenleri (sıcaklık, nem, basınç vb.).
- **Lisans Uygunluğu:** CC BY 4.0 (Creative Commons Attribution) / Public Domain (CC0) şartlarına uygundur. Akademik, eğitimsel ve türetilmiş çalışmalara açıktır.
- **KVKK / GDPR Uyumluğu:** Veri seti doğrudan veya dolaylı kişisel veri içermez; tamamen anonimleştirilmiş cihaz ve ortam ölçümlerinden oluşur.

---

## 📈 Model Performansı ve Değerlendirme

Model eğitimi sırasında temel seviye (Baseline) modeller ile optimizasyon uygulanmış karar ağacı tabanlı modeller karşılaştırılmıştır. 

### Karşılaştırmalı Başarım Tablosu

| Model | MAE (Wh) | RMSE (Wh) | $R^2$ Skoru | Açıklama |
| :--- | :---: | :---: | :---: | :--- |
| **Linear Regression (Baseline)** | ~32.1 | ~64.3 | — | Doğrusal ilişki varsayımı yetersiz kalmıştır. |
| **Decision Tree** | 74.52 | 152.56 | -1.808 | Aşırı öğrenme (*overfitting*) gözlemlenmiştir. |
| **Random Forest (Optimize)** | **~14.5** | **~31.2** | **0.82** | **MAE'de %55, RMSE'de %51 iyileşme sağlanmıştır.** |

### Tahmin Doğrulama Analizleri
- **Zaman Serisi Çizgi Grafiği:** Test verisi üzerindeki 24 saatlik periyotlarda model tahminlerinin gerçek tüketim trendleriyle yüksek uyum sergilediği görülmüştür.
- **Serpilme Diyagramı (Scatter Plot):** Gerçek ve tahmin edilen değerlerin $y = x$ doğrusu etrafında dar bir bantta kümelendiği doğrulanmıştır.

---

## 🛠️ Kullanılan Teknolojiler

- **Programlama Dili:** Python 3.10+
- **Veri Analizi & İşleme:** Pandas, NumPy
- **Makine Öğrenmesi & Optimizasyon:** Scikit-Learn (`RandomForestRegressor`, `GridSearchCV`, `LinearRegression`)
- **Görselleştirme:** Matplotlib, Seaborn
- **Web & Arayüz:** Streamlit, HTML5, CSS3, JavaScript
- **Servis & Dağıtım:** FastAPI, Joblib, Docker, Render

---

## 📁 Proje Dizini Yapısı

```text
.
├── backend/                  # REST API ve sunucu kodları
├── frontend/                 # Web arayüzü dosyaları (HTML, CSS, JS)
├── data/                     # Veri seti dosyaları (energydata_complete.csv)
├── UML/                      # Kullanım senaryoları, sınıf ve aktivite diyagramları
├── Akilli_ev_enerji_analiz_ve_model.ipynb # Model geliştirme ve EDA notebook'u
├── Dockerfile                # Konteyner konfigürasyonu
├── README.md                 # Proje dokümantasyonu
├── demo.py                   # Canlı arayüz/demo çalıştırıcı
├── model.py                  # Model mimarisi me eğitim betiği
├── test_grafik.py            # Grafik test betikleri
└── requirements.txt          # Proje bağımlılıkları
```

---

## 🚀 Kurulum ve Çalıştırma

### 1. Repoyu Klonlayın
```bash
git clone https://github.com/ozgurrkaraa6-design/Akilli-ev-enerji-tuketim-tahmini-projesi-Marmara-Uni.git
cd Akilli-ev-enerji-tuketim-tahmini-projesi-Marmara-Uni
```

### 2. Sanal Ortam Oluşturun ve Aktifleştirin
```bash
python -m venv venv
# Windows:
venv\Scripts\activate
# Linux/macOS:
source venv/bin/activate
```

### 3. Bağımlılıkları Yükleyin
```bash
pip install -r requirements.txt
```

### 4. Uygulamayı Çalıştırın
```bash
python demo.py
```

---

## 📋 Proje Yönetimi ve Kanban Durumu

Proje geliştirme süreci Agile / Kanban metodolojisine uygun olarak yürütülmektedir:

| Yapılacaklar (To Do) | Devam Edenler (In Progress) | Tamamlananlar (Done) |
| :--- | :--- | :--- |
| CI/CD Pipeline Kurulumu (GitHub Actions) | Modelin REST API (FastAPI) olarak yayınlanması | Veri seti ön işleme ve lag öznitelik türetimi |
| Zaman Serisi Veritabanı Entegrasyonu (PostgreSQL / TimescaleDB / InfluxDB) | Canlı sensör verisi simülasyon testi | GridSearchCV hiperparametre optimizasyonu |
| | HTML / JS / CSS ile arayüz iyileştirmesi | Baseline vs. Random Forest karşılaştırması |
| | | Explainable AI (Feature Importance) analizi |
| | | Modelin .joblib formatında aktarımı |
| | | Docker konteynerizasyonu |

---

## 👥 Ekip Rolleri ve Görev Dağılımı

- **Batuhan Güney** (@Bthn0) — *Raporlama & Değerlendirme*
  - Proje teknik raporunun hazırlanması ve süreç değerlendirmesi.
- **Emirhan Bilgin** (@Twoughtt) — *Veri Bilimcisi & Kontrolcü*
  - Veri akışı denetimi, grafik ve model çıktılarının uygunluk kontrolü.
- **Özgür Kara** (@Gozgurrkaraa6-design) — *Yazılım & Arayüz Geliştiricisi*
  - Web arayüzü geliştirmesi, model entegrasyonu ve kodlama.
- **Umut Eldiven** (@Umuteldvn) — *Veri Analizi & Proje Yönetimi & Sunum*
  - Veri seti seçimi, haftalık proje akışının yönetimi ve sunum materyallerinin hazırlanması.

---

## 📜 Lisans

Bu proje akademik ve eğitim amaçlı olup, açık erişim (Open Access) ilkesine uygun şekilde açık kaynak kodlu olarak sunulmaktadır.
