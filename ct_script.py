import pandas as pd
import psycopg2
import os
import joblib
import mlflow
import mlflow.sklearn
from sklearn.model_selection import train_test_split
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import f1_score
from imblearn.over_sampling import SMOTE
from dotenv import load_dotenv

# Load Environment Variables
load_dotenv()
DATABASE_URL = os.getenv("DATABASE_URL")
MODEL_PATH = "backend/traffic_rf_model.pkl"

def continuous_training_pipeline():
    print("🚀 Starting Continuous Training (CT) Pipeline...")

    # Fetch Fresh Data from Neon Cloud 
    try:
        conn = psycopg2.connect(DATABASE_URL)
        df = pd.read_sql("SELECT * FROM traffic_weather_data", conn)
        conn.close()
    except Exception as e:
        print(f"❌ DB Error: {e}")
        return

    # Automated Feature Engineering (Phase 3 Logic) [cite: 2206]
    df['timestamp'] = pd.to_datetime(df['timestamp'])
    df['hour'] = df['timestamp'].dt.hour
    df['is_weekend'] = df['timestamp'].dt.dayofweek.apply(lambda x: 1 if x >= 5 else 0)
    df['is_rush_hour'] = df['hour'].apply(lambda x: 1 if x in [8, 9, 17, 18] else 0)
    df['target'] = ((df['free_flow_speed_kmh'] - df['current_speed_kmh']) > 10).astype(int)

    features = ['hour', 'is_weekend', 'is_rush_hour', 'humidity', 'visibility', 'temperature_c']
    X, y = df[features], df['target']
    X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, random_state=42)

    # Handle Imbalance with SMOTE [cite: 2313]
    X_res, y_res = SMOTE(random_state=42).fit_resample(X_train, y_train)

    # Champion vs. Challenger Decision Logic [cite: 2383, 2391]
    try:
        champion_model = joblib.load(MODEL_PATH)
        champion_f1 = f1_score(y_test, champion_model.predict(X_test))
    except:
        champion_f1 = 0.0

    challenger_model = RandomForestClassifier(n_estimators=100, random_state=42)
    challenger_model.fit(X_res, y_res)
    challenger_f1 = f1_score(y_test, challenger_model.predict(X_test))

    # Log to MLflow [cite: 2066]
    with mlflow.start_run(run_name="Weekly_Retraining"):
        mlflow.log_metric("challenger_f1", challenger_f1)
        if challenger_f1 > champion_f1:
            print("✅ VICTORY! Challenger replaced the Champion.")
            joblib.dump(challenger_model, MODEL_PATH)
        else:
            print("❌ REJECTED. Champion remains in production.")

if __name__ == "__main__":
    continuous_training_pipeline()