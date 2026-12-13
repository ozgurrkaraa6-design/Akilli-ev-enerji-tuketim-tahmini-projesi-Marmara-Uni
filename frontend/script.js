let selectedHorizon = "daily";
let energyChart = null;

// Seçilen periyoda göre dinamik form etiketleri ve gerçekçi kWh varsayılanları
const horizonPresets = {
    daily: {
        label1: "Dün Harcanan Toplam Enerji (kWh):",
        label2: "2 Gün Önceki Toplam Enerji (kWh):",
        label3: "3 Gün Önceki Toplam Enerji (kWh):",
        budgetLabel: "Sonraki Gün Fatura Bütçe Hedefi (TL):",
        btnText: "🔮 Bir Sonraki Günü Tahmin Et ve Analiz Et",
        val1: 10.5,
        val2: 9.8,
        val3: 10.2,
        budget: 35
    },
    weekly: {
        label1: "Geçen Hafta Harcanan Toplam Enerji (kWh):",
        label2: "2 Hafta Önceki Toplam Enerji (kWh):",
        label3: "3 Hafta Önceki Toplam Enerji (kWh):",
        budgetLabel: "Sonraki Hafta Fatura Bütçe Hedefi (TL):",
        btnText: "🔮 Bir Sonraki Haftayı Tahmin Et ve Analiz Et",
        val1: 72.0,
        val2: 68.5,
        val3: 70.0,
        budget: 220
    },
    monthly: {
        label1: "Geçen Ay Harcanan Toplam Enerji (kWh):",
        label2: "2 Ay Önceki Toplam Enerji (kWh):",
        label3: "3 Ay Önceki Toplam Enerji (kWh):",
        budgetLabel: "Sonraki Ay Fatura Bütçe Hedefi (TL):",
        btnText: "🔮 Bir Sonraki Ayı Tahmin Et ve Analiz Et",
        val1: 290.0,
        val2: 275.0,
        val3: 282.0,
        budget: 850
    }
};

document.querySelectorAll(".horizon-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
        document.querySelectorAll(".horizon-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        selectedHorizon = btn.getAttribute("data-horizon");

        const preset = horizonPresets[selectedHorizon];
        document.getElementById("label-prev-1").innerText = preset.label1;
        document.getElementById("label-prev-2").innerText = preset.label2;
        document.getElementById("label-prev-3").innerText = preset.label3;
        document.getElementById("label-budget").innerText = preset.budgetLabel;
        document.getElementById("submit-btn").innerText = preset.btnText;

        document.getElementById("prev_1_kwh").value = preset.val1;
        document.getElementById("prev_2_kwh").value = preset.val2;
        document.getElementById("prev_3_kwh").value = preset.val3;
        document.getElementById("budget_limit").value = preset.budget;
    });
});

document.getElementById("prediction-form").addEventListener("submit", async (e) => {
    e.preventDefault();

    const submitBtn = document.getElementById("submit-btn") || document.querySelector(".submit-btn");
    const originalBtnText = submitBtn.innerText;
    submitBtn.innerText = "⏳ Hesaplanıyor...";
    submitBtn.disabled = true;

    const payload = {
        horizon: selectedHorizon,
        prev_1_kwh: parseFloat(document.getElementById("prev_1_kwh").value),
        prev_2_kwh: parseFloat(document.getElementById("prev_2_kwh").value),
        prev_3_kwh: parseFloat(document.getElementById("prev_3_kwh").value),
        start_weekday: parseInt(document.getElementById("start_weekday").value, 10),
        T1: parseFloat(document.getElementById("T1").value),
        T_out: parseFloat(document.getElementById("T_out").value),
        budget_limit: parseFloat(document.getElementById("budget_limit").value)
    };

    const hasInvalidNumber = Object.entries(payload).some(
        ([key, val]) => key !== "horizon" && (typeof val !== "number" || Number.isNaN(val))
    );

    if (hasInvalidNumber) {
        alert("Lütfen tüm sayısal alanları geçerli değerlerle doldurun.");
        submitBtn.innerText = originalBtnText;
        submitBtn.disabled = false;
        return;
    }

    try {
        const response = await fetch("/api/predict", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
        });

        if (!response.ok) {
            let errorDetail = "Sunucu yanıt vermedi.";
            try {
                const errData = await response.json();
                if (errData.detail) {
                    errorDetail = typeof errData.detail === "string"
                        ? errData.detail
                        : JSON.stringify(errData.detail);
                }
            } catch (_) {}
            throw new Error(errorDetail);
        }

        const data = await response.json();
        renderResults(data);
    } catch (err) {
        alert("Tahmin hesaplanırken hata oluştu: " + err.message);
    } finally {
        submitBtn.innerText = originalBtnText;
        submitBtn.disabled = false;
    }
});

function renderResults(data) {
    document.getElementById("results").style.display = "block";

    // Bütçe Alarmı ve Tasarruf Önerisi
    const alertBox = document.getElementById("budget-alert");
    if (data.budget_exceeded) {
        const diff = (data.total_bill_tl - data.budget_limit).toFixed(2);
        const dailyAdvice = data.num_days > 1
            ? ` (günlük ortalama <strong>${data.daily_kwh_to_reduce} kWh</strong>)`
            : "";

        alertBox.className = "alert-box alert-danger";
        alertBox.innerHTML = `
            ⚠️ <strong>BÜTÇE AŞIM UYARISI:</strong> ${data.target_period_label} tahmini faturası (<strong>${data.total_bill_tl} TL</strong>), belirlediğiniz <strong>${data.budget_limit} TL</strong> bütçe sınırını <strong>${diff} TL</strong> aşıyor!<br>
            💡 <strong>Tasarruf Hedefi:</strong> Bütçe sınırınızda kalmak için tüketiminizi <strong>${data.target_max_kwh} kWh</strong> seviyesinde tutmalı, yani toplam <strong>${data.kwh_to_reduce} kWh</strong>${dailyAdvice} daha az enerji kullanmalısınız.
        `;
    } else {
        alertBox.className = "alert-box alert-success";
        alertBox.innerHTML = `✅ <strong>BÜTÇE UYGUN:</strong> ${data.target_period_label} tahmini faturası (<strong>${data.total_bill_tl} TL</strong>), ${data.budget_limit} TL bütçe sınırınızın altında.`;
    }

    // Özet Kartları
    document.getElementById("res-period-title").innerText = data.target_period_label;
    document.getElementById("res-kwh").innerText = `${data.total_kwh} kWh`;

    const sign = data.change_percent > 0 ? "+" : "";
    document.getElementById("res-change").innerText = `Son döneme (${data.prev_1_kwh} kWh) göre: %${sign}${data.change_percent} | Günlük Ort: ${data.daily_avg_kwh} kWh`;

    document.getElementById("res-cost").innerText = `${data.total_bill_tl} TL`;
    document.getElementById("res-tiers").innerText = `1. Kademe: ${data.low_kwh} kWh | 2. Kademe: ${data.high_kwh} kWh`;
    document.getElementById("res-co2").innerText = `${data.co2_kg} kg CO₂`;
    document.getElementById("res-peak").innerText = `Zirve: ${data.peak_label} (${data.peak_value} kWh)`;

    // Grafiği Çiz
    const ctx = document.getElementById("energyChart").getContext("2d");
    if (energyChart) {
        energyChart.destroy();
    }

    const chartType = data.horizon === "daily" ? "line" : "bar";

    energyChart = new Chart(ctx, {
        type: chartType,
        data: {
            labels: data.labels,
            datasets: [{
                label: data.unit_label,
                data: data.values,
                backgroundColor: data.horizon === "daily" ? "rgba(56, 189, 248, 0.2)" : "#0284c7",
                borderColor: "#38bdf8",
                borderWidth: 2,
                fill: data.horizon === "daily",
                tension: 0.3
            }]
        },
        options: {
            responsive: true,
            plugins: {
                legend: { labels: { color: "#f8fafc" } }
            },
            scales: {
                x: { ticks: { color: "#94a3b8" }, grid: { color: "#1e293b" } },
                y: { ticks: { color: "#94a3b8" }, grid: { color: "#334155" } }
            }
        }
    });

    // Döküm Tablosunu Doldur
    const tbody = document.querySelector("#breakdown-table tbody");
    tbody.innerHTML = "";
    data.labels.forEach((label, idx) => {
        const tr = document.createElement("tr");
        tr.innerHTML = `<td>${label}</td><td>${data.values[idx]} kWh</td>`;
        tbody.appendChild(tr);
    });
}
