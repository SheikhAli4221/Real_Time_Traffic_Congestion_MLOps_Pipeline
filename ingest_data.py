import os
import requests
import schedule
import time
import psycopg2
from datetime import datetime
from dotenv import load_dotenv

# 1. Load Environment Variables
load_dotenv()
WEATHER_API_KEY = os.getenv("WEATHER_API_KEY")
TRAFFIC_API_KEY = os.getenv("TRAFFIC_API_KEY")
DB_PASSWORD = os.getenv("DB_PASSWORD")

# 2. Database Connection Variables
DB_NAME = "traffic_ml_db"
DB_USER = "postgres"
DB_HOST = "localhost"
DB_PORT = "5432"

# 3. Define Top Major Corridors (NY, DC, FL, CA - Total 40 Locations)
MAJOR_CORRIDORS = {
    # --- NEW YORK CITY (10 Locations) ---
    "Times_Square_NY": {"lat": 40.7588, "lon": -73.9851},
    "Wall_Street_NY": {"lat": 40.7060, "lon": -74.0088},
    "Brooklyn_Bridge_NY": {"lat": 40.7061, "lon": -73.9969},
    "Broadway_Manhattan": {"lat": 40.7590, "lon": -73.9845},
    "Central_Park_West": {"lat": 40.7812, "lon": -73.9740},
    "JFK_Airport_NY": {"lat": 40.6413, "lon": -73.7781},
    "Lincoln_Tunnel_NY": {"lat": 40.7583, "lon": -74.0086},
    "Manhattan_Bridge_NY": {"lat": 40.7130, "lon": -73.9896},
    "Queensboro_Bridge_NY": {"lat": 40.7567, "lon": -73.9545},
    "FDR_Drive_NY": {"lat": 40.7351, "lon": -73.9730},

    # --- WASHINGTON D.C. (10 Locations) ---
    "White_House_DC": {"lat": 38.8977, "lon": -77.0365},
    "Capitol_Hill_DC": {"lat": 38.8899, "lon": -77.0090},
    "Lincoln_Memorial_DC": {"lat": 38.8893, "lon": -77.0502},
    "Washington_Monument_DC": {"lat": 38.8895, "lon": -77.0353},
    "Pentagon_VA": {"lat": 38.8719, "lon": -77.0563},
    "Georgetown_DC": {"lat": 38.9051, "lon": -77.0624},
    "Union_Station_DC": {"lat": 38.8973, "lon": -77.0063},
    "Dupont_Circle_DC": {"lat": 38.9096, "lon": -77.0434},
    "National_Mall_DC": {"lat": 38.8896, "lon": -77.0229},
    "K_Street_DC": {"lat": 38.9026, "lon": -77.0396},

    # --- FLORIDA (Miami & Orlando - 10 Locations) ---
    "South_Beach_Miami_FL": {"lat": 25.7826, "lon": -80.1340},
    "Ocean_Drive_Miami_FL": {"lat": 25.7765, "lon": -80.1320},
    "Downtown_Miami_FL": {"lat": 25.7743, "lon": -80.1937},
    "Brickell_City_Centre_FL": {"lat": 25.7667, "lon": -80.1928},
    "Miami_Intl_Airport_FL": {"lat": 25.7959, "lon": -80.2870},
    "Walt_Disney_World_Orlando_FL": {"lat": 28.3852, "lon": -81.5639},
    "Universal_Studios_Orlando_FL": {"lat": 28.4743, "lon": -81.4678},
    "International_Drive_Orlando_FL": {"lat": 28.4444, "lon": -81.4688},
    "Tampa_Riverwalk_FL": {"lat": 27.9465, "lon": -82.4616},
    "Key_West_Duval_St_FL": {"lat": 24.5534, "lon": -81.7995},

    # --- CALIFORNIA (LA & SF Heavy Traffic - 10 Locations) ---
    "I_405_Sepulveda_Pass_LA": {"lat": 34.1105, "lon": -118.4735},
    "US_101_Hollywood_Fwy_LA": {"lat": 34.0689, "lon": -118.2611},
    "I_10_Santa_Monica_Fwy_LA": {"lat": 34.0335, "lon": -118.2721},
    "I_5_Golden_State_Fwy_LA": {"lat": 34.0631, "lon": -118.2185},
    "CA_110_Harbor_Fwy_LA": {"lat": 34.0486, "lon": -118.2702},
    "Golden_Gate_Bridge_SF": {"lat": 37.8199, "lon": -122.4783},
    "Bay_Bridge_SF": {"lat": 37.8181, "lon": -122.3467},
    "Silicon_Valley_US_101": {"lat": 37.3852, "lon": -122.0256},
    "I_280_Interstate_SF": {"lat": 37.7303, "lon": -122.4332},
    "Pacific_Coast_Hwy_Malibu": {"lat": 34.0308, "lon": -118.5772}
}

# 4. Fetching Functions
def fetch_weather_data(lat, lon):
    url = f"https://api.openweathermap.org/data/2.5/weather?lat={lat}&lon={lon}&appid={WEATHER_API_KEY}&units=metric"
    try:
        response = requests.get(url, timeout=10)
        if response.status_code == 200:
            data = response.json()
            return {
                "temperature": data['main']['temp'],
                "humidity": data['main']['humidity'],
                "weather_condition": data['weather'][0]['main']
            }
    except Exception as e:
        print(f"Weather Fetch Error: {e}")
    return None

def fetch_traffic_data(lat, lon):
    url = f"https://api.tomtom.com/traffic/services/4/flowSegmentData/absolute/10/json?key={TRAFFIC_API_KEY}&point={lat},{lon}"
    try:
        response = requests.get(url, timeout=10)
        if response.status_code == 200:
            data = response.json()
            return {
                "current_speed": data['flowSegmentData']['currentSpeed'],
                "free_flow_speed": data['flowSegmentData']['freeFlowSpeed'],
                "confidence": data['flowSegmentData']['confidence']
            }
    except Exception as e:
        print(f"Traffic Fetch Error: {e}")
    return None

# 5. Database Insertion Function
def save_to_database(corridor, lat, lon, weather, traffic):
    try:
        # Create connection to PostgreSQL
        conn = psycopg2.connect(
            dbname=DB_NAME, user=DB_USER, password=DB_PASSWORD, host=DB_HOST, port=DB_PORT
        )
        cur = conn.cursor()
        
        # SQL Insert Query
        insert_query = """
            INSERT INTO traffic_weather_data 
            (corridor_name, latitude, longitude, temperature, humidity, weather_condition, current_speed, free_flow_speed, confidence)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
        """
        
        # Data tuple to match the %s placeholders
        data_tuple = (
            corridor, lat, lon, 
            weather['temperature'], weather['humidity'], weather['weather_condition'],
            traffic['current_speed'], traffic['free_flow_speed'], traffic['confidence']
        )
        
        # Execute and commit changes
        cur.execute(insert_query, data_tuple)
        conn.commit()
        
        cur.close()
        conn.close()
        print(f"💾 Saved {corridor} to PostgreSQL Database!")
        
    except Exception as e:
        print(f"❌ Database Error for {corridor}: {e}")

# 6. Main Ingestion Job
def main_ingestion_job():
    print(f"\n[{datetime.now()}] --- Fetching & Saving Pipeline Started ---")
    
    for corridor, coords in MAJOR_CORRIDORS.items():
        weather = fetch_weather_data(coords['lat'], coords['lon'])
        traffic = fetch_traffic_data(coords['lat'], coords['lon'])
        
        if weather and traffic:
            # Data ko console par dikhao aur database mein save karo
            print(f"✅ Fetched: {corridor} | Speed: {traffic['current_speed']} km/h")
            save_to_database(corridor, coords['lat'], coords['lon'], weather, traffic)
        else:
            print(f"❌ Failed to get complete data for {corridor}.")
            
    print(f"[{datetime.now()}] --- Pipeline Cycle Complete ---\n")

# 7. Run and Schedule the Job
if __name__ == "__main__":
    print("Initializing Data Ingestion & Storage Pipeline...")
    main_ingestion_job()
    # Schedule the job to run every 1 hour (24 times a day)
    schedule.every(1).hours.do(main_ingestion_job)
    print("\n⏳ Daemon is active. Saving data every 1 hour... (Press Ctrl+C to stop)")
    
    while True:
        schedule.run_pending()
        time.sleep(1)