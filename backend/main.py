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
        "message": "Symmetric Inference Sandbox is Live!"
    }

@app.post("/predict")
def predict_traffic(location: LocationInput):
    global model
    
    if not model:
        try:
            model = joblib.load(MODEL_PATH)
        except:
            raise HTTPException(status_code=500, detail="Production Model Artifact Registry is corrupt.")
            
    if not OPENWEATHER_API_KEY:
        raise HTTPException(status_code=500, detail="Cloud API Token Security Gateway block active.")

    try:
        forecast_url = f"https://api.openweathermap.org/data/2.5/forecast?lat={location.lat}&lon={location.lng}&appid={OPENWEATHER_API_KEY}&units=metric"
        weather_res = requests.get(forecast_url)
        if weather_res.status_code != 200:
            raise Exception("Weather Telemetry endpoint refused handshake.")
            
        weather_data = weather_res.json()
        weather_list = weather_data['list']
        
        # Timezone Correction (Bypassing UTC Server Drift)
        api_offset = weather_data.get('city', {}).get('timezone', 0)
        base_time = datetime.utcnow() + timedelta(seconds=api_offset)
        
        feature_columns = ['hour', 'is_weekend', 'is_rush_hour', 'humidity', 'visibility', 'temperature_c']
        features_list = []
        parsed_hours = []
        
        for i in range(24):
            future_time = base_time + timedelta(hours=i)
            target_ts = future_time.timestamp()
            
            closest = min(weather_list, key=lambda x: abs(x['dt'] - target_ts))
            parsed_hours.append((future_time, closest))
            
            features_list.append([
                int(future_time.hour),
                int(1 if future_time.weekday() >= 5 else 0),
                int(1 if (17 <= future_time.hour <= 19) or (7 <= future_time.hour <= 9) else 0),
                float(closest['main']['humidity']),
                float(closest.get('visibility', 10000)),
                float(closest['main']['temp'])
            ])

        # NumPy Array Bypass Matrix Injection
        input_matrix = pd.DataFrame(features_list, columns=feature_columns).values
        
        if not hasattr(model, "predict_proba"):
            preds = model.predict(input_matrix)
            risk_scores = [float(pred * 100) for pred in preds]
        else:
            probs = model.predict_proba(input_matrix)
            risk_scores = [prob[1] * 100 for prob in probs]

        # Symmetric Backward Compatibility Keys Mapping Block
        forecast_24h = []
        for i in range(24):
            future_time, closest_weather = parsed_hours[i]
            risk = risk_scores[i]
            color = "RED" if risk >= 35.0 else "GREEN"
            
            forecast_24h.append({
                "time": future_time.strftime("%H:00"),
                "risk_percent": round(risk, 1),
                "risk": round(risk, 1), 
                "status": color,
                "ui_color_code": color,
                "temp": closest_weather['main']['temp'],
                "current_temp": closest_weather['main']['temp']
            })
            
        current_risk = risk_scores[0]
        current_color = "RED" if current_risk >= 35.0 else "GREEN"
        current_weather_block = parsed_hours[0][1]
        
        # 🔥 THE MASTER FIX: Flat Top-Level Weather Injection
        # Hum response ke dono layers me temp aur status data bhej rahe hain 
        # taake frontend ka component jahan se bhi read kare, data mil jaye!
        return {
            "current_prediction": {
                "current_risk": current_risk,
                "prediction_code": 1 if current_risk >= 35.0 else 0,
                "status": f"High Risk ({current_risk:.1f}%)" if current_risk >= 35.0 else "Normal Flow",
                "ui_color_code": current_color,
                "temp": current_weather_block['main']['temp'],          # Legacy variable support
                "current_temp": current_weather_block['main']['temp'],  # Extended variable support
                "humidity": current_weather_block['main']['humidity']
            },
            "forecast_24h": forecast_24h
        }
    except Exception as e:
        print(f"🚨 PIPELINE CRASH INJECTION LOG:\n{traceback.format_exc()}")
        raise HTTPException(status_code=400, detail=str(e))