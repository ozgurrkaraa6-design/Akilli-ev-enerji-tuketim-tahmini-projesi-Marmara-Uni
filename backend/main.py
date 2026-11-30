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

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
FRONTEND_DIR = os.path.abspath(os.path.join(BASE_DIR, "..", "frontend"))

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

if os.path.exists(FRONTEND_DIR):
    app.mount("/static", StaticFiles(directory=FRONTEND_DIR), name="static")


class ForecastRequest(BaseModel):
    horizon: str = "daily"
    prev_1_kwh: float = 10.5
    prev_2_kwh: float = 9.8
    prev_3_kwh: float = 10.2
    T1: float = 21.5
    T_out: float = 10.0
    start_weekday: int = 0
    budget_limit: float = 35.0


def calculate_epdk_bill(total_kwh: float, days: int, budget_limit: float):
    """EPDK kademeli tarife hesabı ve bütçe hedefi için gereken maksimum kWh analizi."""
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

    # Bütçe hedefi için izin verilen maksimum kWh (Kademeli ters hesaplama)
    low_unit_with_kdv = low_rate * (1 + kdv_ratio)
    high_unit_with_kdv = high_rate * (1 + kdv_ratio)
    max_low_tier_bill = low_limit * low_unit_with_kdv

    if budget_limit <= max_low_tier_bill:
        target_max_kwh = budget_limit / low_unit_with_kdv
    else:
        remaining_budget = budget_limit - max_low_tier_bill
        target_max_kwh = low_limit + (remaining_budget / high_unit_with_kdv)

    kwh_to_reduce = max(0.0, total_kwh - target_max_kwh)
    daily_kwh_to_reduce = kwh_to_reduce / days

    return {
        "total_bill_tl": round(total_bill, 2),
        "low_kwh": round(low_kwh, 2),
        "high_kwh": round(high_kwh, 2),
        "co2_kg": round(co2_kg, 2),
        "target_max_kwh": round(target_max_kwh, 2),
        "kwh_to_reduce": round(kwh_to_reduce, 2),
        "daily_kwh_to_reduce": round(daily_kwh_to_reduce, 2),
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

    horizon_config = {
        "daily": {"days": 1, "target_label": "Bir Sonraki Gün (24 Saat)"},
        "weekly": {"days": 7, "target_label": "Bir Sonraki Hafta (7 Gün)"},
        "monthly": {"days": 30, "target_label": "Bir Sonraki Ay (30 Gün)"},
    }

    if req.horizon not in horizon_config:
        raise HTTPException(status_code=400, detail="Geçersiz tahmin periyodu.")

    num_days = horizon_config[req.horizon]["days"]
    target_period_label = horizon_config[req.horizon]["target_label"]
    total_hours = num_days * 24

    avg_wh_1 = (req.prev_1_kwh * 1000.0) / total_hours
    avg_wh_2 = (req.prev_2_kwh * 1000.0) / total_hours
    avg_wh_3 = (req.prev_3_kwh * 1000.0) / total_hours

    e_prev = avg_wh_1
    e_1_ago = avg_wh_2
    e_2_ago = avg_wh_3

    hourly_predictions_wh = []
    ref_rows = []

    for h in range(total_hours):
        day_offset = h // 24
        current_hour = h % 24
        current_day = (day_offset % 30) + 1
        current_weekday = (req.start_weekday + day_offset) % 7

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

        ref_rows.append({
            "T1": 21.0 + (temp_wave * 0.4),
            "RH_1": 45.0,
            "T2": 20.0 + (temp_wave * 0.4),
            "RH_2": 43.0,
            "T3": 21.5,
            "RH_3": 41.0,
            "T_out": 12.0 + temp_wave,
            "RH_out": 80.0,
            "hour": current_hour,
            "day": current_day,
            "weekday": current_weekday,
            "energy_previous": e_prev,
            "energy_1_step_ago": e_1_ago,
            "energy_2_step_ago": e_2_ago,
        })

        e_2_ago = e_1_ago
        e_1_ago = e_prev
        e_prev = pred_wh

    weighted_hist_kwh = (0.55 * req.prev_1_kwh) + (0.30 * req.prev_2_kwh) + (0.15 * req.prev_3_kwh)
    raw_total_wh = sum(hourly_predictions_wh)
    ref_total_wh = float(np.sum(model.predict(pd.DataFrame(ref_rows))))

    thermal_factor = (raw_total_wh / ref_total_wh) if ref_total_wh > 0 else 1.0
    total_kwh = max(0.0, weighted_hist_kwh * thermal_factor)

    scale_ratio = ((total_kwh * 1000.0) / raw_total_wh) if raw_total_wh > 0 else 1.0
    calibrated_hourly_wh = [val * scale_ratio for val in hourly_predictions_wh]

    daily_avg_kwh = total_kwh / num_days
    change_percent = (((total_kwh - req.prev_1_kwh) / req.prev_1_kwh) * 100.0) if req.prev_1_kwh > 0 else 0.0

    bill_info = calculate_epdk_bill(total_kwh, num_days, req.budget_limit)
    budget_exceeded = bill_info["total_bill_tl"] > req.budget_limit

    day_names = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"]

    if req.horizon == "daily":
        labels = [f"{h:02d}:00" for h in range(24)]
        chart_values = [round(val / 1000.0, 3) for val in calibrated_hourly_wh]
        unit_label = "Saatlik Tahmini Tüketim (kWh)"
    else:
        labels = []
        chart_values = []
        for d in range(num_days):
            day_slice = calibrated_hourly_wh[d * 24 : (d + 1) * 24]
            day_kwh = round(sum(day_slice) / 1000.0, 2)
            w_name = day_names[(req.start_weekday + d) % 7]
            labels.append(f"{d + 1}. Gün ({w_name})")
            chart_values.append(day_kwh)
        unit_label = "Günlük Tahmini Tüketim (kWh)"

    peak_value = max(chart_values)
    peak_label = labels[chart_values.index(peak_value)]

    return {
        "horizon": req.horizon,
        "target_period_label": target_period_label,
        "num_days": num_days,
        "prev_1_kwh": round(req.prev_1_kwh, 2),
        "total_kwh": round(total_kwh, 2),
        "change_percent": round(change_percent, 1),
        "daily_avg_kwh": round(daily_avg_kwh, 2),
        "total_bill_tl": bill_info["total_bill_tl"],
        "low_kwh": bill_info["low_kwh"],
        "high_kwh": bill_info["high_kwh"],
        "co2_kg": bill_info["co2_kg"],
        "budget_limit": req.budget_limit,
        "budget_exceeded": budget_exceeded,
        "target_max_kwh": bill_info["target_max_kwh"],
        "kwh_to_reduce": bill_info["kwh_to_reduce"],
        "daily_kwh_to_reduce": bill_info["daily_kwh_to_reduce"],
        "peak_label": peak_label,
        "peak_value": peak_value,
        "unit_label": unit_label,
        "labels": labels,
        "values": chart_values,
    }
