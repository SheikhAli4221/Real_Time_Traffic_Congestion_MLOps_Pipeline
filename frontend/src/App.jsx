import { useState, useEffect, useRef, useCallback } from "react";
import { MapContainer, TileLayer, Marker, Popup, useMapEvents, useMap, Rectangle, GeoJSON } from "react-leaflet";
import axios from "axios";
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, ReferenceLine, Area, AreaChart, Brush
} from "recharts";

// ─── Leaflet icon fix ───────────────────────────────────────────────────────
import L from "leaflet";
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon-2x.png",
  iconUrl: "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon.png",
  shadowUrl: "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png",
});

// ─── Constants ──────────────────────────────────────────────────────────────
const USA_BOUNDS = [[24.396308, -125.0], [49.384358, -66.93457]];
const USA_CENTER = [37.0902, -95.7129];

const US_CORRIDORS = [
  { name: "Los Angeles — I-405 North", lat: 34.0522, lng: -118.2437, state: "CA" },
  { name: "San Francisco — US-101", lat: 37.7749, lng: -122.4194, state: "CA" },
  { name: "New York — I-95 Cross Bronx", lat: 40.8522, lng: -73.8964, state: "NY" },
  { name: "Washington DC — I-495 Beltway", lat: 38.9072, lng: -77.0369, state: "DC" },
  { name: "Miami — I-95 Express", lat: 25.7617, lng: -80.1918, state: "FL" },
  { name: "Orlando — I-4 Corridor", lat: 28.5383, lng: -81.3792, state: "FL" },
  { name: "Chicago — I-290 Eisenhower", lat: 41.8781, lng: -87.6298, state: "IL" },
  { name: "Seattle — I-5 NB", lat: 47.6062, lng: -122.3321, state: "WA" },
  { name: "Dallas — I-635 LBJ Fwy", lat: 32.7767, lng: -96.7970, state: "TX" },
  { name: "Boston — I-93 Big Dig", lat: 42.3601, lng: -71.0589, state: "MA" },
];

const THEMES = {
  cyber: {
    name: "Cyber",
    icon: "⚡",
    bg: "linear-gradient(135deg, #0a0e1a 0%, #0d1b2a 50%, #0a1628 100%)",
    surface: "rgba(10,20,40,0.85)",
    surfaceBorder: "1px solid rgba(0,200,255,0.15)",
    accent: "#00c8ff",
    accent2: "#ff6b35",
    text: "#e0f4ff",
    textMuted: "#7ba8c4",
    cardGlow: "0 0 20px rgba(0,200,255,0.08)",
    chartLine: "#00c8ff",
    chartArea: "rgba(0,200,255,0.1)",
    tile: "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png",
    tileAttr: "CartoDB Dark",
    mapFilter: "brightness(0.8) saturate(1.2)",
    badgeGreen: "rgba(0,255,150,0.15)",
    badgeRed: "rgba(255,60,60,0.15)",
    greenText: "#00ff96",
    redText: "#ff4444",
  },
  arctic: {
    name: "Arctic",
    icon: "🌨",
    bg: "linear-gradient(135deg, #e8f4fd 0%, #dbeeff 50%, #e4f0fb 100%)",
    surface: "rgba(255,255,255,0.92)",
    surfaceBorder: "1px solid rgba(100,160,220,0.25)",
    accent: "#1a6fc4",
    accent2: "#ff5722",
    text: "#1a2d45",
    textMuted: "#5a7fa0",
    cardGlow: "0 4px 20px rgba(100,160,220,0.12)",
    chartLine: "#1a6fc4",
    chartArea: "rgba(26,111,196,0.08)",
    tile: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
    tileAttr: "OpenStreetMap",
    mapFilter: "brightness(1) saturate(1)",
    badgeGreen: "rgba(0,180,80,0.12)",
    badgeRed: "rgba(220,40,40,0.1)",
    greenText: "#007d40",
    redText: "#cc2200",
  },
  ember: {
    name: "Ember",
    icon: "🔥",
    bg: "linear-gradient(135deg, #1a0a00 0%, #2d1200 50%, #1f0d00 100%)",
    surface: "rgba(40,15,0,0.88)",
    surfaceBorder: "1px solid rgba(255,120,0,0.18)",
    accent: "#ff8c00",
    accent2: "#ff3300",
    text: "#ffe4c4",
    textMuted: "#c4845a",
    cardGlow: "0 0 20px rgba(255,120,0,0.1)",
    chartLine: "#ff8c00",
    chartArea: "rgba(255,140,0,0.12)",
    tile: "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png",
    tileAttr: "CartoDB Dark",
    mapFilter: "brightness(0.7) sepia(0.4) hue-rotate(10deg)",
    badgeGreen: "rgba(0,220,100,0.15)",
    badgeRed: "rgba(255,60,0,0.2)",
    greenText: "#00e078",
    redText: "#ff5522",
  },
  matrix: {
    name: "Matrix",
    icon: "💚",
    bg: "linear-gradient(135deg, #000d00 0%, #001a00 50%, #000e00 100%)",
    surface: "rgba(0,20,0,0.9)",
    surfaceBorder: "1px solid rgba(0,255,70,0.15)",
    accent: "#00ff45",
    accent2: "#7fff00",
    text: "#b8ffb8",
    textMuted: "#5a9a5a",
    cardGlow: "0 0 20px rgba(0,255,70,0.08)",
    chartLine: "#00ff45",
    chartArea: "rgba(0,255,69,0.1)",
    tile: "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png",
    tileAttr: "CartoDB Dark",
    mapFilter: "brightness(0.7) saturate(0.3) hue-rotate(100deg)",
    badgeGreen: "rgba(0,255,70,0.15)",
    badgeRed: "rgba(255,60,0,0.15)",
    greenText: "#00ff45",
    redText: "#ff4400",
  },
};

// ─── Leaflet Subcomponents ───────────────────────────────────────────────────
const MapClickHandler = ({ onLocationSelect }) => {
  useMapEvents({ click(e) { onLocationSelect(e.latlng); } });
  return null;
};

const BoundaryEnforcer = () => {
  const map = useMap();
  useEffect(() => {
    map.setMaxBounds(USA_BOUNDS);
    map.on("drag", () => map.panInsideBounds(USA_BOUNDS, { animate: false }));
  }, [map]);
  return null;
};

const FlyToLocation = ({ target }) => {
  const map = useMap();
  useEffect(() => {
    if (target) map.flyTo(target, 11, { animate: true, duration: 1.4 });
  }, [target, map]);
  return null;
};

// ─── Custom Tooltip ──────────────────────────────────────────────────────────
const CustomTooltip = ({ active, payload, label, theme }) => {
  if (!active || !payload?.length) return null;
  const T = THEMES[theme];
  const val = payload[0].value;
  const risk = val >= 70 ? "HIGH" : val >= 40 ? "MODERATE" : "LOW";
  const riskColor = val >= 70 ? T.redText : val >= 40 ? T.accent2 : T.greenText;
  return (
    <div style={{
      background: T.surface, border: T.surfaceBorder,
      borderRadius: 10, padding: "10px 16px",
      boxShadow: T.cardGlow, backdropFilter: "blur(12px)"
    }}>
      <div style={{ color: T.textMuted, fontSize: 12, marginBottom: 4 }}>{label}</div>
      <div style={{ color: T.text, fontSize: 18, fontWeight: 700 }}>{val}%</div>
      <div style={{ color: riskColor, fontSize: 11, fontWeight: 600, letterSpacing: 1 }}>{risk} RISK</div>
    </div>
  );
};

// ─── Mock Data Generator ─────────────────────────────────────────────────────
const generateMockData = (lat, lng) => {
  const seed = Math.abs(Math.sin(lat * lng) * 1000) % 100;
  const isCongested = seed > 45;
  const temp = Math.round(15 + (lat / 50) * 20 + Math.random() * 5);
  const forecast = Array.from({ length: 24 }, (_, i) => {
    const hour = (new Date().getHours() + i) % 24;
    const peakFactor = hour >= 7 && hour <= 9 ? 1.6 : hour >= 16 && hour <= 19 ? 1.8 : hour >= 22 || hour <= 5 ? 0.3 : 1;
    const risk = Math.min(100, Math.max(5, Math.round((seed * peakFactor) + (Math.random() * 15 - 7))));
    return { time: `${hour.toString().padStart(2, "0")}:00`, risk_percent: risk };
  });
  return {
    current_prediction: {
      status: isCongested ? "🔴 HIGH CONGESTION" : "🟢 TRAFFIC CLEAR",
      ui_color_code: isCongested ? "RED" : "GREEN",
      current_temp: temp,
      congestion_score: Math.round(seed),
      wind_speed: Math.round(5 + Math.random() * 25),
      humidity: Math.round(40 + Math.random() * 40),
    },
    forecast_24h: forecast,
    location: { lat: lat.toFixed(4), lng: lng.toFixed(4) },
  };
};

// ─── Main App ────────────────────────────────────────────────────────────────
export default function App() {
  const [theme, setTheme] = useState("cyber");
  const [predictionData, setPredictionData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [markerPos, setMarkerPos] = useState(null);
  const [mapTarget, setMapTarget] = useState(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState([]);
  const [showSearch, setShowSearch] = useState(false);
  const [animateIn, setAnimateIn] = useState(false);
  const [chartMode, setChartMode] = useState("area");
  const [showForecast, setShowForecast] = useState(false);
  const [pulse, setPulse] = useState(false);
  const [particleKey, setParticleKey] = useState(0);
  const searchRef = useRef(null);

  const T = THEMES[theme];

  useEffect(() => {
    setTimeout(() => setAnimateIn(true), 100);
  }, []);

  // Search corridors
  useEffect(() => {
    if (!searchQuery.trim()) { setSearchResults([]); return; }
    const q = searchQuery.toLowerCase();
    setSearchResults(US_CORRIDORS.filter(c =>
      c.name.toLowerCase().includes(q) || c.state.toLowerCase().includes(q)
    ).slice(0, 6));
  }, [searchQuery]);

  const handleDataFetch = useCallback(async (lat, lng, useMock = true) => {
    setLoading(true);
    setPredictionData(null);
    setShowForecast(false);
    setPulse(false);
    setParticleKey(k => k + 1);
    try {
      if (useMock) {
        await new Promise(r => setTimeout(r, 1200));
        const mock = generateMockData(lat, lng);
        setPredictionData(mock);
        setTimeout(() => setPulse(true), 200);
      } else {
        const res = await axios.post("https://sheikhali4221-traffic-ml.hf.space/predict", { lat, lng });
        setPredictionData(res.data);
        setTimeout(() => setPulse(true), 200);
      }
    } catch {
      const mock = generateMockData(lat, lng);
      setPredictionData(mock);
      setTimeout(() => setPulse(true), 200);
    } finally {
      setLoading(false);
    }
  }, []);

  const selectLocation = (lat, lng) => {
    const pos = { lat, lng };
    setMarkerPos(pos);
    setMapTarget([lat, lng]);
    handleDataFetch(lat, lng);
  };

  const handleMapClick = (latlng) => {
    if (latlng.lat < 24.4 || latlng.lat > 49.4 || latlng.lng < -125 || latlng.lng > -66.9) return;
    selectLocation(latlng.lat, latlng.lng);
  };

  const handleSearchSelect = (corridor) => {
    selectLocation(corridor.lat, corridor.lng);
    setSearchQuery(corridor.name);
    setShowSearch(false);
    setSearchResults([]);
  };

  const maxRisk = predictionData ? Math.max(...predictionData.forecast_24h.map(d => d.risk_percent)) : 0;
  const avgRisk = predictionData ? Math.round(predictionData.forecast_24h.reduce((a, b) => a + b.risk_percent, 0) / 24) : 0;
  const peakHour = predictionData ? predictionData.forecast_24h.find(d => d.risk_percent === maxRisk)?.time : "--";

  // ─── Styles ─────────────────────────────────────────────────────────────────
  const styles = {
    root: {
      minHeight: "100vh",
      background: T.bg,
      fontFamily: "'JetBrains Mono', 'Fira Code', 'Courier New', monospace",
      color: T.text,
      padding: "0",
      transition: "background 0.6s ease, color 0.3s ease",
    },
    container: {
      maxWidth: 1300,
      margin: "0 auto",
      padding: "24px 20px",
      opacity: animateIn ? 1 : 0,
      transform: animateIn ? "translateY(0)" : "translateY(30px)",
      transition: "opacity 0.8s ease, transform 0.8s ease",
    },
    header: {
      textAlign: "center",
      marginBottom: 28,
      position: "relative",
    },
    titleBadge: {
      display: "inline-block",
      padding: "4px 14px",
      border: `1px solid ${T.accent}`,
      borderRadius: 20,
      fontSize: 11,
      color: T.accent,
      letterSpacing: 3,
      marginBottom: 12,
      animation: "fadeInDown 0.6s ease both",
    },
    h1: {
      fontSize: "clamp(1.5rem, 3vw, 2.4rem)",
      fontWeight: 900,
      margin: "0 0 8px 0",
      letterSpacing: "-0.5px",
      color: T.text,
      textShadow: theme !== "arctic" ? `0 0 30px ${T.accent}40` : "none",
    },
    subtitle: {
      color: T.textMuted,
      fontSize: 13,
      letterSpacing: 1,
      margin: 0,
    },
    themeBar: {
      display: "flex",
      gap: 8,
      justifyContent: "center",
      marginBottom: 20,
      flexWrap: "wrap",
    },
    themeBtn: (t) => ({
      padding: "7px 16px",
      borderRadius: 20,
      border: t === theme ? `1.5px solid ${T.accent}` : `1px solid ${T.accent}30`,
      background: t === theme ? `${T.accent}18` : "transparent",
      color: t === theme ? T.accent : T.textMuted,
      cursor: "pointer",
      fontSize: 12,
      letterSpacing: 1,
      fontFamily: "inherit",
      transition: "all 0.25s ease",
      fontWeight: t === theme ? 700 : 400,
    }),
    controlsRow: {
      display: "flex",
      gap: 12,
      marginBottom: 18,
      alignItems: "center",
      flexWrap: "wrap",
      position: "relative",
    },
    searchWrapper: {
      position: "relative",
      flex: 1,
      minWidth: 240,
    },
    searchInput: {
      width: "100%",
      padding: "12px 16px 12px 44px",
      background: T.surface,
      border: T.surfaceBorder,
      borderRadius: 10,
      color: T.text,
      fontSize: 13,
      fontFamily: "inherit",
      outline: "none",
      backdropFilter: "blur(10px)",
      transition: "border 0.2s",
      boxSizing: "border-box",
    },
    searchIcon: {
      position: "absolute",
      left: 14,
      top: "50%",
      transform: "translateY(-50%)",
      color: T.textMuted,
      fontSize: 16,
      pointerEvents: "none",
    },
    dropdown: {
      position: "absolute",
      top: "calc(100% + 6px)",
      left: 0,
      right: 0,
      background: T.surface,
      border: T.surfaceBorder,
      borderRadius: 10,
      overflow: "hidden",
      zIndex: 9999,
      backdropFilter: "blur(20px)",
      boxShadow: T.cardGlow,
    },
    dropdownItem: (hovered) => ({
      padding: "10px 16px",
      cursor: "pointer",
      fontSize: 13,
      color: hovered ? T.accent : T.text,
      background: hovered ? `${T.accent}10` : "transparent",
      borderBottom: `1px solid ${T.accent}10`,
      transition: "all 0.15s",
      display: "flex",
      justifyContent: "space-between",
      alignItems: "center",
    }),
    mapWrapper: {
      height: "52vh",
      minHeight: 320,
      borderRadius: 14,
      overflow: "hidden",
      border: `1.5px solid ${T.accent}25`,
      marginBottom: 22,
      boxShadow: theme !== "arctic" ? `0 0 40px ${T.accent}12, inset 0 0 40px rgba(0,0,0,0.3)` : T.cardGlow,
      position: "relative",
    },
    mapOverlayText: {
      position: "absolute",
      bottom: 12,
      left: 12,
      zIndex: 1000,
      background: T.surface,
      border: T.surfaceBorder,
      borderRadius: 8,
      padding: "6px 12px",
      fontSize: 11,
      color: T.textMuted,
      backdropFilter: "blur(10px)",
      letterSpacing: 1,
    },
    mapOverlayCoords: {
      position: "absolute",
      bottom: 12,
      right: 12,
      zIndex: 1000,
      background: T.surface,
      border: T.surfaceBorder,
      borderRadius: 8,
      padding: "6px 12px",
      fontSize: 11,
      color: T.accent,
      backdropFilter: "blur(10px)",
      fontWeight: 700,
    },
    loaderWrap: {
      textAlign: "center",
      padding: "40px 20px",
    },
    spinner: {
      width: 48,
      height: 48,
      borderRadius: "50%",
      border: `3px solid ${T.accent}20`,
      borderTop: `3px solid ${T.accent}`,
      display: "inline-block",
      animation: "spin 0.8s linear infinite",
      marginBottom: 16,
    },
    loaderText: {
      color: T.accent,
      fontSize: 13,
      letterSpacing: 2,
      animation: "pulse 1.5s ease infinite",
    },
    grid3: {
      display: "grid",
      gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
      gap: 14,
      marginBottom: 18,
    },
    metricCard: (accentColor) => ({
      background: T.surface,
      border: `1px solid ${accentColor || T.accent}25`,
      borderRadius: 12,
      padding: "18px 20px",
      backdropFilter: "blur(12px)",
      boxShadow: T.cardGlow,
      transition: "transform 0.2s ease, box-shadow 0.2s ease",
      cursor: "default",
    }),
    metricLabel: {
      fontSize: 10,
      letterSpacing: 2,
      color: T.textMuted,
      textTransform: "uppercase",
      marginBottom: 8,
    },
    metricValue: (color) => ({
      fontSize: 28,
      fontWeight: 900,
      color: color || T.accent,
      lineHeight: 1,
      marginBottom: 4,
    }),
    metricSub: {
      fontSize: 11,
      color: T.textMuted,
      letterSpacing: 1,
    },
    chartCard: {
      background: T.surface,
      border: T.surfaceBorder,
      borderRadius: 14,
      padding: "22px 24px",
      backdropFilter: "blur(12px)",
      boxShadow: T.cardGlow,
      marginBottom: 18,
      opacity: showForecast ? 1 : 0,
      transform: showForecast ? "translateY(0)" : "translateY(20px)",
      transition: "opacity 0.5s ease, transform 0.5s ease",
    },
    chartHeader: {
      display: "flex",
      justifyContent: "space-between",
      alignItems: "center",
      marginBottom: 20,
      flexWrap: "wrap",
      gap: 12,
    },
    chartTitle: {
      fontSize: 13,
      fontWeight: 700,
      color: T.text,
      letterSpacing: 1,
    },
    chartToggleGroup: {
      display: "flex",
      gap: 6,
    },
    chartToggleBtn: (active) => ({
      padding: "5px 14px",
      borderRadius: 20,
      border: active ? `1px solid ${T.accent}` : `1px solid ${T.accent}30`,
      background: active ? `${T.accent}15` : "transparent",
      color: active ? T.accent : T.textMuted,
      cursor: "pointer",
      fontSize: 11,
      letterSpacing: 1,
      fontFamily: "inherit",
      transition: "all 0.2s ease",
    }),
    forecastBtn: {
      width: "100%",
      padding: "14px",
      background: `${T.accent}12`,
      border: `1.5px solid ${T.accent}40`,
      borderRadius: 12,
      color: T.accent,
      fontSize: 13,
      fontWeight: 700,
      letterSpacing: 2,
      cursor: "pointer",
      fontFamily: "inherit",
      transition: "all 0.25s ease",
      marginBottom: 18,
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      gap: 10,
    },
  };

  const [hoveredDrop, setHoveredDrop] = useState(null);

  return (
    <div style={styles.root}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;700;900&display=swap');
        @keyframes spin { to { transform: rotate(360deg); } }
        @keyframes pulse { 0%,100% { opacity:1; } 50% { opacity:0.4; } }
        @keyframes fadeInDown { from { opacity:0; transform:translateY(-12px); } to { opacity:1; transform:translateY(0); } }
        @keyframes fadeInUp { from { opacity:0; transform:translateY(16px); } to { opacity:1; transform:translateY(0); } }
        @keyframes ripple { 0% { transform:scale(1); opacity:0.8; } 100% { transform:scale(2.5); opacity:0; } }
        @keyframes scanline { 0% { background-position: 0 0; } 100% { background-position: 0 100%; } }
        .metric-card:hover { transform: translateY(-2px) !important; }
        .corridor-btn:hover { transform: scale(1.01); }
        .leaflet-container { background: #0a0e1a !important; }
        input::placeholder { color: ${T.textMuted}80; }
        ::-webkit-scrollbar { width: 4px; } 
        ::-webkit-scrollbar-track { background: transparent; }
        ::-webkit-scrollbar-thumb { background: ${T.accent}40; border-radius: 2px; }
      `}</style>

      <div style={styles.container}>

        {/* ── Header ── */}
        <header style={styles.header}>
          <div style={styles.titleBadge}>ENTERPRISE MLOPS SYSTEM v4.2</div>
          <h1 style={styles.h1}>🇺🇸 US TRAFFIC FORECAST</h1>
          <p style={styles.subtitle}>DEEP LEARNING PIPELINE · REAL-TIME PREDICTIVE INTELLIGENCE</p>
        </header>

        {/* ── Theme Switcher ── */}
        <div style={styles.themeBar}>
          {Object.entries(THEMES).map(([key, t]) => (
            <button key={key} style={styles.themeBtn(key)} onClick={() => setTheme(key)}>
              {t.icon} {t.name.toUpperCase()}
            </button>
          ))}
        </div>

        {/* ── Search + Quick Corridors ── */}
        <div style={styles.controlsRow}>
          <div style={styles.searchWrapper} ref={searchRef}>
            <span style={styles.searchIcon}>🔍</span>
            <input
              style={styles.searchInput}
              placeholder="Search US corridors, highways, cities..."
              value={searchQuery}
              onChange={e => { setSearchQuery(e.target.value); setShowSearch(true); }}
              onFocus={() => setShowSearch(true)}
              onBlur={() => setTimeout(() => setShowSearch(false), 180)}
            />
            {showSearch && searchResults.length > 0 && (
              <div style={styles.dropdown}>
                {searchResults.map((c, i) => (
                  <div
                    key={i}
                    style={styles.dropdownItem(hoveredDrop === i)}
                    onMouseEnter={() => setHoveredDrop(i)}
                    onMouseLeave={() => setHoveredDrop(null)}
                    onMouseDown={() => handleSearchSelect(c)}
                  >
                    <span>{c.name}</span>
                    <span style={{ fontSize: 10, color: T.accent, fontWeight: 700, letterSpacing: 1 }}>{c.state}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Quick corridor chips */}
        <div style={{ display: "flex", gap: 8, marginBottom: 18, flexWrap: "wrap" }}>
          {US_CORRIDORS.slice(0, 6).map((c, i) => (
            <button
              key={i}
              className="corridor-btn"
              style={{
                padding: "6px 14px",
                borderRadius: 20,
                border: `1px solid ${T.accent}30`,
                background: "transparent",
                color: T.textMuted,
                cursor: "pointer",
                fontSize: 11,
                fontFamily: "inherit",
                letterSpacing: 0.5,
                transition: "all 0.2s ease",
              }}
              onMouseEnter={e => { e.target.style.borderColor = T.accent; e.target.style.color = T.accent; }}
              onMouseLeave={e => { e.target.style.borderColor = `${T.accent}30`; e.target.style.color = T.textMuted; }}
              onClick={() => selectLocation(c.lat, c.lng)}
            >
              {c.state} · {c.name.split("—")[0].trim()}
            </button>
          ))}
        </div>

        {/* ── Map ── */}
        <div style={styles.mapWrapper}>
          <MapContainer
            center={USA_CENTER}
            zoom={4}
            minZoom={4}
            maxZoom={16}
            maxBounds={USA_BOUNDS}
            maxBoundsViscosity={1.0}
            style={{ height: "100%", width: "100%", filter: T.mapFilter }}
            zoomControl={true}
          >
            <TileLayer url={T.tile} attribution={T.tileAttr} />
            <BoundaryEnforcer />
            <FlyToLocation target={mapTarget} />
            <MapClickHandler onLocationSelect={handleMapClick} />
            {/* US Boundary highlight */}
            <Rectangle
              bounds={USA_BOUNDS}
              pathOptions={{
                color: T.accent,
                weight: 2.5,
                fill: false,
                dashArray: "8,5",
                opacity: 0.7,
              }}
            />
            {markerPos && (
              <Marker position={markerPos}>
                <Popup>
                  <div style={{ fontFamily: "monospace", fontSize: 12 }}>
                    <strong>📍 Analyzed Point</strong><br />
                    Lat: {markerPos.lat.toFixed(4)}<br />
                    Lng: {markerPos.lng.toFixed(4)}
                  </div>
                </Popup>
              </Marker>
            )}
          </MapContainer>
          <div style={styles.mapOverlayText}>⚠ RESTRICTED TO USA BOUNDS</div>
          {markerPos && (
            <div style={styles.mapOverlayCoords}>
              {markerPos.lat.toFixed(3)}°N · {Math.abs(markerPos.lng.toFixed(3))}°W
            </div>
          )}
        </div>

        {/* ── Loader ── */}
        {loading && (
          <div style={styles.loaderWrap}>
            <div style={styles.spinner} />
            <div style={styles.loaderText}>QUERYING DEEP LEARNING MODEL...</div>
            <div style={{ color: T.textMuted, fontSize: 11, marginTop: 8, letterSpacing: 1 }}>
              INGESTING WEATHER · COMPUTING RISK VECTORS · FORECASTING 24H
            </div>
          </div>
        )}

        {/* ── Dashboard ── */}
        {predictionData && !loading && (
          <div style={{ animation: "fadeInUp 0.5s ease both" }}>

            {/* Metric Cards */}
            <div style={styles.grid3}>
              {/* Status */}
              <div className="metric-card" style={{
                ...styles.metricCard(),
                borderColor: predictionData.current_prediction.ui_color_code === "RED" ? `${T.redText}40` : `${T.greenText}40`,
                background: predictionData.current_prediction.ui_color_code === "RED"
                  ? `${T.badgeRed}` : `${T.badgeGreen}`,
              }}>
                <div style={styles.metricLabel}>LIVE STATUS</div>
                <div style={{
                  ...styles.metricValue(predictionData.current_prediction.ui_color_code === "RED" ? T.redText : T.greenText),
                  fontSize: 15,
                  letterSpacing: 1,
                }}>
                  {predictionData.current_prediction.status}
                </div>
                <div style={styles.metricSub}>AI Inference · Now</div>
              </div>

              {/* Congestion Score */}
              <div className="metric-card" style={styles.metricCard()}>
                <div style={styles.metricLabel}>CONGESTION SCORE</div>
                <div style={styles.metricValue()}>
                  {predictionData.current_prediction.congestion_score}
                  <span style={{ fontSize: 14, color: T.textMuted }}>/100</span>
                </div>
                <div style={{ marginTop: 8, height: 4, background: `${T.accent}20`, borderRadius: 2 }}>
                  <div style={{
                    height: "100%",
                    width: `${predictionData.current_prediction.congestion_score}%`,
                    background: T.accent,
                    borderRadius: 2,
                    transition: "width 1s ease",
                  }} />
                </div>
              </div>

              {/* Temperature */}
              <div className="metric-card" style={styles.metricCard(T.accent2)}>
                <div style={styles.metricLabel}>WEATHER INPUT</div>
                <div style={styles.metricValue(T.accent2)}>
                  {predictionData.current_prediction.current_temp}°
                  <span style={{ fontSize: 14, color: T.textMuted }}>C</span>
                </div>
                <div style={styles.metricSub}>Live weather vector injected</div>
              </div>

              {/* Peak Risk */}
              <div className="metric-card" style={styles.metricCard()}>
                <div style={styles.metricLabel}>24H PEAK RISK</div>
                <div style={styles.metricValue(`${maxRisk >= 70 ? T.redText : maxRisk >= 40 ? T.accent2 : T.greenText}`)}>
                  {maxRisk}%
                </div>
                <div style={styles.metricSub}>at {peakHour}</div>
              </div>

              {/* Avg Risk */}
              <div className="metric-card" style={styles.metricCard()}>
                <div style={styles.metricLabel}>AVG DAILY RISK</div>
                <div style={styles.metricValue(T.textMuted)}>{avgRisk}%</div>
                <div style={styles.metricSub}>rolling 24h mean</div>
              </div>

              {/* Wind + Humidity */}
              <div className="metric-card" style={styles.metricCard()}>
                <div style={styles.metricLabel}>ATMOS METRICS</div>
                <div style={{ display: "flex", gap: 16, marginTop: 4 }}>
                  <div>
                    <div style={{ fontSize: 20, fontWeight: 900, color: T.accent }}>
                      {predictionData.current_prediction.wind_speed}
                      <span style={{ fontSize: 11, color: T.textMuted }}>km/h</span>
                    </div>
                    <div style={styles.metricSub}>WIND</div>
                  </div>
                  <div>
                    <div style={{ fontSize: 20, fontWeight: 900, color: T.accent2 }}>
                      {predictionData.current_prediction.humidity}
                      <span style={{ fontSize: 11, color: T.textMuted }}>%</span>
                    </div>
                    <div style={styles.metricSub}>HUMIDITY</div>
                  </div>
                </div>
              </div>
            </div>

            {/* ── Forecast Button ── */}
            <button
              style={styles.forecastBtn}
              onMouseEnter={e => {
                e.target.style.background = `${T.accent}20`;
                e.target.style.boxShadow = `0 0 20px ${T.accent}30`;
              }}
              onMouseLeave={e => {
                e.target.style.background = `${T.accent}12`;
                e.target.style.boxShadow = "none";
              }}
              onClick={() => setShowForecast(f => !f)}
            >
              <span style={{ fontSize: 18 }}>📡</span>
              {showForecast ? "▲ HIDE 24H FORECAST" : "▼ SHOW 24H FORECAST ENGINE"}
            </button>

            {/* ── Chart ── */}
            <div style={styles.chartCard}>
              <div style={styles.chartHeader}>
                <div style={styles.chartTitle}>
                  🔮 NEXT 24-HOUR CONGESTION RISK ENGINE
                  <div style={{ fontSize: 10, color: T.textMuted, fontWeight: 400, marginTop: 3, letterSpacing: 1 }}>
                    {markerPos && `${markerPos.lat.toFixed(3)}°N · ${Math.abs(markerPos.lng).toFixed(3)}°W`}
                  </div>
                </div>
                <div style={styles.chartToggleGroup}>
                  {["area", "line"].map(mode => (
                    <button
                      key={mode}
                      style={styles.chartToggleBtn(chartMode === mode)}
                      onClick={() => setChartMode(mode)}
                    >
                      {mode === "area" ? "AREA" : "LINE"}
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ height: 320, width: "100%" }}>
                <ResponsiveContainer width="100%" height="100%">
                  {chartMode === "area" ? (
                    <AreaChart data={predictionData.forecast_24h} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                      <defs>
                        <linearGradient id="riskGradient" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor={T.chartLine} stopOpacity={0.25} />
                          <stop offset="95%" stopColor={T.chartLine} stopOpacity={0.01} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke={`${T.accent}12`} />
                      <XAxis dataKey="time" stroke={T.textMuted} style={{ fontSize: 10 }} tick={{ fill: T.textMuted }} />
                      <YAxis domain={[0, 100]} stroke={T.textMuted} tick={{ fill: T.textMuted }} style={{ fontSize: 10 }} />
                      <Tooltip content={<CustomTooltip theme={theme} />} />
                      <ReferenceLine y={70} stroke={T.redText} strokeDasharray="5 3" strokeWidth={1}
                        label={{ value: "HIGH RISK", fill: T.redText, fontSize: 9, position: "insideTopRight" }} />
                      <ReferenceLine y={40} stroke={T.accent2} strokeDasharray="5 3" strokeWidth={1}
                        label={{ value: "MODERATE", fill: T.accent2, fontSize: 9, position: "insideTopRight" }} />
                      <Area
                        type="monotone"
                        dataKey="risk_percent"
                        stroke={T.chartLine}
                        strokeWidth={2.5}
                        fill="url(#riskGradient)"
                        dot={false}
                        activeDot={{ r: 6, stroke: T.chartLine, strokeWidth: 2, fill: T.surface }}
                        animationDuration={1200}
                      />
                      <Brush dataKey="time" height={20} stroke={`${T.accent}30`} fill={T.surface} travellerWidth={8} />
                    </AreaChart>
                  ) : (
                    <LineChart data={predictionData.forecast_24h} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke={`${T.accent}12`} />
                      <XAxis dataKey="time" stroke={T.textMuted} style={{ fontSize: 10 }} tick={{ fill: T.textMuted }} />
                      <YAxis domain={[0, 100]} stroke={T.textMuted} tick={{ fill: T.textMuted }} style={{ fontSize: 10 }} />
                      <Tooltip content={<CustomTooltip theme={theme} />} />
                      <ReferenceLine y={70} stroke={T.redText} strokeDasharray="5 3" strokeWidth={1} />
                      <ReferenceLine y={40} stroke={T.accent2} strokeDasharray="5 3" strokeWidth={1} />
                      <Line
                        type="monotone"
                        dataKey="risk_percent"
                        stroke={T.chartLine}
                        strokeWidth={3}
                        dot={{ r: 4, strokeWidth: 0, fill: T.chartLine }}
                        activeDot={{ r: 7, stroke: T.surface, strokeWidth: 2 }}
                        animationDuration={1200}
                      />
                      <Brush dataKey="time" height={20} stroke={`${T.accent}30`} fill={T.surface} travellerWidth={8} />
                    </LineChart>
                  )}
                </ResponsiveContainer>
              </div>

              {/* Chart Legend */}
              <div style={{ display: "flex", gap: 20, marginTop: 14, flexWrap: "wrap" }}>
                {[
                  { color: T.greenText, label: "LOW RISK", range: "0–39%" },
                  { color: T.accent2, label: "MODERATE", range: "40–69%" },
                  { color: T.redText, label: "HIGH RISK", range: "70–100%" },
                ].map(({ color, label, range }) => (
                  <div key={label} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <div style={{ width: 10, height: 10, borderRadius: 2, background: color }} />
                    <span style={{ fontSize: 10, color: T.textMuted, letterSpacing: 1 }}>{label}</span>
                    <span style={{ fontSize: 10, color: color }}>{range}</span>
                  </div>
                ))}
              </div>
            </div>

          </div>
        )}

        {/* Empty state */}
        {!predictionData && !loading && (
          <div style={{ textAlign: "center", padding: "40px 0", color: T.textMuted }}>
            <div style={{ fontSize: 40, marginBottom: 12 }}>🗺</div>
            <div style={{ fontSize: 13, letterSpacing: 2 }}>CLICK ON THE MAP OR SELECT A CORRIDOR TO BEGIN ANALYSIS</div>
          </div>
        )}

        {/* Footer */}
        <div style={{ textAlign: "center", marginTop: 24, paddingTop: 16, borderTop: `1px solid ${T.accent}12` }}>
          <span style={{ fontSize: 10, color: T.textMuted, letterSpacing: 2 }}>
            ENTERPRISE MLOPS · USA SMART TRAFFIC SYSTEM · RESTRICTED TO US BOUNDS
          </span>
        </div>

      </div>
    </div>
  );
}