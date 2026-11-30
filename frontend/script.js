let selectedHorizon = "daily";
let energyChart = null;

// Periyot sekme geçişleri ve varsayılan bütçe önerileri
const defaultBudgets = {
    daily: 35,
    weekly: 220,
    monthly: 850
};

document.querySelectorAll(".horizon-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
        document.querySelectorAll(".horizon-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        selectedHorizon = btn.getAttribute("data-horizon");
        document.getElementById("budget_limit").value = defaultBudgets[selectedHorizon];
    });
});

document.getElementById("prediction-form").addEventListener("submit", async (e) => {
    e.preventDefault();

    const submitBtn = document.querySelector(".submit-btn");
    submitBtn.innerText = "⏳ Hesaplanıyor...";
    submitBtn.disabled = true;

    const payload = {
        horizon: selectedHorizon,
        energy_previous: parseFloat(document.getElementById("energy_previous").value),
        energy_1_step_ago: parseFloat(document.getElementById("energy_1_step_ago").value),
        energy_2_step_ago: parseFloat(document.getElementById("energy_2_step_ago").value),
        start_weekday: parseInt(document.getElementById("start_weekday").value),
        T1: parseFloat(document.getElementById("T1").value),
        T_out: parseFloat(document.getElementById("T_out").value),
        budget_limit: parseFloat(document.getElementById("budget_limit").value)
    };

    try {
        const response = await fetch("/api/predict", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
        });

        if (!response.ok) {
            throw new Error("Sunucu yanıt vermedi.");
        }

        const data = await response.json();
        renderResults(data);
    } catch (err) {
        alert("Tahmin hesaplanırken hata oluştu: " + err.message);
    } finally {
        submitBtn.innerText = "🔮 Tahmini Hesapla ve Analiz Et";
        submitBtn.disabled = false;
    }
});

function renderResults(data) {
    document.getElementById("results").style.display = "block";

    // Bütçe Alarmı
    const alertBox = document.getElementById("budget-alert");
    if (data.budget_exceeded) {
        const diff = (data.total_bill_tl - data.budget_limit).toFixed(2);
        alertBox.className = "alert-box alert-danger";
        alertBox.innerText = `⚠️ BÜTÇE AŞIM UYARISI: Tahmini fatura (${data.total_bill_tl} TL), belirlediğiniz ${data.budget_limit} TL bütçe sınırını ${diff} TL aşıyor!`;
    } else {
        alertBox.className = "alert-box alert-success";
        alertBox.innerText = `✅ BÜTÇE UYGUN: Tahmini fatura (${data.total_bill_tl} TL), ${data.budget_limit} TL bütçe sınırınızın altında.`;
    }

    // Özet Kartları
    document.getElementById("res-kwh").innerText = `${data.total_kwh} kWh`;
    document.getElementById("res-avg").innerText = `Günlük Ort: ${data.daily_avg_kwh} kWh`;
    document.getElementById("res-cost").innerText = `${data.total_bill_tl} TL`;
    document.getElementById("res-tiers").innerText = `1. Kademe: ${data.low_kwh} kWh | 2. Kademe: ${data.high_kwh} kWh`;
    document.getElementById("res-co2").innerText = `${data.co2_kg} kg CO₂`;
    document.getElementById("res-peak").innerText = `Zirve: ${data.peak_label} (${data.peak_value} kWh)`;

    // Grafiği Çiz (Günlük için çizgi grafiği, Haftalık ve Aylık için sütun grafiği)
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
