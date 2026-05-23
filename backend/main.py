from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import joblib
import pandas as pd
import requests
import os
import warnings
import traceback
from datetime import datetime, timedelta

warnings.filterwarnings("ignore", category=UserWarning)

app = FastAPI(title="Automated Continuous Inference System")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

MODEL_PATH = "traffic_rf_model.pkl"
model = None

def hot_patch_estimator(loaded_model):
    """Dynamic structural adjustment layer to bypass scikit-learn version drift attributes"""
    if loaded_model and hasattr(loaded_model, "estimators_"):
        for estimator in loaded_model.estimators_:
            if not hasattr(estimator, "monotonic_cst"):
                estimator.monotonic_cst = None
    return loaded_model

try:
    if os.path.exists(MODEL_PATH):
        model = joblib.load(MODEL_PATH)
        model = hot_patch_estimator(model)
        print("✅ Production Model loaded and hot-patched successfully!")
    else:
        print("⚠️ Waiting for automated training sync registry pipeline.")
except Exception as e:
    print(f"❌ Initialization Model Error: {e}")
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
        "environment": "Production-Docker"
    }

@app.post("/predict")
def predict_traffic(location: LocationInput):
    global model
    
    if not model:
        try:
            model = joblib.load(MODEL_PATH)
            model = hot_patch_estimator(model)
        except:
            raise HTTPException(status_code=500, detail="Model Registry is offline.")
            
    if not OPENWEATHER_API_KEY:
        raise HTTPException(status_code=500, detail="Missing OpenWeather map credentials layer.")

    try:
        forecast_url = f"https://api.openweathermap.org/data/2.5/forecast?lat={location.lat}&lon={location.lng}&appid={OPENWEATHER_API_KEY}&units=metric"
        weather_res = requests.get(forecast_url)
        if weather_res.status_code != 200:
            raise Exception("Gateway communication link failed.")
            
        weather_list = weather_res.json()['list']
        current_time = datetime.now()
        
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

        # Vectorized numpy arrays processing matrix injection
        input_matrix = pd.DataFrame(features_list, columns=feature_columns).values
        
        if not hasattr(model, "predict_proba"):
            preds = model.predict(input_matrix)
            risk_scores = [float(pred * 100) for pred in preds]
        else:
            try:
                probs = model.predict_proba(input_matrix)
                risk_scores = [prob[1] * 100 for prob in probs]
            except AttributeError:
                model = hot_patch_estimator(model)
                probs = model.predict_proba(input_matrix)
                risk_scores = [prob[1] * 100 for prob in probs]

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
                "temp": closest['main']['temp']
            })
            
        return {
            "current_prediction": forecast_24h[0],
            "forecast_24h": forecast_24h
        }
    except Exception as e:
        print(f"🚨 RUNTIME FAULT DETECTED:\n{traceback.format_exc()}")
        raise HTTPException(status_code=400, detail=str(e))