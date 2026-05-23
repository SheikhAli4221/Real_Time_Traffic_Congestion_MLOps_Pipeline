from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import joblib
import pandas as pd
import requests
import os
import warnings
from datetime import datetime, timedelta

# Warnings ko suppress karo taa ke version mismatch ke logs container console ko block na karein
warnings.filterwarnings("ignore", category=UserWarning)

app = FastAPI(title="Generic Automated Traffic MLOps API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

MODEL_PATH = "traffic_rf_model.pkl" # Is pkl file mein aap koi bhi model push kar sakte ho!
model = None

try:
    if os.path.exists(MODEL_PATH):
        model = joblib.load(MODEL_PATH)
        print("✅ Champion Model Loaded Successfully into Runtime Matrix!")
    else:
        print("⚠️ Model artifact missing at root, waiting for deployment sync.")
except Exception as e:
    print(f"❌ Critical Model Load Error: {e}")
    model = None

OPENWEATHER_API_KEY = os.getenv("WEATHER_API_KEY")

class LocationInput(BaseModel):
    lat: float
    lng: float

@app.get("/")
def health_check():
    return {
        "status": "Active", 
        "model_loaded": True if model else False,
        "message": "Generic Automation Engine is running!"
    }

@app.post("/predict")
def predict_traffic(location: LocationInput):
    global model
    if not model:
        # Emergency reload backup agar file dynamic training pipeline se override hui ho
        try:
            model = joblib.load(MODEL_PATH)
        except:
            raise HTTPException(status_code=500, detail="Production Model Registry is empty or corrupt.")
            
    if not OPENWEATHER_API_KEY:
        raise HTTPException(status_code=500, detail="Cloud Weather API Key Secret is missing.")

    try:
        forecast_url = f"https://api.openweathermap.org/data/2.5/forecast?lat={location.lat}&lon={location.lng}&appid={OPENWEATHER_API_KEY}&units=metric"
        weather_res = requests.get(forecast_url)
        if weather_res.status_code != 200:
            raise Exception("Weather API Gatekeeper failed to respond.")
            
        weather_list = weather_res.json()['list']
        current_time = datetime.now()
        
        # Exact raw features format array taiyar karo
        feature_columns = ['hour', 'is_weekend', 'is_rush_hour', 'humidity', 'visibility', 'temperature_c']
        features_list = []
        
        for i in range(24):
            future_time = current_time + timedelta(hours=i)
            closest = min(weather_list, key=lambda x: abs(x['dt'] - future_time.timestamp()))
            
            features_list.append([
                int(future_time.hour),
                int(1 if future_time.weekday() >= 5 else 0),
                int(1 if (17 <= future_time.hour <= 19) or (7 <= future_time.hour <= 9) else 0),
                float(closest['main']['humidity']),
                float(closest.get('visibility', 10000)),
                float(closest['main']['temp'])
            ])

        # Feature names validation bypass: Direct NumPy Matrix arrays pass karo scikit-learn ko
        # Is se 'monotonic_cst' ya feature names mismatch ka kachra hamesha ke liye khatam!
        input_matrix = pd.DataFrame(features_list, columns=feature_columns).values
        
        # Fallback Predict Mechanism (Logistic Regression, KNN, Tree sab ke liye functional)
        try:
            probs = model.predict_proba(input_matrix)
            risk_scores = [prob[1] * 100 for prob in probs]
        except AttributeError:
            # Agar koi aisa model ho jo predict_proba support na kare (e.g. SVM standard)
            preds = model.predict(input_matrix)
            risk_scores = [float(pred * 100) for pred in preds]
        except Exception as mix_e:
            raise Exception(f"Model Execution Phase Failure: {str(mix_e)}")
        
        forecast_24h = []
        for i in range(24):
            risk = risk_scores[i]
            future_time = current_time + timedelta(hours=i)
            closest = min(weather_list, key=lambda x: abs(x['dt'] - future_time.timestamp()))
            
            forecast_24h.append({
                "time": future_time.strftime("%H:00"),
                "risk_percent": round(risk, 1),
                "ui_color_code": "RED" if risk >= 35.0 else "GREEN",
                "status": "High Risk" if risk >= 35.0 else "Normal Flow",
                "current_temp": closest['main']['temp']
            })
            
        return {
            "current_prediction": forecast_24h[0],
            "forecast_24h": forecast_24h
        }
    # main.py ke bilkul end par jo except block hai usko isse replace kardo:
    except Exception as e:
        import traceback
        error_details = traceback.format_exc()
        print(f"🚨 CRITICAL RUNTIME CRASH LOG:\n{error_details}") # Yeh HF logs mein poora sach uglega
        raise HTTPException(status_code=400, detail=f"Inference Crash: {str(e)} | Context: {error_details.splitlines()[-1]}")