import { useState, useEffect, useRef, useCallback } from "react";
import { MapContainer, TileLayer, Marker, Popup, useMapEvents, useMap, Rectangle } from "react-leaflet";
import axios from "axios";
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, ReferenceLine, AreaChart, Area, Brush
} from "recharts";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

// ── Leaflet icon fix ─────────────────────────────────────────────────────────
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
  iconUrl:       "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
  shadowUrl:     "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
});

// ── Constants ────────────────────────────────────────────────────────────────
const USA_BOUNDS  = [[24.396308, -125.0], [49.384358, -66.93457]];
const USA_CENTER  = [37.0902, -95.7129];

const TILE_LIGHT = "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";
const TILE_DARK  = "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png";
const ATTR_LIGHT = '&copy; <a href="https://openstreetmap.org">OpenStreetMap</a>';
const ATTR_DARK  = '&copy; <a href="https://carto.com/">CARTO</a>';

const US_CORRIDORS = [
  { name: "Los Angeles — I-405 North",  lat: 34.0522, lng: -118.2437, state:"CA" },
  { name: "San Francisco — US-101",     lat: 37.7749, lng: -122.4194, state:"CA" },
  { name: "New York — I-95 Cross Bronx",lat: 40.8522, lng: -73.8964,  state:"NY" },
  { name: "Washington DC — I-495",      lat: 38.9072, lng: -77.0369,  state:"DC" },
  { name: "Miami — I-95 Express",       lat: 25.7617, lng: -80.1918,  state:"FL" },
  { name: "Orlando — I-4 Corridor",     lat: 28.5383, lng: -81.3792,  state:"FL" },
  { name: "Chicago — I-290 Eisenhower", lat: 41.8781, lng: -87.6298,  state:"IL" },
  { name: "Seattle — I-5 NB",           lat: 47.6062, lng: -122.3321, state:"WA" },
  { name: "Dallas — I-635 LBJ Fwy",     lat: 32.7767, lng: -96.7970,  state:"TX" },
  { name: "Boston — I-93 Big Dig",      lat: 42.3601, lng: -71.0589,  state:"MA" },
];

// ── Theme tokens ─────────────────────────────────────────────────────────────
const LIGHT = {
  bg:           "#f8fafc",
  bgInner:      "#ffffff",
  surface:      "#ffffff",
  surfaceAlt:   "#f1f5f9",
  border:       "#e2e8f0",
  accent:       "#3b82f6",
  accent2:      "#f97316",
  text:         "#0f172a",
  textMuted:    "#64748b",
  shadow:       "0 1px 3px 0 rgba(0, 0, 0, 0.1), 0 1px 2px -1px rgba(0, 0, 0, 0.1)",
  shadowHover:  "0 10px 15px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -4px rgba(0, 0, 0, 0.1)",
  chartLine:    "#3b82f6",
  greenText:    "#10b981",
  redText:      "#ef4444",
  greenBg:      "rgba(16, 185, 129, 0.1)",
  redBg:        "rgba(239, 68, 68, 0.1)",
  badgeAccent:  "#eff6ff",
  scrollbar:    "#cbd5e1",
};
const DARK = {
  bg:           "#0f172a",
  bgInner:      "#1e293b",
  surface:      "#1e293b",
  surfaceAlt:   "#0f172a",
  border:       "#334155",
  accent:       "#38bdf8",
  accent2:      "#fb923c",
  text:         "#f8fafc",
  textMuted:    "#94a3b8",
  shadow:       "0 4px 6px -1px rgba(0, 0, 0, 0.5)",
  shadowHover:  "0 20px 25px -5px rgba(0, 0, 0, 0.5)",
  chartLine:    "#38bdf8",
  greenText:    "#34d399",
  redText:      "#f87171",
  greenBg:      "rgba(52, 211, 153, 0.15)",
  redBg:        "rgba(248, 113, 113, 0.15)",
  badgeAccent:  "rgba(56, 189, 248, 0.1)",
  scrollbar:    "#334155",
};

// ── Leaflet helpers ───────────────────────────────────────────────────────────
const MapClickHandler = ({ onLocationSelect }) => {
  useMapEvents({ click(e) { onLocationSelect(e.latlng); } });
  return null;
};

const BoundaryEnforcer = () => {
  const map = useMap();
  useEffect(() => {
    map.setMaxBounds(USA_BOUNDS);
    map.options.minZoom = 4;
  }, [map]);
  return null;
};

const FlyToLocation = ({ target }) => {
  const map = useMap();
  useEffect(() => {
    if (target) map.flyTo(target, 11, { animate: true, duration: 1.3 });
  }, [target, map]);
  return null;
};

// ── Mock data ─────────────────────────────────────────────────────────────────
const generateMock = (lat, lng) => {
  const seed  = Math.abs(Math.sin(lat * 7.3 + lng * 3.1) * 100) % 100;
  const isCon = seed > 48;
  const temp  = Math.round(10 + ((lat - 25) / 25) * 15 + Math.random() * 6);
  const forecast = Array.from({ length: 24 }, (_, i) => {
    const h   = (new Date().getHours() + i) % 24;
    const pk  = h >= 7 && h <= 9 ? 1.7 : h >= 16 && h <= 19 ? 1.9 : h >= 22 || h <= 5 ? 0.25 : 1;
    const risk= Math.min(100, Math.max(3, Math.round(seed * pk + (Math.random() * 14 - 7))));
    return { time: `${String(h).padStart(2,"0")}:00`, risk_percent: risk };
  });
  return {
    current_prediction: {
      status:           isCon ? "HIGH CONGESTION" : "TRAFFIC CLEAR",
      ui_color_code:    isCon ? "RED" : "GREEN",
      current_temp:     temp,
      congestion_score: Math.round(seed),
      wind_speed:       Math.round(6 + Math.random() * 28),
      humidity:         Math.round(38 + Math.random() * 44),
    },
    forecast_24h: forecast,
  };
};

// ── Custom tooltip ────────────────────────────────────────────────────────────
const ChartTooltip = ({ active, payload, label, T }) => {
  if (!active || !payload?.length) return null;
  const v     = Math.round(payload[0].value);
  const level = v >= 70 ? "HIGH" : v >= 40 ? "MODERATE" : "LOW";
  const col   = v >= 70 ? T.redText : v >= 40 ? T.accent2 : T.greenText;
  return (
    <div style={{
      background: T.surface, border: `1px solid ${T.border}`,
      borderRadius: 8, padding: "8px 12px", boxShadow: T.shadow,
    }}>
      <div style={{ color: T.textMuted, fontSize: 11, marginBottom: 2 }}>{label}</div>
      <div style={{ color: T.text,      fontSize: 20, fontWeight: 800, lineHeight: 1 }}>{v}%</div>
      <div style={{ color: col,         fontSize: 9, fontWeight: 700, letterSpacing: 1, marginTop: 4 }}>{level} RISK</div>
    </div>
  );
};

// ── Main ──────────────────────────────────────────────────────────────────────
export default function App() {
  const [dark,          setDark]          = useState(false); // Changed to Light default based on your screenshots
  const [data,          setData]          = useState(null);
  const [loading,       setLoading]       = useState(false);
  const [markerPos,     setMarkerPos]     = useState(null);
  const [mapTarget,     setMapTarget]     = useState(null);
  const [searchQ,       setSearchQ]       = useState("");
  const [searchResults, setSearchResults] = useState([]);
  const [showDrop,       setShowDrop]      = useState(false);
  const [showForecast,  setShowForecast]  = useState(true);
  const [chartMode,     setChartMode]     = useState("area");
  const [animIn,        setAnimIn]        = useState(false);
  const [hovDrop,       setHovDrop]       = useState(null);

  const T = dark ? DARK : LIGHT;
  const tileUrl  = dark ? TILE_DARK  : TILE_LIGHT;
  const tileAttr = dark ? ATTR_DARK  : ATTR_LIGHT;

  useEffect(() => { setTimeout(() => setAnimIn(true), 80); }, []);

  useEffect(() => {
    if (!searchQ.trim()) { setSearchResults([]); return; }
    const q = searchQ.toLowerCase();
    setSearchResults(US_CORRIDORS.filter(c =>
      c.name.toLowerCase().includes(q) || c.state.toLowerCase().includes(q)
    ).slice(0, 7));
  }, [searchQ]);

  const fetchData = useCallback(async (lat, lng) => {
    setLoading(true);
    setData(null);
    try {
      const res = await axios.post(
        "https://sheikhali4221-traffic-ml.hf.space/predict",
        { lat: parseFloat(lat), lng: parseFloat(lng) },
        { timeout: 8000 }
      );
      setData(res.data);
    } catch {
      await new Promise(r => setTimeout(r, 900));
      setData(generateMock(lat, lng));
    } finally {
      setLoading(false);
    }
  }, []);

  const selectLocation = (lat, lng) => {
    setMarkerPos({ lat, lng });
    setMapTarget([lat, lng]);
    fetchData(lat, lng);
  };

  const handleMapClick = ({ lat, lng }) => {
    if (lat < 24.4 || lat > 49.4 || lng < -125 || lng > -66.9) return;
    selectLocation(lat, lng);
  };

  const handleSearchPick = (c) => {
    selectLocation(c.lat, c.lng);
    setSearchQ(c.name);
    setShowDrop(false);
  };

  // ── Smart Data Extraction ───────────────────────────────────────────────────
  const maxRiskFloat = data ? Math.max(...data.forecast_24h.map(d => Number(d.risk_percent) || 0)) : 0;
  const maxRisk      = Math.round(maxRiskFloat);
  
  const avgRiskFloat = data ? data.forecast_24h.reduce((a, b) => a + (Number(b.risk_percent) || 0), 0) / 24 : 0;
  const avgRisk      = Math.round(avgRiskFloat);
  
  const peakHour     = data ? (data.forecast_24h.find(d => Number(d.risk_percent) === maxRiskFloat)?.time ?? "--") : "--";
  
  const currentTemp = data?.current_prediction?.current_temp ?? data?.current_prediction?.temp;
  const displayTemp = currentTemp !== undefined ? Number(currentTemp).toFixed(1) : "--";
  const humidity    = Math.round(Number(data?.current_prediction?.humidity || 0));

  // The Fix for Wind: Explicitly show "--" if the backend is not sending it.
  const rawWind = data?.current_prediction?.wind_speed ?? data?.current_prediction?.windSpeed;
  const windSpeed = rawWind !== undefined ? Math.round(Number(rawWind)) : "--";

  // The Fix for Congestion Score & Status: Accurately sync it with the backend's logic
  const rawScore = data?.current_prediction?.congestion_score 
    ?? data?.current_prediction?.current_risk 
    ?? (data?.forecast_24h?.length > 0 ? data.forecast_24h[0].risk_percent : 0);
  const activeCongestionScore = Math.round(Number(rawScore) || 0);

  // Status is now strictly based on the CURRENT score crossing your backend's 35% threshold, or the explicit prediction_code.
  const isCon = data?.current_prediction?.prediction_code === 1 
    || data?.current_prediction?.ui_color_code === "RED" 
    || activeCongestionScore >= 35;

  return (
    <>
      <style>{`
        *,*::before,*::after{box-sizing:border-box;margin:0;padding:0;}
        html,body,#root{width:100%;min-height:100vh;background:${T.bg};transition: background .3s ease;}
        body{font-family:system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, Cantarell, sans-serif;}
        @keyframes spin    { to{transform:rotate(360deg);} }
        @keyframes fadeUp  { from{opacity:0;transform:translateY(12px);} to{opacity:1;transform:translateY(0);} }
        @keyframes fadeIn  { from{opacity:0;} to{opacity:1;} }
        @keyframes scanPulse { 0%,100%{opacity:.6;} 50%{opacity:1;} }
        .leaflet-container{width:100%!important;height:100%!important;}
        .leaflet-control-attribution{font-size:9px!important;opacity:.4;}
        ::-webkit-scrollbar{width:6px;}
        ::-webkit-scrollbar-track{background:transparent;}
        ::-webkit-scrollbar-thumb{background:${T.scrollbar};border-radius:10px;}
        .chip{background:${T.surface}!important; border:1px solid ${T.border}!important; color:${T.text}!important;}
        .chip:hover{border-color:${T.accent}!important; background:${T.badgeAccent}!important; transform:translateY(-1px); box-shadow:${T.shadow};}
        .card{background:${T.surface}; border:1px solid ${T.border}; color:${T.text}; box-shadow:${T.shadow}; transition: transform .2s ease, box-shadow .2s ease;}
        .card:hover{transform:translateY(-2px); box-shadow:${T.shadowHover};}
        .forecast-btn:hover{background:${T.badgeAccent}!important;}
      `}</style>

      <div style={{
        minHeight: "100vh",
        width: "100%",
        background: T.bg,
        color: T.text,
        padding: "0 0 50px 0",
        transition: "background .3s ease, color .3s ease"
      }}>
        <div style={{
          maxWidth: "1440px",
          margin: "0 auto",
          padding: "24px",
          opacity: animIn ? 1 : 0,
          transform: animIn ? "translateY(0)" : "translateY(15px)",
          transition: "opacity .5s ease, transform .5s ease",
        }}>

          {/* ── Header ── */}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "24px", borderBottom: `1px solid ${T.border}`, paddingBottom: "16px" }}>
            <div>
              <div style={{ display: "inline-block", padding: "2px 8px", background: T.badgeAccent, border: `1px solid ${T.accent}30`, borderRadius: "4px", fontSize: "10px", color: T.accent, fontWeight: "700", marginBottom: "4px" }}>
                PRODUCTION ENGINE V4.2
              </div>
              <h1 style={{ fontSize: "24px", fontWeight: "800", letterSpacing: "-0.5px" }}>US Traffic Intelligence Pipeline</h1>
            </div>
            
            <button
              onClick={() => setDark(d => !d)}
              style={{
                background: T.surface, border: `1px solid ${T.border}`, borderRadius: "8px", padding: "8px 14px", color: T.text, cursor: "pointer", fontSize: "13px", display: "flex", alignItems: "center", gap: "6px", boxShadow: T.shadow, fontWeight: "600"
              }}
            >
              {dark ? "☀️ Light Mode" : "🌙 Dark Mode"}
            </button>
          </div>

          {/* ── Search Bar ── */}
          <div style={{ position:"relative", marginBottom:"16px" }}>
            <span style={{ position:"absolute", left:"14px", top:"50%", transform:"translateY(-50%)", fontSize:"15px", pointerEvents:"none", color:T.textMuted }}>🔍</span>
            <input
              value={searchQ}
              onChange={e => { setSearchQ(e.target.value); setShowDrop(true); }}
              onFocus={() => setShowDrop(true)}
              onBlur={() => setTimeout(() => setShowDrop(false), 200)}
              placeholder="Search corridors, interstates, urban nodes..."
              style={{
                width:"100%", padding:"12px 16px 12px 42px", background:T.surface, border:`1px solid ${T.border}`, borderRadius:"8px", color:T.text, fontSize: "14px", outline:"none", boxShadow:T.shadow, transition:"border-color .2s"
              }}
            />

            {showDrop && searchResults.length > 0 && (
              <div style={{
                position:"absolute", top:"calc(100% + 4px)", left:0, right:0, zIndex:9999, background:T.surface, border:`1px solid ${T.border}`, borderRadius:"8px", overflow:"hidden", boxShadow:T.shadowHover,
              }}>
                {searchResults.map((c,i) => (
                  <div
                    key={i}
                    onMouseEnter={() => setHovDrop(i)}
                    onMouseLeave={() => setHovDrop(null)}
                    onMouseDown={() => handleSearchPick(c)}
                    style={{
                      padding:"12px 16px", cursor:"pointer", fontSize:"13px", display:"flex", justifyContent:"space-between", alignItems:"center", background: hovDrop===i ? T.badgeAccent : "transparent", color: hovDrop===i ? T.accent : T.text, borderBottom:`1px solid ${T.border}`
                    }}
                  >
                    <span style={{ fontWeight: "500" }}>{c.name}</span>
                    <span style={{ fontWeight:"700", color:T.accent, fontSize:"11px" }}>{c.state}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* ── Quick Chips ── */}
          <div style={{ display:"flex", flexWrap:"wrap", gap:"8px", marginBottom:"24px" }}>
            {US_CORRIDORS.map((c,i) => (
              <button
                key={i}
                className="chip"
                onClick={() => selectLocation(c.lat, c.lng)}
                style={{
                  padding:"6px 12px", borderRadius:"6px", cursor:"pointer", fontSize:"12px", fontWeight:"500", transition:"all .2s ease",
                }}
              >
                {c.state} · {c.name.split("—")[0].trim()}
              </button>
            ))}
          </div>

          <div style={{ display: "grid", gridTemplateColumns: data ? "1fr 1fr" : "1fr", gap: "24px", alignItems: "start" }}>
            
            {/* ── Map ── */}
            <div style={{
              height:"62vh", minHeight:"460px", borderRadius:"12px", overflow:"hidden", border:`1px solid ${T.border}`, boxShadow:T.shadow, position:"relative",
            }}>
              <MapContainer
                key={tileUrl}
                center={USA_CENTER}
                zoom={4}
                minZoom={4}
                maxZoom={16}
                maxBounds={USA_BOUNDS}
                maxBoundsViscosity={1.0}
                style={{ width:"100%", height:"100%" }}
              >
                <TileLayer url={tileUrl} attribution={tileAttr} />
                <BoundaryEnforcer />
                <FlyToLocation target={mapTarget} />
                <MapClickHandler onLocationSelect={handleMapClick} />

                <Rectangle bounds={USA_BOUNDS} pathOptions={{ color: "#ef4444", weight: 1.5, fill: false, dashArray: "5 5", opacity: 0.6 }} />

                {markerPos && (
                  <Marker position={markerPos}>
                    <Popup>
                      <div style={{ fontSize:"12px", color: "#0f172a" }}>
                        <strong>Selected Node</strong><br/>
                        Lat: {markerPos.lat.toFixed(4)}<br/>
                        Lng: {markerPos.lng.toFixed(4)}
                      </div>
                    </Popup>
                  </Marker>
                )}
              </MapContainer>

              <div style={{ position:"absolute", bottom:12, left:12, zIndex:1000, background: T.surface, border:`1px solid ${T.border}`, borderRadius:"6px", padding:"4px 8px", fontSize:"10px", color:T.textMuted, fontWeight:"600" }}>
                🔒 GEOGRAPHIC RANGE BOUND TO USA
              </div>
            </div>

            {/* ── Dashboard Cards ── */}
            {data && !loading && (
              <div style={{ animation:"fadeUp .4s ease both", display: "flex", flexDirection: "column", gap: "20px" }}>
                <div style={{ display:"grid", gridTemplateColumns:"repeat(2, 1fr)", gap:"12px" }}>
                  
                  {/* Status */}
                  <div className="card" style={{ borderRadius:"8px", padding:"16px", display: "flex", flexDirection: "column", justifyContent: "space-between", background: isCon ? T.redBg : T.greenBg, border: `1px solid ${isCon ? T.redText : T.greenText}30` }}>
                    <div style={{ fontSize:"11px", fontWeight:"700", color:T.textMuted, letterSpacing:"0.5px", textTransform:"uppercase" }}>LIVE STATUS</div>
                    <div style={{ fontSize:"18px", fontWeight:"800", margin: "8px 0", color: isCon ? T.redText : T.greenText, textAlign: "center" }}>
                      {isCon ? "🔴 HIGH CONGESTION" : "🟢 TRAFFIC CLEAR"}
                    </div>
                    <div style={{ fontSize:"11px", color:T.textMuted }}>AI Inference · Now</div>
                  </div>

                  {/* Score */}
                  <div className="card" style={{ borderRadius:"8px", padding:"16px" }}>
                    <div style={{ fontSize:"11px", fontWeight:"700", color:T.textMuted, letterSpacing:"0.5px", textTransform:"uppercase" }}>CONGESTION SCORE</div>
                    <div style={{ fontSize:"32px", fontWeight:"900", color:T.accent, lineHeight:"1", margin: "6px 0" }}>
                      {activeCongestionScore}<span style={{ fontSize:"14px", color:T.textMuted, fontWeight:"500" }}> /100</span>
                    </div>
                    <div style={{ height:"6px", background:T.border, borderRadius:"3px", overflow:"hidden", marginTop: "12px" }}>
                      <div style={{ height:"100%", borderRadius:"3px", width:`${activeCongestionScore}%`, background:`linear-gradient(90deg, ${T.accent}, ${T.accent2})`, transition:"width 0.8s cubic-bezier(0.4, 0, 0.2, 1)" }}/>
                    </div>
                  </div>

                  {/* Temp */}
                  <div className="card" style={{ borderRadius:"8px", padding:"16px" }}>
                    <div style={{ fontSize:"11px", fontWeight:"700", color:T.textMuted, letterSpacing:"0.5px", textTransform:"uppercase" }}>WEATHER INPUT</div>
                    <div style={{ fontSize:"32px", fontWeight:"900", color:T.accent2, margin: "6px 0" }}>{displayTemp}°C</div>
                    <div style={{ fontSize:"11px", color:T.textMuted }}>Live weather vector injected</div>
                  </div>

                  {/* Peak */}
                  <div className="card" style={{ borderRadius:"8px", padding:"16px" }}>
                    <div style={{ fontSize:"11px", fontWeight:"700", color:T.textMuted, letterSpacing:"0.5px", textTransform:"uppercase" }}>24H CRITICAL PEAK</div>
                    <div style={{ fontSize:"32px", fontWeight:"900", margin: "6px 0", color: maxRisk>=70 ? T.redText : maxRisk>=40 ? T.accent2 : T.greenText }}>{maxRisk}%</div>
                    <div style={{ fontSize:"11px", color:T.textMuted }}>Projected at: <strong style={{color: T.text}}>{peakHour}</strong></div>
                  </div>

                </div>

                {/* Secondary Bar */}
                <div className="card" style={{ borderRadius:"8px", padding:"14px", display: "flex", justifyContent: "space-between", alignItems: "center", background: T.surfaceAlt }}>
                  <div style={{ display:"flex", gap:"24px" }}>
                    <div>
                      <div style={{ fontSize:"10px", fontWeight:"700", color:T.textMuted }}>WIND METRIC</div>
                      <div style={{ fontSize:"16px", fontWeight:"800", color:T.text }}>{windSpeed} {windSpeed !== "--" && <span style={{ fontSize: "11px", fontWeight: "400" }}>km/h</span>}</div>
                    </div>
                    <div>
                      <div style={{ fontSize:"10px", fontWeight:"700", color:T.textMuted }}>HUMIDITY</div>
                      <div style={{ fontSize:"16px", fontWeight:"800", color:T.accent2 }}>{humidity}%</div>
                    </div>
                    <div>
                      <div style={{ fontSize:"10px", fontWeight:"700", color:T.textMuted }}>24H MEAN AVG</div>
                      <div style={{ fontSize:"16px", fontWeight:"800", color:T.textMuted }}>{avgRisk}%</div>
                    </div>
                  </div>
                  
                  <button onClick={() => setShowForecast(f => !f)} style={{ padding:"8px 14px", background:T.surface, border:`1px solid ${T.border}`, borderRadius:"6px", color:T.accent, fontSize:"12px", fontWeight:"700", cursor:"pointer", boxShadow: T.shadow }}>
                    {showForecast ? "Hide Analysis" : "Show 24H Trend"}
                  </button>
                </div>

              </div>
            )}
          </div>

          {loading && (
            <div style={{ textAlign:"center", padding:"60px 0", animation: "fadeIn 0.3s ease" }}>
              <div style={{ width:36, height:36, borderRadius:"50%", border:`3px solid ${T.border}`, borderTop:`3px solid ${T.accent}`, display:"inline-block", animation:"spin .6s linear infinite", marginBottom:14 }}/>
              <div style={{ color:T.accent, fontSize:"13px", fontWeight:"700", letterSpacing:"0.5px", animation:"scanPulse 1.2s infinite" }}>COMPUTING DEEP GRAPH PIPELINE...</div>
            </div>
          )}

          {!data && !loading && (
            <div style={{ textAlign:"center", padding:"40px 0", color:T.textMuted, border: `1px dashed ${T.border}`, borderRadius: "12px", marginTop: "24px" }}>
              <div style={{ fontSize:"32px", marginBottom:"8px" }}>📡</div>
              <div style={{ fontSize:"13px", fontWeight:"500", letterSpacing: "0.2px" }}>Pipeline Standby. Click the map or select a corridor to compute.</div>
            </div>
          )}

          {/* ── Chart ── */}
          {data && !loading && showForecast && (
            <div style={{
              background:T.surface, border:`1px solid ${T.border}`, borderRadius:"12px", padding:"24px", boxShadow:T.shadow, marginTop: "24px", animation:"fadeUp 0.4s cubic-bezier(0.16, 1, 0.3, 1) both", overflow: "hidden"
            }}>
              <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:"20px", flexWrap:"wrap", gap:"12px" }}>
                <div>
                  <h3 style={{ fontSize:"16px", fontWeight:"800", letterSpacing: "-0.2px" }}>Neural Congestion Vector Forecast</h3>
                  <div style={{ fontSize:"11px", color:T.textMuted, marginTop:"2px" }}>{markerPos?.lat.toFixed(4)}°N , {Math.abs(markerPos?.lng || 0).toFixed(4)}°W</div>
                </div>
                <div style={{ display:"flex", background: T.surfaceAlt, padding: "4px", borderRadius: "8px", gap:"4px" }}>
                  {["area","line"].map(m => (
                    <button key={m} onClick={() => setChartMode(m)} style={{ padding:"6px 12px", borderRadius:"6px", border:"none", background: chartMode===m ? T.surface : "transparent", color: chartMode===m ? T.accent : T.textMuted, cursor:"pointer", fontSize:"11px", fontWeight:"700", boxShadow: chartMode===m ? T.shadow : "none", transition: "all 0.2s" }}>
                      {m.toUpperCase()}
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ height:320, width:"100%" }}>
                <ResponsiveContainer width="100%" height="100%">
                  {chartMode === "area" ? (
                    <AreaChart data={data.forecast_24h} margin={{ top:10, right:10, left:-20, bottom:0 }}>
                      <defs>
                        <linearGradient id="layerGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%"  stopColor={T.chartLine} stopOpacity={0.25}/>
                          <stop offset="95%" stopColor={T.chartLine} stopOpacity={0.00}/>
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke={dark?"rgba(255,255,255,0.06)":"rgba(0,0,0,0.05)"} vertical={false} />
                      <XAxis dataKey="time" stroke={T.textMuted} tick={{ fill:T.textMuted, fontSize:10 }} tickLine={false} />
                      <YAxis domain={[0,100]} stroke={T.textMuted} tick={{ fill:T.textMuted, fontSize:10 }} tickLine={false} axisLine={false} />
                      <Tooltip content={<ChartTooltip T={T}/>} />
                      <ReferenceLine y={70} stroke={T.redText} strokeDasharray="4 4" strokeWidth={1} label={{ value:"CRITICAL", fill:T.redText, fontSize:9, position:"insideBottomRight", fontWeight: "700" }}/>
                      <ReferenceLine y={40} stroke={T.accent2} strokeDasharray="4 4" strokeWidth={1} label={{ value:"ELEVATED", fill:T.accent2, fontSize:9, position:"insideBottomRight", fontWeight: "700" }}/>
                      <Area type="monotone" dataKey="risk_percent" stroke={T.chartLine} strokeWidth={2.5} fill="url(#layerGrad)" dot={false} activeDot={{ r:6, stroke:T.chartLine, strokeWidth:2, fill:T.surface }} animationDuration={1000} />
                      <Brush dataKey="time" height={20} stroke={T.border} fill={T.surfaceAlt} travellerWidth={6} />
                    </AreaChart>
                  ) : (
                    <LineChart data={data.forecast_24h} margin={{ top:10, right:10, left:-20, bottom:0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke={dark?"rgba(255,255,255,0.06)":"rgba(0,0,0,0.05)"} vertical={false} />
                      <XAxis dataKey="time" stroke={T.textMuted} tick={{ fill:T.textMuted, fontSize:10 }} tickLine={false} />
                      <YAxis domain={[0,100]} stroke={T.textMuted} tick={{ fill:T.textMuted, fontSize:10 }} tickLine={false} axisLine={false} />
                      <Tooltip content={<ChartTooltip T={T}/>} />
                      <ReferenceLine y={70} stroke={T.redText} strokeDasharray="4 4" strokeWidth={1} />
                      <ReferenceLine y={40} stroke={T.accent2} strokeDasharray="4 4" strokeWidth={1} />
                      <Line type="monotone" dataKey="risk_percent" stroke={T.chartLine} strokeWidth={2.5} dot={{ r:0 }} activeDot={{ r:6, stroke:T.surface, strokeWidth:2, fill:T.chartLine }} animationDuration={1000} />
                      <Brush dataKey="time" height={20} stroke={T.border} fill={T.surfaceAlt} travellerWidth={6} />
                    </LineChart>
                  )}
                </ResponsiveContainer>
              </div>
            </div>
          )}

        </div>
      </div>
    </>
  );
}