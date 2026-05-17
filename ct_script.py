import os
import pandas as pd
import psycopg2
import joblib
import mlflow
from sklearn.model_selection import train_test_split
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import f1_score
from imblearn.over_sampling import SMOTE
from dotenv import load_dotenv

load_dotenv()
DATABASE_URL = os.getenv("DATABASE_URL")
# Ensure directory exists
MODEL_DIR = "backend"
MODEL_PATH = os.path.join(MODEL_DIR, "traffic_rf_model.pkl")

if not os.path.exists(MODEL_DIR):
    os.makedirs(MODEL_DIR)

def continuous_training_pipeline():
    print("🚀 Starting Continuous Training (CT) Pipeline...")

    # Connection Check
    if not DATABASE_URL:
        print("❌ Error: DATABASE_URL not found in environment!")
        return

    try:
        # Note: Neon requires sslmode=require in some environments
        conn = psycopg2.connect(DATABASE_URL)
        df = pd.read_sql("SELECT * FROM traffic_weather_data", conn)
        conn.close()
        print(f"✅ Data fetched: {len(df)} rows")
    except Exception as e:
        print(f"❌ DB Error: {e}")
        return

    # --- Feature Engineering & Training Logic (Same as yours) ---
    df['timestamp'] = pd.to_datetime(df['timestamp'])
    df['hour'] = df['timestamp'].dt.hour
    df['is_weekend'] = df['timestamp'].dt.dayofweek.apply(lambda x: 1 if x >= 5 else 0)
    df['is_rush_hour'] = df['hour'].apply(lambda x: 1 if x in [8, 9, 17, 18] else 0)
    df['target'] = ((df['free_flow_speed_kmh'] - df['current_speed_kmh']) > 10).astype(int)

    features = ['hour', 'is_weekend', 'is_rush_hour', 'humidity', 'visibility', 'temperature_c']
    X, y = df[features], df['target']
    X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, random_state=42)

    X_res, y_res = SMOTE(random_state=42).fit_resample(X_train, y_train)

    # Champion vs Challenger Logic
    try:
        champion_model = joblib.load(MODEL_PATH)
        champion_f1 = f1_score(y_test, champion_model.predict(X_test))
        print(f"🏆 Champion F1: {champion_f1:.4f}")
    except:
        champion_f1 = 0.0
        print("⚠️ No Champion found, starting from scratch.")

    challenger_model = RandomForestClassifier(n_estimators=100, random_state=42)
    challenger_model.fit(X_res, y_res)
    challenger_f1 = f1_score(y_test, challenger_model.predict(X_test))
    print(f"🤺 Challenger F1: {challenger_f1:.4f}")

    # Decision
    if challenger_f1 > (champion_f1 + 0.01): # Add a 1% threshold to avoid noise
        print("✅ VICTORY! Saving new model.")
        joblib.dump(challenger_model, MODEL_PATH)
    else:
        print("❌ REJECTED. Champion is still better.")

if __name__ == "__main__":
    continuous_training_pipeline()