from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import joblib
import pandas as pd
import requests
from datetime import datetime, timedelta

app = FastAPI(title="Real-Time Traffic Prediction API (Dynamic 24-Hour Forecast)")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

MODEL_PATH = "traffic_rf_model.pkl"
try:
    model = joblib.load(MODEL_PATH)
    print(f"✅ Champion Model '{MODEL_PATH}' loaded successfully!")
except Exception as e:
    model = None

# YOUR OPENWEATHER API KEY HERE
OPENWEATHER_API_KEY = "10a549dd40afcbc67d7120484878128e"

class LocationInput(BaseModel):
    lat: float
    lng: float

@app.get("/")
def health_check():
    return {"status": "Active", "message": "Dynamic 24-Hour Forecasting API is Running!"}

@app.post("/predict")
def predict_traffic(location: LocationInput):
    if model is None:
        raise HTTPException(status_code=500, detail="Model is not loaded.")
    
    try:
        # --- A. LIVE FUTURE WEATHER FETCH (/forecast endpoint) ---
        # Notice we changed 'weather' to 'forecast' in the URL!
        forecast_url = f"https://api.openweathermap.org/data/2.5/forecast?lat={location.lat}&lon={location.lng}&appid={OPENWEATHER_API_KEY}&units=metric"
        weather_res = requests.get(forecast_url)
        
        if weather_res.status_code != 200:
            raise Exception("OpenWeatherMap Forecast API request failed.")
            
        weather_data = weather_res.json()
        weather_list = weather_data['list'] # This contains future weather blocks
        
        # --- B. DYNAMIC TIME TRAVEL LOOP (Next 24 Hours) ---
        current_time = datetime.now()
        forecast_24h = []
        current_status = None
        
        for i in range(24):
            future_time = current_time + timedelta(hours=i)
            target_timestamp = future_time.timestamp()
            future_hour = future_time.hour
            future_is_weekend = 1 if future_time.weekday() >= 5 else 0
            future_is_rush_hour = 1 if (17 <= future_hour <= 19) or (7 <= future_hour <= 9) else 0
            
            # THE MAGIC FIX: Find the closest weather forecast for this specific future hour
            # Hum check kar rahe hain kis weather block ka time hamare target time ke sab se qareeb hai
            closest_weather = min(weather_list, key=lambda x: abs(x['dt'] - target_timestamp))
            
            # Extract DYNAMIC features for this specific hour
            dynamic_temp = closest_weather['main']['temp']
            dynamic_humidity = closest_weather['main']['humidity']
            dynamic_visibility = closest_weather.get('visibility', 10000)
            
            # Prepare Future Features
            input_df = pd.DataFrame([{
                'hour': future_hour,
                'is_weekend': future_is_weekend,
                'is_rush_hour': future_is_rush_hour,
                'humidity': dynamic_humidity,      
                'visibility': dynamic_visibility,
                'temperature_c': dynamic_temp      # Temperature is now changing per hour!
            }])
            
            # Make Prediction for that specific future hour
            probabilities = model.predict_proba(input_df)[0] 
            jam_probability = probabilities[1] * 100
            
            color_code = "RED" if jam_probability >= 30.0 else "GREEN"
            time_label = future_time.strftime("%H:00")
            
            forecast_data = {
                "time": time_label,
                "temperature": dynamic_temp, # Optional: Sending temp to UI just to prove it's changing
                "risk_percent": round(jam_probability, 1),
                "status": color_code
            }
            forecast_24h.append(forecast_data)
            
            if i == 0:
                current_status = {
                    "prediction_code": 1 if jam_probability >= 30.0 else 0,
                    "status": f"Severe Congestion Warning ({jam_probability:.1f}% Risk)" if jam_probability >= 30.0 else f"Normal Traffic Flow ({100 - jam_probability:.1f}% Clear)",
                    "ui_color_code": color_code,
                    "current_temp": dynamic_temp
                }
                
        return {
            "current_prediction": current_status,
            "forecast_24h": forecast_24h
        }
        
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Live Prediction Error: {str(e)}")