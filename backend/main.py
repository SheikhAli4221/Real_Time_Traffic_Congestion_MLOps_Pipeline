from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import joblib
import pandas as pd
import requests
import os
from datetime import datetime, timedelta
from dotenv import load_dotenv

# Load env for local testing, cloud will use Secrets
load_dotenv()

app = FastAPI(title="Real-Time Traffic Prediction API (Dynamic 24-Hour Forecast)")

# CORS is CRITICAL for GitHub Pages to talk to Hugging Face
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Robust pathing for Cloud Deployment
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
MODEL_PATH = os.path.join(BASE_DIR, "traffic_rf_model.pkl")

try:
    model = joblib.load(MODEL_PATH)
    print(f"✅ Champion Model loaded from {MODEL_PATH}")
except Exception as e:
    print(f"❌ Model Load Error: {e}")
    model = None

# FETCH KEY FROM SECRETS (Never hardcode!)
OPENWEATHER_API_KEY = os.getenv("WEATHER_API_KEY")

class LocationInput(BaseModel):
    lat: float
    lng: float

@app.get("/")
def health_check():
    return {"status": "Active", "message": "API is Running!"}

@app.post("/predict")
def predict_traffic(location: LocationInput):
    if not model:
        raise HTTPException(status_code=500, detail="Model missing.")
    
    # 1. Fetch Weather Data (Sirf ek baar API call)
    forecast_url = f"https://api.openweathermap.org/data/2.5/forecast?lat={location.lat}&lon={location.lng}&appid={OPENWEATHER_API_KEY}&units=metric"
    weather_res = requests.get(forecast_url)
    if weather_res.status_code != 200:
        raise HTTPException(status_code=400, detail="Weather API failed")
    
    weather_list = weather_res.json()['list']
    current_time = datetime.now()
    
    # 2. Features ki list banao (No DataFrame inside loop)
    features_list = []
    for i in range(24):
        future_time = current_time + timedelta(hours=i)
        closest = min(weather_list, key=lambda x: abs(x['dt'] - future_time.timestamp()))
        
        features_list.append({
            'hour': future_time.hour,
            'is_weekend': 1 if future_time.weekday() >= 5 else 0,
            'is_rush_hour': 1 if (17 <= future_time.hour <= 19) or (7 <= future_time.hour <= 9) else 0,
            'humidity': closest['main']['humidity'],
            'visibility': closest.get('visibility', 10000),
            'temperature_c': closest['main']['temp']
        })

    # 3. Ek baar DataFrame banao aur EK BAAR prediction lo
    input_df = pd.DataFrame(features_list)
    probs = model.predict_proba(input_df) # Batch prediction (Bahut fast!)
    
    # 4. Result format karo
    forecast_24h = []
    for i in range(24):
        risk = probs[i][1] * 100
        forecast_24h.append({
            "time": (current_time + timedelta(hours=i)).strftime("%H:00"),
            "risk_percent": round(risk, 1),
            "status": "RED" if risk >= 35.0 else "GREEN"
        })
        
    return {"current_prediction": forecast_24h[0], "forecast_24h": forecast_24h}