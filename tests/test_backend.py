from fastapi.testclient import TestClient
from backend.main import app, calculate_bill


def test_epdk_tiered_bill_unit():
    """Birim Testi: EPDK 1. ve 2. kademe fatura hesabı doğru çalışmalı."""
    # 8 kWh altı (1. kademe: 2.07 TL + %10 KDV)
    bill_low = calculate_bill(5.0)
    assert round(bill_low, 3) == round(5.0 * 2.07 * 1.10, 3)

    # 8 kWh üstü (8 kWh 1. kademe + 2 kWh 2. kademe: 3.63 TL + %10 KDV)
    bill_high = calculate_bill(10.0)
    assert round(bill_high, 3) == round(((8.0 * 2.07) + (2.0 * 3.63)) * 1.10, 3)


def test_predict_endpoint_valid():
    """Entegrasyon Testi: 14 sensör/zaman girdisiyle /api/predict 200 OK dönmeli."""
    payload = {
        "T1": 21.0,
        "RH_1": 47.0,
        "T2": 20.0,
        "RH_2": 44.0,
        "T3": 22.0,
        "RH_3": 40.0,
        "T_out": 6.0,
        "RH_out": 92.0,
        "hour": 14,
        "day": 15,
        "weekday": 2,
        "energy_previous": 60.0,
        "energy_1_step_ago": 50.0,
        "energy_2_step_ago": 45.0,
    }
    with TestClient(app) as client:
        response = client.post("/api/predict", json=payload)
        assert response.status_code == 200, f"Hata detayı: {response.text}"

        data = response.json()
        assert data["prediction_wh"] > 0
        assert data["cost_tl"] > 0
        assert data["co2_kg"] > 0


def test_invalid_input_returns_422():
    """Doğrulama Testi: Eksik veya hatalı veri tipi gönderildiğinde API 422 dönmeli."""
    bad_payload = {
        "T1": "hatali_metin",
    }
    with TestClient(app) as client:
        response = client.post("/api/predict", json=bad_payload)
        assert response.status_code == 422