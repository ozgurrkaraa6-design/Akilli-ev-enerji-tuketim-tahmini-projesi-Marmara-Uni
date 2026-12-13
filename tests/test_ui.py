import time
from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.support import expected_conditions as EC


def test_frontend_end_to_end():
    driver = webdriver.Chrome()
    try:
        # 1. Uygulamayı aç (Alttaki terminalde uvicorn 8080 portunda açık olmalı)
        driver.get("http://localhost:8080")
        wait = WebDriverWait(driver, 10)

        # 2. Formun yüklendiğini doğrula ve sensör/tüketim verilerini gir
        form = wait.until(EC.presence_of_element_located((By.ID, "prediction-form")))

        test_inputs = {
            "energy_previous": "65",
            "energy_1_step_ago": "55",
            "energy_2_step_ago": "50",
            "T1": "21.5",
            "T_out": "7.0",
            "hour": "18",
        }

        for field_id, value in test_inputs.items():
            elements = driver.find_elements(By.ID, field_id)
            if elements:
                elements[0].clear()
                elements[0].send_keys(value)

        # 3. Tahmin Et butonuna tıkla
        submit_btn = form.find_element(By.CSS_SELECTOR, 'button[type="submit"], button')
        submit_btn.click()

        # 4. Sonuç panelinin açıldığını ve hesaplamaların geldiğini doğrula
        results_div = wait.until(EC.visibility_of_element_located((By.ID, "results")))
        assert results_div.is_displayed()

        res_wh = float(driver.find_element(By.ID, "res-wh").text)
        res_cost = float(driver.find_element(By.ID, "res-cost").text)
        res_co2 = float(driver.find_element(By.ID, "res-co2").text)

        assert res_wh > 0, f"Beklenen Wh > 0, gelen: {res_wh}"
        assert res_cost > 0, f"Beklenen TL > 0, gelen: {res_cost}"
        assert res_co2 > 0, f"Beklenen CO2 > 0, gelen: {res_co2}"

        print(f"✅ Selenium Uçtan Uca (E2E) Testi Başarıyla Geçti! ({res_wh} Wh | {res_cost} TL | {res_co2} kg CO2)")
        time.sleep(2)
    finally:
        driver.quit()


if __name__ == "__main__":
    test_frontend_end_to_end()