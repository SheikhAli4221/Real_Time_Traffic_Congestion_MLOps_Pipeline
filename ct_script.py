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

MODEL_PATH = "backend/traffic_rf_model.pkl"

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

    # --- 1. Features and Target Selection ---
    features = ['hour', 'is_weekend', 'is_rush_hour', 'humidity', 'visibility', 'temperature_c']
    X, y = df[features], df['target']
    
    # 🚀 FIX 1: Temporal Split (Time-Series data ko shuffle nahi karte!)
    # Is se real-world validation strong hogi aur data leakage khatam hogi
    X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, shuffle=False)

    # --- 2. Advanced Imbalance Handling ---
    # SMOTE ke sath hum model mein bhi class weights use karenge double protection ke liye
    X_res, y_res = SMOTE(random_state=42, k_neighbors=5).fit_resample(X_train, y_train)

    # Ensure model saving directory exists
    os.makedirs(os.path.dirname(MODEL_PATH), exist_ok=True)

    # --- 3. Champion vs Challenger Logic ---
    try:
        champion_model = joblib.load(MODEL_PATH)
        champion_f1 = f1_score(y_test, champion_model.predict(X_test))
        print(f"🏆 Champion F1: {champion_f1:.4f}")
    except Exception as e:
        champion_f1 = 0.0
        print(f"⚠️ No Champion found or evaluated. Starting fresh. ({e})")

    # 🚀 FIX 2: Tuned Hyperparameters for Better F1 Score
    # Vanilla RF ke bajaye hum constrained aur weighted RF use kar rahe hain
    challenger_model = RandomForestClassifier(
        n_estimators=150,          # Tree count badhaya taake variance kam ho
        max_depth=12,              # Limit depth to prevent overfitting on noise
        min_samples_split=7,       # Ek node split karne ke liye minimum samples
        min_samples_leaf=3,        # Leaf node ka minimum size (generalization behtar hogi)
        class_weight="balanced",   # Precision aur Recall ko balance karke F1 badhane ke liye
        random_state=42,
        n_jobs=-1                  # All CPU cores use karega taake GitHub runner par jaldi chale
    )
    
    # Train Challenger
    challenger_model.fit(X_res, y_res)
    challenger_f1 = f1_score(y_test, challenger_model.predict(X_test))
    print(f"🤺 Challenger F1: {challenger_f1:.4f}")

    # --- 4. Smart Decision Gate ---
    # Threshold ko 0.005 (0.5%) kiya taake genuine improvements reject na hon
    if challenger_f1 > (champion_f1 + 0.005): 
        print("✅ VICTORY! Saving new tuned model.")
        joblib.dump(challenger_model, MODEL_PATH)
    else:
        print("❌ REJECTED. Champion is still better or challenger improvement is negligible.")

if __name__ == "__main__":
    continuous_training_pipeline()