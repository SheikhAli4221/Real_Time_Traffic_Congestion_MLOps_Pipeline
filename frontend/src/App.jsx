import React, { useState } from 'react';
import { MapContainer, TileLayer, Marker, Popup, useMapEvents } from 'react-leaflet';
import axios from 'axios';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine } from 'recharts';
import 'leaflet/dist/leaflet.css';
import { HashRouter as Router, Routes, Route } from 'react-router-dom';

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

const MapClickHandler = ({ onLocationSelect }) => {
  useMapEvents({
    click(e) {
      onLocationSelect(e.latlng);
    },
  });
  return null;
};

function App() {
  const [predictionData, setPredictionData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [markerPos, setMarkerPos] = useState(null);

  const handleMapClick = async (latlng) => {
    setMarkerPos(latlng);
    setLoading(true);
    setPredictionData(null);

    try {
      const payload = { lat: latlng.lat, lng: latlng.lng };
      
      // 🚀 THE FIX: Put your actual Hugging Face Space URL here!
      // Format usually is: https://[username]-[spacename].hf.space/predict
      const API_URL = 'https://sheikhali4221-traffic-ml.hf.space/predict'; 
      
      const response = await axios.post(API_URL, payload);
      setPredictionData(response.data);
    } catch (error) {
      console.error("API Error:", error);
      alert("Error fetching data. Is backend running on Hugging Face?");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ padding: '20px', fontFamily: 'sans-serif', maxWidth: '1200px', margin: '0 auto' }}>
      <h1 style={{ textAlign: 'center', color: '#333' }}>AI Traffic Forecaster (24-Hour)</h1>
      <p style={{ textAlign: 'center', color: '#666' }}>Click anywhere on the map to see current traffic status and next 24-hour prediction.</p>

      {/* Map Section */}
      <div style={{ height: '50vh', width: '100%', border: '2px solid #ccc', borderRadius: '10px', overflow: 'hidden', marginBottom: '20px' }}>
        <MapContainer center={[31.5204, 74.3587]} zoom={12} style={{ height: '100%', width: '100%' }}>
          <TileLayer
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            attribution='&copy; OpenStreetMap contributors'
          />
          <MapClickHandler onLocationSelect={handleMapClick} />
          {markerPos && <Marker position={markerPos}><Popup>Selected Area</Popup></Marker>}
        </MapContainer>
      </div>

      {loading && <h3 style={{ textAlign: 'center' }}>Analyzing Live Weather & AI Models... ⏳</h3>}

      {/* Dashboard Section */}
      {predictionData && !loading && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          
          {/* Current Status Card */}
          <div style={{ 
            padding: '20px', 
            backgroundColor: predictionData.current_prediction.ui_color_code === 'RED' ? '#ffe6e6' : '#e6ffe6',
            border: `2px solid ${predictionData.current_prediction.ui_color_code === 'RED' ? 'red' : 'green'}`,
            borderRadius: '10px',
            textAlign: 'center'
          }}>
            <h2 style={{ color: predictionData.current_prediction.ui_color_code === 'RED' ? 'red' : 'green', margin: '0 0 10px 0' }}>
              CURRENT STATUS: {predictionData.current_prediction.status}
            </h2>
            <p style={{ margin: 0, fontSize: '18px' }}>
              Live Temperature: <strong>{predictionData.current_prediction.current_temp}°C</strong>
            </p>
          </div>

          {/* 24-Hour Forecast Chart */}
          <div style={{ padding: '20px', backgroundColor: '#f9f9f9', border: '1px solid #ddd', borderRadius: '10px' }}>
            <h3 style={{ textAlign: 'center', marginTop: 0 }}>24-Hour Congestion Risk Forecast</h3>
            <div style={{ height: '300px', width: '100%' }}>
              <ResponsiveContainer>
                <LineChart data={predictionData.forecast_24h} margin={{ top: 20, right: 30, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="time" />
                  <YAxis domain={[0, 100]} label={{ value: 'Risk %', angle: -90, position: 'insideLeft' }} />
                  <Tooltip contentStyle={{ borderRadius: '8px' }} />
                  {/* The Danger Line at 30% */}
                  <ReferenceLine y={30} label="High Risk Level" stroke="red" strokeDasharray="3 3" />
                  <Line type="monotone" dataKey="risk_percent" stroke="#8884d8" strokeWidth={3} dot={{ r: 4 }} activeDot={{ r: 8 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

        </div>
      )}
    </div>
  );
}

export default App;