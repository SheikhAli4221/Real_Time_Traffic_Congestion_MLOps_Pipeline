import React, { useState, useRef } from 'react';
import { MapContainer, TileLayer, Marker, Popup, useMapEvents } from 'react-leaflet';
import axios from 'axios';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine } from 'recharts';
import 'leaflet/dist/leaflet.css';

// Fix for Leaflet marker icons
import L from 'leaflet';
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png';
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';

delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: markerIcon2x,
  iconUrl: markerIcon,
  shadowUrl: markerShadow,
});

// Strict USA Geographic Bounds (User cannot scroll outside USA)
const USA_BOUNDS = [
  [24.396308, -125.0], // Southwest coordinate
  [49.384358, -66.93457]  // Northeast coordinate
];

// Pre-defined Heavy Traffic Corridors matching your Phase 1 US Pipeline
const US_CORRIDORS = [
  { name: "Select a Pre-defined US Corridor...", lat: null, lng: null },
  { name: "Los Angeles - I-405 North (California)", lat: 34.0522, lng: -118.2437 },
  { name: "San Francisco - US-101 (California)", lat: 37.7749, lng: -122.4194 },
  { name: "New York - I-95 Cross Bronx Expwy", lat: 40.8522, lng: -73.8964 },
  { name: "Washington DC - I-495 Capital Beltway", lat: 38.9072, lng: -77.0369 },
  { name: "Miami - I-95 Express (Florida)", lat: 25.7617, lng: -80.1918 },
  { name: "Orlando - I-4 Corridor (Florida)", lat: 28.5383, lng: -81.3792 }
];

// Click component to register raw clicks inside USA
const MapClickHandler = ({ onLocationSelect }) => {
  useMapEvents({
    click(e) {
      onLocationSelect(e.latlng);
    },
  });
  return null;
};

// Component to dynamically control map pan/zoom triggers
const ChangeMapView = ({ center }) => {
  const map = useMapEvents({});
  if (center) {
    map.flyTo(center, 12, { animate: true, duration: 1.5 });
  }
  return null;
};

function App() {
  const [predictionData, setPredictionData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [markerPos, setMarkerPos] = useState(null);
  const [mapCenter, setMapCenter] = useState([37.0902, -95.7129]); // Geographic Center of USA
  const [selectedCorridor, setSelectedCorridor] = useState("");

  const handleDataFetch = async (lat, lng) => {
    setLoading(true);
    setPredictionData(null);

    try {
      const payload = { lat: parseFloat(lat), lng: parseFloat(lng) };
      const API_URL = 'https://sheikhali4221-traffic-ml.hf.space/predict'; 
      
      const response = await axios.post(API_URL, payload);
      setPredictionData(response.data);
    } catch (error) {
      console.error("API Error:", error);
      alert("Error fetching data. Ensure your Hugging Face Space is Running and CORS is active!");
    } finally {
      setLoading(false);
    }
  };

  // Triggered when user manually clicks on the US Map
  const handleMapClick = (latlng) => {
    setMarkerPos(latlng);
    setMapCenter([latlng.lat, latlng.lng]);
    setSelectedCorridor(""); // Reset dropdown selection
    handleDataFetch(latlng.lat, latlng.lng);
  };

  // Triggered when user selects a corridor from dropdown
  const handleDropdownChange = (e) => {
    const index = e.target.value;
    const corridor = US_CORRIDORS[index];

    if (corridor.lat && corridor.lng) {
      const newPos = { lat: corridor.lat, lng: corridor.lng };
      setMarkerPos(newPos);
      setMapCenter([corridor.lat, corridor.lng]);
      setSelectedCorridor(index);
      handleDataFetch(corridor.lat, corridor.lng);
    }
  };

  return (
    <div style={{ padding: '25px', fontFamily: '"Segoe UI", Roboto, sans-serif', maxWidth: '1250px', margin: '0 auto', backgroundColor: '#f4f6f9', minHeight: '100vh' }}>
      
      {/* Header Panel */}
      <header style={{ textAlign: 'center', marginBottom: '30px', padding: '20px', background: '#fff', borderRadius: '12px', boxShadow: '0 4px 6px rgba(0,0,0,0.05)' }}>
        <h1 style={{ margin: '0 0 10px 0', color: '#1a202c', fontSize: '2.2rem', fontWeight: '700' }}>
          🇺🇸 US Smart Traffic Forecast Control Center
        </h1>
        <p style={{ margin: 0, color: '#4a5568', fontSize: '1.1rem' }}>
          Enterprise MLOps Deep Learning Pipeline — Real-Time Predictive System (USA Corridors)
        </p>
      </header>

      {/* Interactive Controls & Dropdown */}
      <div style={{ marginBottom: '20px', display: 'flex', gap: '15px', justifyContent: 'center', alignItems: 'center', flexWrap: 'wrap' }}>
        <label style={{ fontWeight: '600', color: '#2d3748' }}>Quick Warp to Hotspot Corridor:</label>
        <select 
          value={selectedCorridor} 
          onChange={handleDropdownChange}
          style={{ padding: '12px 20px', borderRadius: '8px', border: '2px solid #cbd5e0', fontSize: '16px', outline: 'none', minWidth: '320px', backgroundColor: '#fff', cursor: 'pointer', boxShadow: '0 2px 4px rgba(0,0,0,0.02)' }}
        >
          {US_CORRIDORS.map((corridor, index) => (
            <option key={index} value={index}>{corridor.name}</option>
          ))}
        </select>
        <span style={{ color: '#718096', fontSize: '14px' }}>(Or manually click anywhere inside the USA boundaries)</span>
      </div>

      {/* Geospatial Map Container */}
      <div style={{ height: '55vh', width: '100%', border: '1px solid #e2e8f0', borderRadius: '14px', overflow: 'hidden', marginBottom: '25px', boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.1)' }}>
        <MapContainer 
          center={mapCenter} 
          zoom={4} 
          maxBounds={USA_BOUNDS} 
          maxBoundsViscosity={1.0}
          minZoom={4}
          style={{ height: '100%', width: '100%' }}
        >
          <TileLayer
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            attribution='&copy; <a href="https://openstreetmap.org">OpenStreetMap</a> contributors'
          />
          <ChangeMapView center={mapCenter} />
          <MapClickHandler onLocationSelect={handleMapClick} />
          {markerPos && (
            <Marker position={markerPos}>
              <Popup style={{ borderRadius: '8px' }}>
                <strong>Target Analyzed</strong> <br /> 
                Lat: {markerPos.lat.toFixed(4)} <br /> 
                Lng: {markerPos.lng.toFixed(4)}
              </Popup>
            </Marker>
          )}
        </MapContainer>
      </div>

      {/* Processing Loader Indicator */}
      {loading && (
        <div style={{ textAlign: 'center', margin: '40px 0' }}>
          <div style={{ display: 'inline-block', width: '40px', height: '40px', border: '4px solid #cbd5e0', borderTop: '4px solid #3182ce', borderRadius: '50%', animation: 'spin 1s linear infinite' }} />
          <h3 style={{ color: '#2b6cb0', marginTop: '15px', letterSpacing: '0.5px' }}>Querying Production Model & Real-Time OpenWeather Metrics... ⏳</h3>
        </div>
      )}

      {/* Analytical Dashboard Panels */}
      {predictionData && !loading && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '25px' }}>
          
          {/* Diagnostic Metrics Cards */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '20px' }}>
            
            {/* Congestion Status Card */}
            <div style={{ 
              padding: '25px', 
              backgroundColor: predictionData.current_prediction.ui_color_code === 'RED' ? '#fff5f5' : '#f0fff4',
              borderLeft: `8px solid ${predictionData.current_prediction.ui_color_code === 'RED' ? '#e53e3e' : '#38a169'}`,
              borderRadius: '12px',
              boxShadow: '0 4px 6px rgba(0,0,0,0.03)'
            }}>
              <span style={{ textTransform: 'uppercase', fontSize: '12px', fontWeight: '700', color: '#718096', letterSpacing: '1px' }}>AI Live Status inference</span>
              <h2 style={{ color: predictionData.current_prediction.ui_color_code === 'RED' ? '#c53030' : '#22543d', margin: '5px 0 10px 0', fontSize: '1.8rem' }}>
                {predictionData.current_prediction.status}
              </h2>
            </div>

            {/* Weather Features Tracking Card */}
            <div style={{ padding: '25px', backgroundColor: '#fff', borderLeft: '8px solid #3182ce', borderRadius: '12px', boxShadow: '0 4px 6px rgba(0,0,0,0.03)' }}>
              <span style={{ textTransform: 'uppercase', fontSize: '12px', fontWeight: '700', color: '#718096', letterSpacing: '1px' }}>Ingested Weather Vector</span>
              <h2 style={{ color: '#2d3748', margin: '5px 0 10px 0', fontSize: '1.8rem' }}>
                {predictionData.current_prediction.current_temp}°C
              </h2>
              <p style={{ margin: 0, color: '#718096', fontSize: '14px' }}>Injected dynamically into Random Forest model features</p>
            </div>
          </div>

          {/* 24-Hour Forecast Chart Panel */}
          <div style={{ padding: '25px', backgroundColor: '#fff', border: '1px solid #e2e8f0', borderRadius: '14px', boxShadow: '0 4px 6px rgba(0,0,0,0.02)' }}>
            <h3 style={{ marginTop: 0, marginBottom: '20px', color: '#2d3748', fontSize: '1.3rem', fontWeight: '600' }}>
              🔮 Next 24-Hour Congestion Risk Forecasting Engine
            </h3>
            <div style={{ height: '350px', width: '100%' }}>
              <ResponsiveContainer>
                <LineChart data={predictionData.forecast_24h} margin={{ top: 10, right: 30, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#edf2f7" />
                  <XAxis dataKey="time" stroke="#718096" style={{ fontSize: '14px' }} />
                  <YAxis domain={[0, 100]} stroke="#718096" style={{ fontSize: '14px' }} />
                  <Tooltip contentStyle={{ borderRadius: '10px', boxShadow: '0 10px 15px rgba(0,0,0,0.05)', border: '1px solid #e2e8f0' }} />
                  {/* High Risk Boundary Line */}
                  <ReferenceLine y={30} label={{ value: 'High Risk Threshold', fill: '#e53e3e', fontSize: 12, position: 'top' }} stroke="#e53e3e" strokeDasharray="4 4" strokeWidth={1.5} />
                  <Line type="monotone" dataKey="risk_percent" stroke="#4c51bf" strokeWidth={4} dot={{ r: 5, strokeWidth: 2 }} activeDot={{ r: 9 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

        </div>
      )}

      {/* Embedded CSS Animation Trick for Spinner */}
      <style>{`
        @keyframes spin {
          0% { transform: rotate(0deg); }
          100% { transform: rotate(360deg); }
        }
      `}</style>
    </div>
  );
}

export default App;