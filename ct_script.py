import os
import pandas as pd
import psycopg2
import joblib
import warnings
from sklearn.model_selection import train_test_split
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import f1_score
from imblearn.over_sampling import SMOTE
from dotenv import load_dotenv

# Suppress version mismatch warnings to keep logs clean, but we must stay locked!
warnings.filterwarnings("ignore", category=UserWarning)

load_dotenv()
DATABASE_URL = os.getenv("DATABASE_URL")

MODEL_PATH = "backend/traffic_rf_model.pkl"
os.makedirs(os.path.dirname(MODEL_PATH), exist_ok=True)

def continuous_training_pipeline():
    print("🚀 Starting Continuous Training (CT) Pipeline...")

    if not DATABASE_URL:
        print("❌ Error: DATABASE_URL not found in environment!")
        return

    try:
        conn = psycopg2.connect(DATABASE_URL)
        # CRITICAL FIX: Explicitly ordering by timestamp in SQL to lock the row order forever
        query = "SELECT * FROM traffic_weather_data ORDER BY timestamp ASC"
        df = pd.read_sql(query, conn)
        conn.close()
        print(f"✅ Data fetched deterministic: {len(df)} rows")
    except Exception as e:
        print(f"❌ DB Error: {e}")
        return

    # --- Feature Engineering ---
    df['timestamp'] = pd.to_datetime(df['timestamp'])
    df['hour'] = df['timestamp'].dt.hour
    df['is_weekend'] = df['timestamp'].dt.dayofweek.apply(lambda x: 1 if x >= 5 else 0)
    df['is_rush_hour'] = df['hour'].apply(lambda x: 1 if x in [8, 9, 17, 18] else 0)
    df['target'] = ((df['free_flow_speed_kmh'] - df['current_speed_kmh']) > 10).astype(int)

    features = ['hour', 'is_weekend', 'is_rush_hour', 'humidity', 'visibility', 'temperature_c']
    X, y = df[features], df['target']
    
    # CRITICAL FIX: shuffle=False combined with ordered SQL data guarantees X_test never changes!
    X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, shuffle=False)

    # SMOTE only on training data
    X_res, y_res = SMOTE(random_state=42, k_neighbors=5).fit_resample(X_train, y_train)

    # --- Champion Evaluation ---
    try:
        champion_model = joblib.load(MODEL_PATH)
        champion_f1 = f1_score(y_test, champion_model.predict(X_test))
        print(f"🏆 Champion Genuine F1 (on strict unseen data): {champion_f1:.4f}")
    except Exception as e:
        champion_f1 = 0.0
        print(f"⚠️ No active Champion evaluated. Reason: {e}")

    # --- Challenger Training ---
    # Constraining hyper-parameters so model naturally generalizes without memorizing data
    challenger_model = RandomForestClassifier(
        n_estimators=150,
        max_depth=10,             # Keep it shallow so it doesn't overfit
        min_samples_split=10,
        min_samples_leaf=5,
        class_weight="balanced",  # Vital to boost true F1 on imbalanced traffic data
        random_state=42,
        n_jobs=-1
    )
    challenger_model.fit(X_res, y_res)
    challenger_f1 = f1_score(y_test, challenger_model.predict(X_test))
    print(f"🤺 Challenger F1: {challenger_f1:.4f}")

    # Decision Block
    if challenger_f1 > (champion_f1 + 0.005):
        print("✅ VICTORY! Challenger is genuinely better. Saving as new Champion.")
        joblib.dump(challenger_model, MODEL_PATH)
    else:
        print("❌ REJECTED. Existing Champion is still superior on this temporal block.")

if __name__ == "__main__":
    continuous_training_pipeline()