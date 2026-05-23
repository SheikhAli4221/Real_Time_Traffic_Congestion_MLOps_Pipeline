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

app = FastAPI(title="Automated Model Registry Inference Node")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

MODEL_PATH = "traffic_rf_model.pkl"
model = None

try:
    if os.path.exists(MODEL_PATH):
        model = joblib.load(MODEL_PATH)
        print("✅ Production Model Layer Activated Successfully from Local Registry!")
    else:
        print("⚠️ Registry Node is empty, awaiting GitHub CT Pipeline artifact push.")
except Exception as e:
    print(f"❌ Critical Registry Loading Error: {e}")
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
        "runtime_core": "FastAPI-Docker-Symmetric"
    }

@app.post("/predict")
def predict_traffic(location: LocationInput):
    global model
    
    # Self-Healing pipeline reload switch
    if not model:
        try:
            model = joblib.load(MODEL_PATH)
        except:
            raise HTTPException(status_code=500, detail="Production Model Artifact Registry is corrupt or empty.")
            
    if not OPENWEATHER_API_KEY:
        raise HTTPException(status_code=500, detail="Cloud API Token Security Gateway block active.")

    try:
        forecast_url = f"https://api.openweathermap.org/data/2.5/forecast?lat={location.lat}&lon={location.lng}&appid={OPENWEATHER_API_KEY}&units=metric"
        weather_res = requests.get(forecast_url)
        if weather_res.status_code != 200:
            raise Exception("Weather Telemetry endpoint refused handshake.")
            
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

        # Vectorized Numpy Matrix Bypass: Standardizing dataframe array blocks
        input_matrix = pd.DataFrame(features_list, columns=feature_columns).values
        
        # Checking dynamic classifier properties
        if not hasattr(model, "predict_proba"):
            preds = model.predict(input_matrix)
            risk_scores = [float(pred * 100) for pred in preds]
        else:
            probs = model.predict_proba(input_matrix)
            risk_scores = [prob[1] * 100 for prob in probs]

        # === INFERENCE MATRIX PACKAGING BLOCK ===
        forecast_24h = []
        for i in range(24):
            risk = risk_scores[i]
            future_time = current_time + timedelta(hours=i)
            target_ts = future_time.timestamp()
            closest_weather = min(weather_list, key=lambda x: abs(x['dt'] - target_ts))
            
            color = "RED" if risk >= 35.0 else "GREEN"
            
            # Dono keys shamil kardi hain (Purani bhi aur nayi bhi!) taake frontend crash na ho
            forecast_24h.append({
                "time": future_time.strftime("%H:00"),
                "risk_percent": round(risk, 1),
                "status": color,              # Purani structural key
                "ui_color_code": color,        # Nayi dynamic key
                "temp": closest_weather['main']['temp'],          # Purani key
                "current_temp": closest_weather['main']['temp']   # Nayi key
            })
            
        # Packaging payloads match for legacy frontend layers
        return {
            "current_prediction": {
                "prediction_code": 1 if risk_scores[0] >= 35.0 else 0,
                "status": f"High Risk ({risk_scores[0]:.1f}%)" if risk_scores[0] >= 35.0 else "Normal Flow",
                "ui_color_code": "RED" if risk_scores[0] >= 35.0 else "GREEN"
            },
            "forecast_24h": forecast_24h
        }
    except Exception as e:
        print(f"🚨 PIPELINE CRASH INJECTION LOG:\n{traceback.format_exc()}")
        raise HTTPException(status_code=400, detail=str(e))