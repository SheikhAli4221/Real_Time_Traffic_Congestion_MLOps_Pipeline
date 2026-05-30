import os
import pandas as pd
import psycopg2
import joblib
import warnings
import numpy as np
from sklearn.model_selection import train_test_split
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import f1_score, classification_report
# 🚫 SMOTE IS OFFICIALLY BANISHED FROM THIS PIPELINE 🚫
from dotenv import load_dotenv

# --- NEW IMPORTS FOR REGRESSION ---
from xgboost import XGBRegressor
from sklearn.metrics import mean_absolute_error, r2_score
# ----------------------------------

warnings.filterwarnings("ignore", category=UserWarning)

# ── Try importing XGBoost ──────────────────────────────────────────────────────
try:
    from xgboost import XGBClassifier
    XGBOOST_AVAILABLE = True
    print("✅ XGBoost available — ensemble training enabled.")
except ImportError:
    XGBOOST_AVAILABLE = False
    print("⚠️  XGBoost not installed. Run: pip install xgboost")
    print("    Falling back to RF-only training.")

load_dotenv()
DATABASE_URL = os.getenv("DATABASE_URL")

RF_MODEL_PATH  = "backend/traffic_rf_model.pkl"
XGB_MODEL_PATH = "backend/traffic_xgb_model.pkl"

# --- NEW REGRESSION PATH ---
XGB_REG_MODEL_PATH = "backend/traffic_xgb_reg_model.pkl"
# ---------------------------

os.makedirs(os.path.dirname(RF_MODEL_PATH), exist_ok=True)

FEATURE_COLUMNS = ['hour', 'is_weekend', 'is_rush_hour', 'humidity', 'visibility', 'temperature_c', 'wind_speed', 'free_flow_speed_kmh']


def continuous_training_pipeline():
    print("=" * 60)
    print("🚀 CT Pipeline v3.0 — RF + XGBoost Ensemble (PURE DATA / NO SMOTE)")
    print("=" * 60)

    if not DATABASE_URL:
        print("❌ DATABASE_URL not found in environment!")
        return

    # ── Data fetch ─────────────────────────────────────────────────────────────
    try:
        conn  = psycopg2.connect(DATABASE_URL)
        query = "SELECT * FROM traffic_weather_data ORDER BY timestamp ASC"
        df    = pd.read_sql(query, conn)
        conn.close()
        print(f"✅ Fetched {len(df)} rows (deterministic order)")
    except Exception as e:
        print(f"❌ DB Error: {e}")
        return

    # ── Feature Engineering ────────────────────────────────────────────────────
    df["timestamp"]   = pd.to_datetime(df["timestamp"])
    df["hour"]        = df["timestamp"].dt.hour
    df["day_of_week"] = df["timestamp"].dt.dayofweek
    df["is_weekend"]  = (df["timestamp"].dt.dayofweek >= 5).astype(int)
    df["is_rush_hour"]= df["hour"].apply(lambda x: 1 if x in [8, 9, 17, 18] else 0)
    df["target"]      = ((df["free_flow_speed_kmh"] - df["current_speed_kmh"]) > 10).astype(int)

    # --- NEW TARGET FOR REGRESSION ---
    df["speed_drop_kmh"] = df["free_flow_speed_kmh"] - df["current_speed_kmh"]
    # ---------------------------------

    X, y = df[FEATURE_COLUMNS], df["target"]

    # Deterministic temporal split — never shuffle production traffic data
    X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, shuffle=False)

    # --- NEW SPLIT FOR REGRESSION ---
    y_reg = df["speed_drop_kmh"]
    _, _, y_train_reg, y_test_reg = train_test_split(X, y_reg, test_size=0.2, shuffle=False)
    # --------------------------------

    print(f"🔥 Training strictly on RAW imbalanced temporal data: {len(X_train)} samples")

    # ── Evaluate existing champions ────────────────────────────────────────────
    try:
        rf_champion    = joblib.load(RF_MODEL_PATH)
        rf_champion_f1 = f1_score(y_test, rf_champion.predict(X_test), average="weighted")
        print(f"🏆 RF Champion F1: {rf_champion_f1:.4f}")
    except Exception as e:
        rf_champion_f1 = 0.0
        print(f"⚠️  No RF champion found: {e}")

    xgb_champion_f1 = 0.0
    if XGBOOST_AVAILABLE:
        try:
            xgb_champion    = joblib.load(XGB_MODEL_PATH)
            xgb_champion_f1 = f1_score(y_test, xgb_champion.predict(X_test), average="weighted")
            print(f"🏆 XGB Champion F1: {xgb_champion_f1:.4f}")
        except Exception as e:
            print(f"⚠️  No XGB champion found: {e}")
            
        # --- EVALUATE EXISTING REGRESSION CHAMPION ---
        xgb_reg_champion_r2 = -float('inf')
        try:
            xgb_reg_champion = joblib.load(XGB_REG_MODEL_PATH)
            xgb_reg_champion_r2 = r2_score(y_test_reg, xgb_reg_champion.predict(X_test))
            print(f"🏆 XGB Regressor Champion R2: {xgb_reg_champion_r2:.4f}")
        except Exception as e:
            print(f"⚠️  No XGB Regressor champion found: {e}")
        # ---------------------------------------------

    # ── Train challengers ──────────────────────────────────────────────────────
    print("\n⚔️  Training challengers...")

    # Random Forest challenger
    rf_challenger = RandomForestClassifier(
        n_estimators=150,
        max_depth=10,
        min_samples_split=10,
        min_samples_leaf=5,
        class_weight="balanced", # THIS is enough for RF, it will dynamically penalize majority class
        random_state=42,
        n_jobs=-1
    )
    rf_challenger.fit(X_train, y_train) # TRAINING ON PURE RAW DATA
    rf_challenger_f1 = f1_score(y_test, rf_challenger.predict(X_test), average="weighted")
    print(f"🤺 RF Challenger F1:  {rf_challenger_f1:.4f}")
    print(classification_report(y_test, rf_challenger.predict(X_test),
                                  target_names=["Free Flow", "Congested"], digits=3))

    # XGBoost challenger
    if XGBOOST_AVAILABLE:
        # TRUE Imbalance Calculation based on PURE RAW DATA (y_train)
        neg_count  = int((y_train == 0).sum())
        pos_count  = int((y_train == 1).sum())
        spw        = neg_count / max(pos_count, 1)

        xgb_challenger = XGBClassifier(
            n_estimators=300,
            max_depth=6,
            learning_rate=0.05,
            subsample=0.8,
            colsample_bytree=0.8,
            scale_pos_weight=spw, # Now XGBoost actually knows Jam (1) is rare and important!
            use_label_encoder=False,
            eval_metric="logloss",
            random_state=42,
            n_jobs=-1,
            verbosity=0,
        )
        xgb_challenger.fit(
            X_train, y_train, # TRAINING ON PURE RAW DATA
            eval_set=[(X_test, y_test)],
            verbose=False
        )
        xgb_challenger_f1 = f1_score(y_test, xgb_challenger.predict(X_test), average="weighted")
        print(f"🤺 XGB Challenger F1: {xgb_challenger_f1:.4f}")
        print(classification_report(y_test, xgb_challenger.predict(X_test),
                                      target_names=["Free Flow", "Congested"], digits=3))

        # --- TRAIN NEW REGRESSION CHALLENGER ---
        print("\n🚀 Training Champion XGBoost Regressor for Speed Drop...")
        xgb_reg_challenger = XGBRegressor(
            n_estimators=100, 
            learning_rate=0.1, 
            random_state=42
        )
        xgb_reg_challenger.fit(X_train, y_train_reg)
        
        reg_predictions = xgb_reg_challenger.predict(X_test)
        xgb_reg_challenger_mae = mean_absolute_error(y_test_reg, reg_predictions)
        xgb_reg_challenger_r2 = r2_score(y_test_reg, reg_predictions)
        print(f"🤺 XGB Regressor Challenger Metrics -> MAE: {xgb_reg_challenger_mae:.2f} | R2: {xgb_reg_challenger_r2:.4f}")
        # ---------------------------------------

    # ── Promotion decisions ────────────────────────────────────────────────────
    print("\n📊 Promotion Decisions:")
    threshold = 0.005

    if rf_challenger_f1 > (rf_champion_f1 + threshold):
        joblib.dump(rf_challenger, RF_MODEL_PATH)
        print(f"✅ RF Challenger promoted! ({rf_challenger_f1:.4f} > {rf_champion_f1:.4f})")
    else:
        print(f"❌ RF Challenger rejected. Champion holds. ({rf_challenger_f1:.4f} <= {rf_champion_f1:.4f})")

    if XGBOOST_AVAILABLE:
        if xgb_challenger_f1 > (xgb_champion_f1 + threshold):
            joblib.dump(xgb_challenger, XGB_MODEL_PATH)
            print(f"✅ XGB Challenger promoted! ({xgb_challenger_f1:.4f} > {xgb_champion_f1:.4f})")
        else:
            print(f"❌ XGB Challenger rejected. Champion holds.")
            
        # --- PROMOTE REGRESSION MODEL ---
        if xgb_reg_challenger_r2 > (xgb_reg_champion_r2 + 0.01): # At least 1% R2 improvement to promote
            joblib.dump(xgb_reg_challenger, XGB_REG_MODEL_PATH)
            print(f"✅ XGB Regressor Challenger promoted! (R2: {xgb_reg_challenger_r2:.4f} > {max(0, xgb_reg_champion_r2):.4f})")
        else:
            print(f"❌ XGB Regressor Challenger rejected. Champion holds.")
        # --------------------------------

    print("\n✅ CT Pipeline complete.")
    print("=" * 60)


if __name__ == "__main__":
    continuous_training_pipeline()