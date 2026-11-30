import os
import joblib
import numpy as np
import pandas as pd
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

app = FastAPI(title="Akıllı Ev Enerji Tüketim Tahmin API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# Dosya yollarını dinamik olarak belirle (Hem yerel hem Docker uyumlu)
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
FRONTEND_DIR = os.path.abspath(os.path.join(BASE_DIR, "..", "frontend"))

# Model dosyasını olası dizinlerde ara
MODEL_PATHS = [
    os.path.join(BASE_DIR, "energy_model.joblib"),
    os.path.abspath(os.path.join(BASE_DIR, "..", "energy_model.joblib")),
    os.path.abspath(os.path.join(BASE_DIR, "..", "models", "energy_model.joblib")),
]

model = None
for path in MODEL_PATHS:
    if os.path.exists(path):
        model = joblib.load(path)
        break

# Statik dosyaları (CSS, JS) bağla
if os.path.exists(FRONTEND_DIR):
    app.mount("/static", StaticFiles(directory=FRONTEND_DIR), name="static")


class ForecastRequest(BaseModel):
    horizon: str = "daily"  # "daily", "weekly", "monthly"
    energy_previous: float = 120.0
    energy_1_step_ago: float = 110.0
    energy_2_step_ago: float = 100.0
    T1: float = 21.0
    T_out: float = 10.0
    start_weekday: int = 0  # 0: Pazartesi ... 6: Pazar
    budget_limit: float = 600.0


def calculate_epdk_bill(total_kwh: float, days: int):
    """EPDK günlük 8 kWh kademeli tarife ve %10 KDV hesabı."""
    low_limit = 8.0 * days
    low_rate = 2.07
    high_rate = 3.63
    kdv_ratio = 0.10
    co2_rate = 0.42

    if total_kwh <= low_limit:
        low_kwh = total_kwh
        high_kwh = 0.0
    else:
        low_kwh = low_limit
        high_kwh = total_kwh - low_limit

    energy_cost = (low_kwh * low_rate) + (high_kwh * high_rate)
    total_bill = energy_cost * (1 + kdv_ratio)
    co2_kg = total_kwh * co2_rate

    return {
        "total_bill_tl": round(total_bill, 2),
        "low_kwh": round(low_kwh, 2),
        "high_kwh": round(high_kwh, 2),
        "co2_kg": round(co2_kg, 2),
    }


@app.get("/")
def serve_home():
    index_path = os.path.join(FRONTEND_DIR, "index.html")
    if os.path.exists(index_path):
        return FileResponse(index_path)
    return {"message": "Frontend dosyaları bulunamadı."}


@app.post("/api/predict")
def predict_energy(req: ForecastRequest):
    if model is None:
        raise HTTPException(status_code=500, detail="energy_model.joblib bulunamadı!")

    horizon_days_map = {
        "daily": 1,
        "weekly": 7,
        "monthly": 30,
    }

    if req.horizon not in horizon_days_map:
        raise HTTPException(status_code=400, detail="Geçersiz tahmin periyodu.")

    num_days = horizon_days_map[req.horizon]
    total_hours = num_days * 24

    e_prev = req.energy_previous
    e_1_ago = req.energy_1_step_ago
    e_2_ago = req.energy_2_step_ago

    hourly_predictions_wh = []

    # Otoregresif (ardışık) çok adımlı tahmin döngüsü
    for h in range(total_hours):
        day_offset = h // 24
        current_hour = h % 24
        current_day = (day_offset % 30) + 1
        current_weekday = (req.start_weekday + day_offset) % 7

        # Gece/gündüz sıcaklık dalgalanması simülasyonu
        temp_wave = np.sin((current_hour - 6) / 24.0 * 2 * np.pi) * 2.5

        row = pd.DataFrame([{
            "T1": req.T1 + (temp_wave * 0.4),
            "RH_1": 45.0,
            "T2": req.T1 - 1.0 + (temp_wave * 0.4),
            "RH_2": 43.0,
            "T3": req.T1 + 0.5,
            "RH_3": 41.0,
            "T_out": req.T_out + temp_wave,
            "RH_out": 80.0,
            "hour": current_hour,
            "day": current_day,
            "weekday": current_weekday,
            "energy_previous": e_prev,
            "energy_1_step_ago": e_1_ago,
            "energy_2_step_ago": e_2_ago,
        }])

        pred_wh = float(model.predict(row)[0])
        hourly_predictions_wh.append(pred_wh)

        # Gecikmeli (Lag) değerleri bir sonraki adım için kaydır
        e_2_ago = e_1_ago
        e_1_ago = e_prev
        e_prev = pred_wh

    total_wh = sum(hourly_predictions_wh)
    total_kwh = total_wh / 1000.0
    daily_avg_kwh = total_kwh / num_days

    bill_info = calculate_epdk_bill(total_kwh, num_days)
    budget_exceeded = bill_info["total_bill_tl"] > req.budget_limit

    day_names = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"]

    # Grafik ve tablo verilerini seçilen periyoda göre grupla
    if req.horizon == "daily":
        labels = [f"{h:02d}:00" for h in range(24)]
        chart_values = [round(val / 1000.0, 3) for val in hourly_predictions_wh]
        unit_label = "Saatlik Tüketim (kWh)"
    else:
        labels = []
        chart_values = []
        for d in range(num_days):
            day_slice = hourly_predictions_wh[d * 24 : (d + 1) * 24]
            day_kwh = round(sum(day_slice) / 1000.0, 2)
            w_name = day_names[(req.start_weekday + d) % 7]
            labels.append(f"{d + 1}. Gün ({w_name})")
            chart_values.append(day_kwh)
        unit_label = "Günlük Toplam Tüketim (kWh)"

    peak_value = max(chart_values)
    peak_label = labels[chart_values.index(peak_value)]

    return {
        "horizon": req.horizon,
        "num_days": num_days,
        "total_kwh": round(total_kwh, 2),
        "daily_avg_kwh": round(daily_avg_kwh, 2),
        "total_bill_tl": bill_info["total_bill_tl"],
        "low_kwh": bill_info["low_kwh"],
        "high_kwh": bill_info["high_kwh"],
        "co2_kg": bill_info["co2_kg"],
        "budget_limit": req.budget_limit,
        "budget_exceeded": budget_exceeded,
        "peak_label": peak_label,
        "peak_value": peak_value,
        "unit_label": unit_label,
        "labels": labels,
        "values": chart_values,
    }
