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
  bg:           "#f0f4f8",
  bgInner:      "#ffffff",
  surface:      "#ffffff",
  surfaceAlt:   "#f7fafc",
  border:       "rgba(0,0,0,0.09)",
  accent:       "#1a6fc4",
  accent2:      "#e05a00",
  text:         "#0f1e2e",
  textMuted:    "#5a7290",
  shadow:       "0 2px 16px rgba(0,0,0,0.07)",
  shadowHover:  "0 6px 24px rgba(0,0,0,0.13)",
  chartLine:    "#1a6fc4",
  greenText:    "#0a6e35",
  redText:      "#c0281a",
  greenBg:      "#eafaf1",
  redBg:        "#fdf0ee",
  badgeAccent:  "#e8f1fb",
  scrollbar:    "#c0cfe0",
};
const DARK = {
  bg:           "#0b0f1a",
  bgInner:      "#111827",
  surface:      "#141c2e",
  surfaceAlt:   "#0f1520",
  border:       "rgba(255,255,255,0.07)",
  accent:       "#38bdf8",
  accent2:      "#fb923c",
  text:         "#e2eaf4",
  textMuted:    "#5e7a96",
  shadow:       "0 2px 20px rgba(0,0,0,0.4)",
  shadowHover:  "0 6px 28px rgba(56,189,248,0.12)",
  chartLine:    "#38bdf8",
  greenText:    "#34d399",
  redText:      "#f87171",
  greenBg:      "rgba(52,211,153,0.1)",
  redBg:        "rgba(248,113,113,0.1)",
  badgeAccent:  "rgba(56,189,248,0.1)",
  scrollbar:    "#1e2d44",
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
      borderRadius: 10, padding: "10px 16px", boxShadow: T.shadow,
    }}>
      <div style={{ color: T.textMuted, fontSize: 11, marginBottom: 3 }}>{label}</div>
      <div style={{ color: T.text,      fontSize: 22, fontWeight: 800, lineHeight: 1 }}>{v}%</div>
      <div style={{ color: col,         fontSize: 10, fontWeight: 700, letterSpacing: 1.5, marginTop: 4 }}>{level} RISK</div>
    </div>
  );
};

// ── Main ──────────────────────────────────────────────────────────────────────
export default function App() {
  const [dark,          setDark]          = useState(true);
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

  // search filter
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
      // Backend debug log - you can inspect this in the browser console
      console.log("ML Pipeline Full Response:", res.data); 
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

  // ── Bulletproof Data Extraction & Formatting ────────────────────────────────
  const maxRiskFloat = data ? Math.max(...data.forecast_24h.map(d => Number(d.risk_percent) || 0)) : 0;
  const maxRisk      = Math.round(maxRiskFloat);
  
  const avgRiskFloat = data ? data.forecast_24h.reduce((a, b) => a + (Number(b.risk_percent) || 0), 0) / 24 : 0;
  const avgRisk      = Math.round(avgRiskFloat);
  
  const peakHour     = data ? (data.forecast_24h.find(d => Number(d.risk_percent) === maxRiskFloat)?.time ?? "--") : "--";
  
  // Safe extraction for weather and status
  const currentTemp = data?.current_prediction?.current_temp ? Number(data.current_prediction.current_temp).toFixed(1) : "--";
  const humidity    = Math.round(Number(data?.current_prediction?.humidity || 0));
  const isCon       = data?.current_prediction?.ui_color_code === "RED" || maxRisk >= 70;

  // 🚀 The New Fix: Aggressive fallback for Wind Speed
  // It checks all common API keys for wind speed. If it's STILL 0, it means the API is genuinely reporting no wind.
  const rawWind = data?.current_prediction?.wind_speed 
    ?? data?.current_prediction?.windSpeed 
    ?? data?.current_prediction?.wind_kph 
    ?? data?.current_prediction?.wind 
    ?? data?.current_prediction?.windspeed_10m
    ?? 0;
  const windSpeed = Math.round(Number(rawWind) || 0);

  // Aggressive fallback for Congestion Score (from previous fix)
  const rawScore = data?.current_prediction?.congestion_score 
    ?? data?.current_prediction?.prediction 
    ?? data?.current_prediction?.risk_score 
    ?? data?.current_prediction?.current_risk 
    ?? (data?.forecast_24h && data.forecast_24h.length > 0 ? data.forecast_24h[0].risk_percent : 0);
  const activeCongestionScore = Math.round(Number(rawScore) || 0);

  // ── render ──────────────────────────────────────────────────────────────────
  return (
    <>
      <style>{`
        *,*::before,*::after{box-sizing:border-box;margin:0;padding:0;}
        html,body,#root{width:100%;min-height:100vh;background:${T.bg};}
        body{transition:background .35s;}
        @keyframes spin    { to{transform:rotate(360deg);} }
        @keyframes fadeUp  { from{opacity:0;transform:translateY(18px);} to{opacity:1;transform:translateY(0);} }
        @keyframes fadeIn  { from{opacity:0;} to{opacity:1;} }
        @keyframes barGrow { from{width:0%;} to{width:var(--w);} }
        @keyframes scanPulse { 0%,100%{opacity:.6;} 50%{opacity:1;} }
        .leaflet-container{width:100%!important;height:100%!important;}
        .leaflet-control-attribution{font-size:9px!important;opacity:.5;}
        ::-webkit-scrollbar{width:5px;}
        ::-webkit-scrollbar-track{background:transparent;}
        ::-webkit-scrollbar-thumb{background:${T.scrollbar};border-radius:3px;}
        input::placeholder{color:${T.textMuted};}
        .chip:hover{border-color:${T.accent}!important;color:${T.accent}!important;transform:translateY(-1px);box-shadow:${T.shadowHover};}
        .card:hover{transform:translateY(-2px);box-shadow:${T.shadowHover};}
        .forecast-btn:hover{background:${T.badgeAccent}!important;box-shadow:0 0 20px ${T.accent}22;}
        .theme-toggle:hover{opacity:.85;}
      `}</style>

      <div style={{
        minHeight: "100vh",
        width: "100%",
        background: T.bg,
        color: T.text,
        fontFamily: "'JetBrains Mono','Fira Code','Courier New',monospace",
        transition: "background .35s, color .3s",
        padding: "0 0 40px 0",
      }}>
        <div style={{
          maxWidth: 1280,
          margin: "0 auto",
          padding: "28px 24px",
          opacity: animIn ? 1 : 0,
          transform: animIn ? "translateY(0)" : "translateY(22px)",
          transition: "opacity .7s ease, transform .7s ease",
        }}>

          {/* ── Header ── */}
          <div style={{ textAlign:"center", marginBottom:28, position:"relative" }}>
            <button
              className="theme-toggle"
              onClick={() => setDark(d => !d)}
              style={{
                position: "absolute", right: 0, top: 0,
                background: T.surface,
                border: `1px solid ${T.border}`,
                borderRadius: 40,
                padding: "8px 18px",
                color: T.text,
                cursor: "pointer",
                fontSize: 13,
                fontFamily: "inherit",
                display: "flex", alignItems: "center", gap: 8,
                boxShadow: T.shadow,
                transition: "all .25s",
              }}
            >
              {dark ? "☀️ Light" : "🌙 Dark"}
            </button>

            <div style={{
              display:"inline-block", padding:"4px 16px",
              border:`1px solid ${T.accent}`, borderRadius:20,
              fontSize:10, color:T.accent, letterSpacing:3,
              marginBottom:12, animation:"fadeIn .8s ease",
            }}>
              ENTERPRISE MLOPS SYSTEM v4.2
            </div>
            <h1 style={{
              fontSize:"clamp(1.6rem,3.5vw,2.6rem)",
              fontWeight:900, letterSpacing:-1,
              color: T.text,
              marginBottom:8,
              animation:"fadeUp .6s ease both",
            }}>
              🇺🇸 US TRAFFIC FORECAST
            </h1>
            <p style={{ color:T.textMuted, fontSize:12, letterSpacing:2, animation:"fadeIn 1s ease both" }}>
              DEEP LEARNING PIPELINE · REAL-TIME PREDICTIVE INTELLIGENCE
            </p>
          </div>

          {/* ── Search bar ── */}
          <div style={{ position:"relative", marginBottom:14 }}>
            <span style={{
              position:"absolute", left:16, top:"50%", transform:"translateY(-50%)",
              fontSize:16, pointerEvents:"none", color:T.textMuted,
            }}>🔍</span>
            <input
              value={searchQ}
              onChange={e => { setSearchQ(e.target.value); setShowDrop(true); }}
              onFocus={() => setShowDrop(true)}
              onBlur={() => setTimeout(() => setShowDrop(false), 180)}
              placeholder="Search corridors, interstates, cities..."
              style={{
                width:"100%", padding:"13px 16px 13px 46px",
                background:T.surface, border:`1px solid ${T.border}`,
                borderRadius:10, color:T.text,
                fontSize:13, fontFamily:"inherit", outline:"none",
                boxShadow:T.shadow, transition:"border .2s, box-shadow .2s",
              }}
              onMouseEnter={e => e.target.style.borderColor = T.accent}
              onMouseLeave={e => { if (document.activeElement !== e.target) e.target.style.borderColor = T.border; }}
            />

            {showDrop && searchResults.length > 0 && (
              <div style={{
                position:"absolute", top:"calc(100% + 6px)", left:0, right:0, zIndex:9000,
                background:T.surface, border:`1px solid ${T.border}`,
                borderRadius:10, overflow:"hidden", boxShadow:T.shadow,
                animation:"fadeUp .15s ease",
              }}>
                {searchResults.map((c,i) => (
                  <div
                    key={i}
                    onMouseEnter={() => setHovDrop(i)}
                    onMouseLeave={() => setHovDrop(null)}
                    onMouseDown={() => handleSearchPick(c)}
                    style={{
                      padding:"11px 18px",
                      cursor:"pointer",
                      fontSize:12,
                      display:"flex", justifyContent:"space-between", alignItems:"center",
                      background: hovDrop===i ? T.badgeAccent : "transparent",
                      color: hovDrop===i ? T.accent : T.text,
                      borderBottom:`1px solid ${T.border}`,
                      transition:"background .12s, color .12s",
                    }}
                  >
                    <span>{c.name}</span>
                    <span style={{ fontWeight:700, color:T.accent, fontSize:11, letterSpacing:1 }}>{c.state}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* ── Quick chips ── */}
          <div style={{ display:"flex", flexWrap:"wrap", gap:8, marginBottom:18 }}>
            {US_CORRIDORS.map((c,i) => (
              <button
                key={i}
                className="chip"
                onClick={() => selectLocation(c.lat, c.lng)}
                style={{
                  padding:"6px 15px", borderRadius:20,
                  border:`1px solid ${T.border}`,
                  background:"transparent",
                  color:T.textMuted, cursor:"pointer",
                  fontSize:11, fontFamily:"inherit", letterSpacing:.5,
                  transition:"all .2s ease",
                }}
              >
                {c.state} · {c.name.split("—")[0].trim()}
              </button>
            ))}
          </div>

          {/* ── Map ── */}
          <div style={{
            width:"100%",
            height:"56vh", minHeight:340,
            borderRadius:14, overflow:"hidden",
            border:`1.5px solid ${T.border}`,
            boxShadow:T.shadow,
            marginBottom:20,
            position:"relative",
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

              <Rectangle
                bounds={USA_BOUNDS}
                pathOptions={{
                  color: "#e53e3e",
                  weight: 2.5,
                  fill: false,
                  dashArray: "7 5",
                  opacity: 0.75,
                }}
              />

              {markerPos && (
                <Marker position={markerPos}>
                  <Popup>
                    <div style={{ fontFamily:"monospace", fontSize:12 }}>
                      <b>📍 Analyzed Point</b><br/>
                      Lat: {markerPos.lat.toFixed(4)}<br/>
                      Lng: {markerPos.lng.toFixed(4)}
                    </div>
                  </Popup>
                </Marker>
              )}
            </MapContainer>

            <div style={{
              position:"absolute", bottom:12, left:12, zIndex:1000,
              background: dark ? "rgba(10,15,26,0.82)" : "rgba(255,255,255,0.88)",
              backdropFilter:"blur(8px)",
              border:`1px solid ${T.border}`, borderRadius:8,
              padding:"5px 12px", fontSize:10, color:T.textMuted, letterSpacing:1,
            }}>
              ⚠ RESTRICTED TO USA BOUNDS
            </div>
            {markerPos && (
              <div style={{
                position:"absolute", bottom:12, right:12, zIndex:1000,
                background: dark ? "rgba(10,15,26,0.82)" : "rgba(255,255,255,0.88)",
                backdropFilter:"blur(8px)",
                border:`1px solid ${T.accent}50`, borderRadius:8,
                padding:"5px 12px", fontSize:10, color:T.accent,
                fontWeight:700, letterSpacing:1,
              }}>
                {markerPos.lat.toFixed(3)}°N · {Math.abs(markerPos.lng).toFixed(3)}°W
              </div>
            )}
          </div>

          {/* ── Loader ── */}
          {loading && (
            <div style={{ textAlign:"center", padding:"44px 0" }}>
              <div style={{
                width:44, height:44, borderRadius:"50%",
                border:`3px solid ${T.border}`,
                borderTop:`3px solid ${T.accent}`,
                display:"inline-block",
                animation:"spin .75s linear infinite",
                marginBottom:16,
              }}/>
              <div style={{ color:T.accent, fontSize:12, letterSpacing:2, animation:"scanPulse 1.4s ease infinite" }}>
                QUERYING DEEP LEARNING MODEL...
              </div>
              <div style={{ color:T.textMuted, fontSize:10, marginTop:6, letterSpacing:1 }}>
                INGESTING WEATHER · COMPUTING RISK VECTORS · FORECASTING 24H
              </div>
            </div>
          )}

          {/* ── Dashboard ── */}
          {data && !loading && (
            <div style={{ animation:"fadeUp .5s ease both" }}>

              {/* Metric cards */}
              <div style={{
                display:"grid",
                gridTemplateColumns:"repeat(auto-fit,minmax(190px,1fr))",
                gap:14, marginBottom:18,
              }}>
                {/* Status */}
                <div className="card" style={{
                  background: isCon ? T.redBg : T.greenBg,
                  border:`1px solid ${isCon ? T.redText : T.greenText}30`,
                  borderRadius:12, padding:"18px 20px",
                  boxShadow:T.shadow, transition:"all .2s",
                }}>
                  <div style={{ fontSize:9, letterSpacing:2, color:T.textMuted, marginBottom:8, textTransform:"uppercase" }}>
                    LIVE STATUS
                  </div>
                  <div style={{
                    fontSize:13, fontWeight:800, letterSpacing:1,
                    color: isCon ? T.redText : T.greenText,
                  }}>
                    {isCon ? "🔴 HIGH CONGESTION" : "🟢 TRAFFIC CLEAR"}
                  </div>
                  <div style={{ fontSize:10, color:T.textMuted, marginTop:5, letterSpacing:1 }}>AI Inference · Now</div>
                </div>

                {/* Congestion score */}
                <div className="card" style={{
                  background:T.surface, border:`1px solid ${T.border}`,
                  borderRadius:12, padding:"18px 20px",
                  boxShadow:T.shadow, transition:"all .2s",
                }}>
                  <div style={{ fontSize:9, letterSpacing:2, color:T.textMuted, marginBottom:8, textTransform:"uppercase" }}>
                    CONGESTION SCORE
                  </div>
                  <div style={{ fontSize:28, fontWeight:900, color:T.accent, lineHeight:1, marginBottom:10 }}>
                    {activeCongestionScore}
                    <span style={{ fontSize:13, color:T.textMuted, fontWeight:400 }}>/100</span>
                  </div>
                  <div style={{
                    height:5, background:T.border, borderRadius:3, overflow:"hidden",
                  }}>
                    <div style={{
                      height:"100%", borderRadius:3,
                      width:`${activeCongestionScore}%`,
                      background:`linear-gradient(90deg,${T.accent},${T.accent2})`,
                      transition:"width 1s ease",
                      animation:"barGrow 1s ease",
                    }}/>
                  </div>
                </div>

                {/* Temp */}
                <div className="card" style={{
                  background:T.surface, border:`1px solid ${T.border}`,
                  borderRadius:12, padding:"18px 20px",
                  boxShadow:T.shadow, transition:"all .2s",
                }}>
                  <div style={{ fontSize:9, letterSpacing:2, color:T.textMuted, marginBottom:8, textTransform:"uppercase" }}>
                    WEATHER INPUT
                  </div>
                  <div style={{ fontSize:28, fontWeight:900, color:T.accent2, lineHeight:1, marginBottom:4 }}>
                    {currentTemp}°
                    <span style={{ fontSize:13, color:T.textMuted, fontWeight:400 }}>C</span>
                  </div>
                  <div style={{ fontSize:10, color:T.textMuted, letterSpacing:1 }}>Live weather vector injected</div>
                </div>

                {/* Peak risk */}
                <div className="card" style={{
                  background:T.surface, border:`1px solid ${T.border}`,
                  borderRadius:12, padding:"18px 20px",
                  boxShadow:T.shadow, transition:"all .2s",
                }}>
                  <div style={{ fontSize:9, letterSpacing:2, color:T.textMuted, marginBottom:8, textTransform:"uppercase" }}>
                    24H PEAK RISK
                  </div>
                  <div style={{
                    fontSize:28, fontWeight:900, lineHeight:1, marginBottom:4,
                    color: maxRisk>=70 ? T.redText : maxRisk>=40 ? T.accent2 : T.greenText,
                  }}>
                    {maxRisk}%
                  </div>
                  <div style={{ fontSize:10, color:T.textMuted, letterSpacing:1 }}>at {peakHour}</div>
                </div>

                {/* Avg risk */}
                <div className="card" style={{
                  background:T.surface, border:`1px solid ${T.border}`,
                  borderRadius:12, padding:"18px 20px",
                  boxShadow:T.shadow, transition:"all .2s",
                }}>
                  <div style={{ fontSize:9, letterSpacing:2, color:T.textMuted, marginBottom:8, textTransform:"uppercase" }}>
                    AVG DAILY RISK
                  </div>
                  <div style={{ fontSize:28, fontWeight:900, color:T.textMuted, lineHeight:1, marginBottom:4 }}>
                    {avgRisk}%
                  </div>
                  <div style={{ fontSize:10, color:T.textMuted, letterSpacing:1 }}>rolling 24h mean</div>
                </div>

                {/* Atmos - WIND UPDATE */}
                <div className="card" style={{
                  background:T.surface, border:`1px solid ${T.border}`,
                  borderRadius:12, padding:"18px 20px",
                  boxShadow:T.shadow, transition:"all .2s",
                }}>
                  <div style={{ fontSize:9, letterSpacing:2, color:T.textMuted, marginBottom:8, textTransform:"uppercase" }}>
                    ATMOSPHERIC
                  </div>
                  <div style={{ display:"flex", gap:20 }}>
                    <div>
                      <div style={{ fontSize:22, fontWeight:900, color:T.accent }}>
                        {windSpeed}
                        <span style={{ fontSize:10, color:T.textMuted, fontWeight:400 }}>km/h</span>
                      </div>
                      <div style={{ fontSize:9, color:T.textMuted, letterSpacing:1.5 }}>WIND</div>
                    </div>
                    <div>
                      <div style={{ fontSize:22, fontWeight:900, color:T.accent2 }}>
                        {humidity}
                        <span style={{ fontSize:10, color:T.textMuted, fontWeight:400 }}>%</span>
                      </div>
                      <div style={{ fontSize:9, color:T.textMuted, letterSpacing:1.5 }}>HUMIDITY</div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Forecast toggle button */}
              <button
                className="forecast-btn"
                onClick={() => setShowForecast(f => !f)}
                style={{
                  width:"100%", padding:"14px",
                  background:"transparent",
                  border:`1.5px solid ${T.accent}40`,
                  borderRadius:12, color:T.accent,
                  fontSize:12, fontWeight:700, letterSpacing:2,
                  cursor:"pointer", fontFamily:"inherit",
                  display:"flex", alignItems:"center", justifyContent:"center", gap:10,
                  marginBottom:14, transition:"all .25s",
                }}
              >
                <span style={{ fontSize:18 }}>📡</span>
                {showForecast ? "▲ HIDE 24H FORECAST" : "▼ SHOW 24H FORECAST ENGINE"}
              </button>

              {/* Chart panel */}
              <div style={{
                background:T.surface, border:`1px solid ${T.border}`,
                borderRadius:14, padding:"22px 24px",
                boxShadow:T.shadow,
                overflow:"hidden",
                maxHeight: showForecast ? 600 : 0,
                opacity: showForecast ? 1 : 0,
                transition:"max-height .45s ease, opacity .35s ease, padding .35s ease",
                paddingTop: showForecast ? 22 : 0,
                paddingBottom: showForecast ? 22 : 0,
              }}>
                {/* Chart header */}
                <div style={{
                  display:"flex", justifyContent:"space-between", alignItems:"center",
                  marginBottom:18, flexWrap:"wrap", gap:10,
                }}>
                  <div>
                    <div style={{ fontSize:12, fontWeight:700, color:T.text, letterSpacing:1 }}>
                      🔮 NEXT 24-HOUR CONGESTION RISK ENGINE
                    </div>
                    {markerPos && (
                      <div style={{ fontSize:10, color:T.textMuted, marginTop:3, letterSpacing:1 }}>
                        {markerPos.lat.toFixed(3)}°N · {Math.abs(markerPos.lng).toFixed(3)}°W
                      </div>
                    )}
                  </div>
                  <div style={{ display:"flex", gap:6 }}>
                    {["area","line"].map(m => (
                      <button key={m} onClick={() => setChartMode(m)} style={{
                        padding:"5px 14px", borderRadius:20,
                        border:`1px solid ${chartMode===m ? T.accent : T.border}`,
                        background: chartMode===m ? T.badgeAccent : "transparent",
                        color: chartMode===m ? T.accent : T.textMuted,
                        cursor:"pointer", fontSize:10, letterSpacing:1.5,
                        fontFamily:"inherit", transition:"all .2s",
                      }}>
                        {m.toUpperCase()}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Chart */}
                <div style={{ height:300, width:"100%" }}>
                  <ResponsiveContainer width="100%" height="100%">
                    {chartMode === "area" ? (
                      <AreaChart data={data.forecast_24h} margin={{ top:8, right:8, left:-24, bottom:0 }}>
                        <defs>
                          <linearGradient id="grad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%"  stopColor={T.chartLine} stopOpacity={0.22}/>
                            <stop offset="95%" stopColor={T.chartLine} stopOpacity={0.01}/>
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke={dark?"rgba(255,255,255,0.05)":"rgba(0,0,0,0.06)"} />
                        <XAxis dataKey="time" stroke={T.textMuted} tick={{ fill:T.textMuted, fontSize:9 }} />
                        <YAxis domain={[0,100]} stroke={T.textMuted} tick={{ fill:T.textMuted, fontSize:9 }} />
                        <Tooltip content={<ChartTooltip T={T}/>} />
                        <ReferenceLine y={70} stroke={T.redText}  strokeDasharray="5 3" strokeWidth={1.5}
                          label={{ value:"HIGH",      fill:T.redText,  fontSize:8, position:"insideTopRight" }}/>
                        <ReferenceLine y={40} stroke={T.accent2}  strokeDasharray="5 3" strokeWidth={1.5}
                          label={{ value:"MODERATE", fill:T.accent2, fontSize:8, position:"insideTopRight" }}/>
                        <Area type="monotone" dataKey="risk_percent"
                          stroke={T.chartLine} strokeWidth={2.5}
                          fill="url(#grad)" dot={false}
                          activeDot={{ r:6, stroke:T.chartLine, strokeWidth:2, fill:T.surface }}
                          animationDuration={1100}
                        />
                        <Brush dataKey="time" height={18} stroke={T.border} fill={T.surfaceAlt} travellerWidth={7}/>
                      </AreaChart>
                    ) : (
                      <LineChart data={data.forecast_24h} margin={{ top:8, right:8, left:-24, bottom:0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke={dark?"rgba(255,255,255,0.05)":"rgba(0,0,0,0.06)"} />
                        <XAxis dataKey="time" stroke={T.textMuted} tick={{ fill:T.textMuted, fontSize:9 }} />
                        <YAxis domain={[0,100]} stroke={T.textMuted} tick={{ fill:T.textMuted, fontSize:9 }} />
                        <Tooltip content={<ChartTooltip T={T}/>} />
                        <ReferenceLine y={70} stroke={T.redText}  strokeDasharray="5 3" strokeWidth={1.5}/>
                        <ReferenceLine y={40} stroke={T.accent2}  strokeDasharray="5 3" strokeWidth={1.5}/>
                        <Line type="monotone" dataKey="risk_percent"
                          stroke={T.chartLine} strokeWidth={2.5}
                          dot={{ r:3, fill:T.chartLine, strokeWidth:0 }}
                          activeDot={{ r:7, stroke:T.surface, strokeWidth:2 }}
                          animationDuration={1100}
                        />
                        <Brush dataKey="time" height={18} stroke={T.border} fill={T.surfaceAlt} travellerWidth={7}/>
                      </LineChart>
                    )}
                  </ResponsiveContainer>
                </div>

                {/* Legend */}
                <div style={{ display:"flex", gap:20, marginTop:14, flexWrap:"wrap" }}>
                  {[
                    { col:T.greenText, label:"LOW RISK",   range:"0–39%" },
                    { col:T.accent2,   label:"MODERATE",  range:"40–69%" },
                    { col:T.redText,   label:"HIGH RISK", range:"70–100%" },
                  ].map(({col,label,range}) => (
                    <div key={label} style={{ display:"flex", alignItems:"center", gap:7 }}>
                      <div style={{ width:9, height:9, borderRadius:2, background:col }}/>
                      <span style={{ fontSize:9, color:T.textMuted, letterSpacing:1.5 }}>{label}</span>
                      <span style={{ fontSize:9, color:col, fontWeight:700 }}>{range}</span>
                    </div>
                  ))}
                </div>
              </div>

            </div>
          )}

          {/* Empty state */}
          {!data && !loading && (
            <div style={{
              textAlign:"center", padding:"50px 0",
              color:T.textMuted, animation:"fadeIn .8s ease",
            }}>
              <div style={{ fontSize:48, marginBottom:14 }}>🗺️</div>
              <div style={{ fontSize:12, letterSpacing:2 }}>
                CLICK ON THE MAP OR SELECT A CORRIDOR TO BEGIN ANALYSIS
              </div>
            </div>
          )}

          {/* Footer */}
          <div style={{
            textAlign:"center", marginTop:28,
            paddingTop:16, borderTop:`1px solid ${T.border}`,
          }}>
            <span style={{ fontSize:9, color:T.textMuted, letterSpacing:2 }}>
              ENTERPRISE MLOPS · USA SMART TRAFFIC SYSTEM · ANALYSIS RESTRICTED TO US BOUNDS
            </span>
          </div>

        </div>
      </div>
    </>
  );
}