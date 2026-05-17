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
        raise HTTPException(status_code=500, detail="Model artifact missing on server.")
    
    if not OPENWEATHER_API_KEY:
        raise HTTPException(status_code=500, detail="API Key missing in environment variables.")

    try:
        # Fetching 5-day / 3-hour forecast
        forecast_url = f"https://api.openweathermap.org/data/2.5/forecast?lat={location.lat}&lon={location.lng}&appid={OPENWEATHER_API_KEY}&units=metric"
        weather_res = requests.get(forecast_url)
        
        if weather_res.status_code != 200:
            raise Exception(f"Weather API failed: {weather_res.text}")
            
        weather_data = weather_res.json()
        weather_list = weather_data['list'] 
        
        current_time = datetime.now()
        forecast_24h = []
        current_status = None
        
        for i in range(24):
            future_time = current_time + timedelta(hours=i)
            target_ts = future_time.timestamp()
            
            # Find closest weather block
            closest_weather = min(weather_list, key=lambda x: abs(x['dt'] - target_ts))
            
            # Prepare Features (Ensure names match your training exactly!)
            input_df = pd.DataFrame([{
                'hour': future_time.hour,
                'is_weekend': 1 if future_time.weekday() >= 5 else 0,
                'is_rush_hour': 1 if (17 <= future_time.hour <= 19) or (7 <= future_time.hour <= 9) else 0,
                'humidity': closest_weather['main']['humidity'],      
                'visibility': closest_weather.get('visibility', 10000),
                'temperature_c': closest_weather['main']['temp']      
            }])
            
            # Prediction
            probs = model.predict_proba(input_df)[0] 
            risk = probs[1] * 100
            
            color = "RED" if risk >= 35.0 else "GREEN" # Balanced threshold
            
            entry = {
                "time": future_time.strftime("%H:00"),
                "risk_percent": round(risk, 1),
                "status": color,
                "temp": closest_weather['main']['temp']
            }
            forecast_24h.append(entry)
            
            if i == 0:
                current_status = {
                    "prediction_code": 1 if risk >= 35.0 else 0,
                    "status": f"High Risk ({risk:.1f}%)" if risk >= 35.0 else "Normal Flow",
                    "ui_color_code": color
                }
                
        return {
            "current_prediction": current_status,
            "forecast_24h": forecast_24h
        }
        
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))