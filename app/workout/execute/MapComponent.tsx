'use client'
import React, { useEffect, useRef, useState } from 'react';
import { MapContainer, TileLayer, Marker, Polyline, useMap, Popup } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';

// Fix for default markers in Leaflet
delete (L.Icon.Default.prototype as unknown as Record<string, unknown>)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon-2x.png',
  iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png',
});

// Custom marker icons
// Fallback current position icon using a simple SVG
const createCurrentPositionIcon = () => {
  try {
    // Try to create the icon with the base64 URL
    const icon = new L.Icon({
      iconUrl: 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMzYiIGhlaWdodD0iMzYiIHZpZXdCb3g9IjAgMCAzNiAzNiIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPGNpcmNsZSBjeD0iMTgiIGN5PSIxOCIgcj0iMTIiIGZpbGw9IiNlZjQ0NDQiLz4KPGNpcmNsZSBjeD0iMTgiIGN5PSIxOCIgcj0iMTgiIGZpbGw9Im5vbmUiIHN0cm9rZT0iI2VmNDQ0NCIgc3Ryb2tlLXdpZHRoPSIyIiBvcGFjaXR5PSIwLjMiLz4KPC9zdmc+',
      iconSize: [36, 36],
      iconAnchor: [18, 18],
      popupAnchor: [0, -18],
    });
    console.log('Current position icon created successfully with base64 SVG');
    return icon;
  } catch (error) {
    console.warn('Failed to create base64 SVG icon, falling back to div icon:', error);
    // Fallback to a simple div icon if base64 fails
    const fallbackIcon = L.divIcon({
      className: 'current-position-marker',
      html: '<div style="width: 24px; height: 24px; background-color: #ef4444; border: 3px solid #ef4444; border-radius: 50%; box-shadow: 0 0 0 3px rgba(239, 68, 68, 0.3);"></div>',
      iconSize: [24, 24],
      iconAnchor: [12, 12],
    });
    console.log('Fallback div icon created successfully');
    return fallbackIcon;
  }
};

// Alternative: Use a simple colored circle as fallback
const createSimpleCurrentPositionIcon = () => {
  return L.divIcon({
    className: 'simple-current-position-marker',
    html: `
      <div style="
        width: 20px; 
        height: 20px; 
        background-color: #ef4444; 
        border: 2px solid white; 
        border-radius: 50%; 
        box-shadow: 0 2px 4px rgba(0,0,0,0.3);
        position: relative;
      ">
        <div style="
          position: absolute;
          top: -2px;
          left: -2px;
          width: 24px;
          height: 24px;
          border: 2px solid #ef4444;
          border-radius: 50%;
          opacity: 0.3;
        "></div>
      </div>
    `,
    iconSize: [24, 24],
    iconAnchor: [12, 12],
  });
};

const currentPositionIcon = createCurrentPositionIcon();

const startPositionIcon = new L.Icon({
  iconUrl: 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMjQiIGhlaWdodD0iMjQiIHZpZXdCb3g9IjAgMCAyNCAyNCIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPHBhdGggZD0iTTEyIDJDNi40OCAyIDIgNi40OCAyIDEyQzIgMTcuNTIgNi40OCAyMiAxMiAyMkMxNy41MiAyMiAyMiAxNy41MiAyMiAxMkMyMiA2LjQ4IDE3LjUyIDIgMTIgMloiIGZpbGw9IiMxMGJ5ODEiLz4KPHBhdGggZD0iTTEyIDZDNi40OCA2IDIgMTAuNDggMiAxNkMyIDE4LjQ4IDMuNTIgMjAgNiAyMEgxOEMyMC40OCAyMCAyMiAxOC40OCAyMiAxNkMyMiAxMC40OCAxNy41MiA2IDEyIDZaIiBmaWxsPSJ3aGl0ZSIvPgo8L3N2Zz4K',
  iconSize: [24, 24],
  iconAnchor: [12, 12],
  popupAnchor: [0, -12],
});

interface MapComponentProps {
  gpsTrack: Array<{lat: number, lng: number, timestamp: number}>;
  position: GeolocationPosition | null;
  coveredKm: number;
  stepCoveredKm: number;
  stepRemainingKm: number;
  currentStepPace: number | null;
  livePace: number | null;
  currentTargetPace: number | undefined;
  remainingSec: number | null;
  totalElapsedTime: number;
  stepElapsedTime: number;
  running: boolean;
  paused: boolean;
  geoSupported: boolean;
  geoError: string | null;
  units: string;
  onStartWorkout: () => void;
  onPauseWorkout: () => void;
  onResumeWorkout: () => void;
  onRestartStep: () => void;
  onStopWorkout: () => void;
  onPreviousStep: () => void;
  onNextStep: () => void;
}

// Map updater component
function MapUpdater({ gpsTrack, position }: { gpsTrack: Array<{lat: number, lng: number, timestamp: number}>, position: GeolocationPosition | null }) {
  const map = useMap();
  const hasInitialized = useRef(false);

  useEffect(() => {
    // Only auto-center on first load or when starting a new workout
    if (!hasInitialized.current) {
      if (position) {
        // Initial centering on user's current position
        map.setView([position.coords.latitude, position.coords.longitude], 16, {
          animate: true,
          duration: 1
        });
        
        // If we have a GPS track, fit bounds to include both track and current position
        if (gpsTrack.length > 0) {
          const bounds = L.latLngBounds(gpsTrack.map(point => [point.lat, point.lng]));
          bounds.extend([position.coords.latitude, position.coords.longitude]);
          map.fitBounds(bounds, { padding: [20, 20], animate: true, duration: 1 });
        }
      } else if (gpsTrack.length > 0) {
        // Fallback to GPS track bounds if no current position
        const bounds = L.latLngBounds(gpsTrack.map(point => [point.lat, point.lng]));
        map.fitBounds(bounds, { padding: [20, 20], animate: true, duration: 1 });
      }
      hasInitialized.current = true;
    }
  }, [gpsTrack, position, map]);

  return null;
}

// Center on user component
function CenterOnUser({ position }: { position: GeolocationPosition | null }) {
  const map = useMap();

  useEffect(() => {
    if (!position) return;

    // Create a custom control
    const centerControl = L.Control.extend({
      options: {
        position: 'bottomright'
      },

      onAdd: function() {
        const container = L.DomUtil.create('div', 'leaflet-bar leaflet-control');
        
        const button = L.DomUtil.create('a', 'leaflet-control-zoom-in', container);
        button.innerHTML = `
          <svg width="20" height="20" fill="currentColor" viewBox="0 0 24 24">
            <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5s1.12-2.5 2.5-2.5 2.5 1.12 2.5 2.5-1.12 2.5-2.5 2.5z"/>
          </svg>
        `;
        button.title = 'Center on my location';
        button.style.cssText = `
          width: 30px;
          height: 30px;
          line-height: 30px;
          text-align: center;
          background: white;
          color: #333;
          border-radius: 4px;
          text-decoration: none;
          display: block;
        `;

        button.onclick = function(e) {
          e.preventDefault();
          map.setView([position.coords.latitude, position.coords.longitude], 16, {
            animate: true,
            duration: 1
          });
        };

        return container;
      }
    });

    const control = new centerControl();
    control.addTo(map);

    // Cleanup function
    return () => {
      if (map && control) {
        control.remove();
      }
    };
  }, [map, position]);

  return null;
}

// Utility functions
const fmtMinSec = (s: number) => {
  if (!isFinite(s) || s < 0) return "0:00";
  const m = Math.floor(s / 60);
  const ss = Math.round(s % 60);
  return `${m}:${ss.toString().padStart(2, '0')}`;
};

const displayDistance = (km: number, units: string) => {
  const rounded = Math.round(km * 100) / 100;
  return units === "km" ? `${rounded} km` : `${Math.round(rounded * 0.621371 * 100) / 100} mi`;
};

const formatPace = (kmPerSec: number | null, units: string) => {
  if (!kmPerSec || kmPerSec <= 0) return "-:--/km";
  const secPerKm = 1 / kmPerSec;
  const minPerKm = secPerKm / 60;
  const min = Math.floor(minPerKm);
  const sec = Math.round((minPerKm - min) * 60);
  const paceStr = `${min}:${sec.toString().padStart(2, '0')}`;
  return units === "km" ? `${paceStr}/km` : `${fmtMinSec(secPerKm / 0.621371)}/mi`;
};

const formatPaceWithUnits = (secPerKm: number | undefined, units: string) => {
  if (!secPerKm) return "-:--";
  const paceStr = fmtMinSec(secPerKm);
  return units === "km" ? `${paceStr}/km` : `${fmtMinSec(secPerKm / 0.621371)}/mi`;
};

export default function MapComponent({
  gpsTrack,
  position,
  coveredKm,
  stepCoveredKm,
  stepRemainingKm,
  currentStepPace,
  livePace,
  currentTargetPace,
  remainingSec,
  totalElapsedTime,
  stepElapsedTime,
  running,
  paused,
  geoSupported,
  geoError,
  units,
  onStartWorkout,
  onPauseWorkout,
  onResumeWorkout,
  onRestartStep,
  onStopWorkout,
  onPreviousStep,
  onNextStep
}: MapComponentProps) {
  const defaultCenter = [40.7128, -74.0060]; // New York City as fallback
  const [panelLocked, setPanelLocked] = useState(false);

  // Debug logging for position changes
  useEffect(() => {
    if (position) {
      console.log('Position updated:', {
        lat: position.coords.latitude,
        lng: position.coords.longitude,
        accuracy: position.coords.accuracy,
        timestamp: new Date(position.timestamp).toISOString()
      });
      
      // Validate position coordinates
      if (isNaN(position.coords.latitude) || isNaN(position.coords.longitude)) {
        console.error('Invalid position coordinates:', position.coords);
      } else {
        console.log('Position coordinates are valid');
      }
      
      console.log('Current position icon:', currentPositionIcon);
    } else {
      console.log('No position data available');
    }
  }, [position]);

  const getMapCenter = () => {
    // Always prioritize user's current position if available
    if (position) {
      return [position.coords.latitude, position.coords.longitude];
    }
    
    // Fallback to last GPS track point if available
    if (gpsTrack.length > 0) {
      const lastPoint = gpsTrack[gpsTrack.length - 1];
      return [lastPoint.lat, lastPoint.lng];
    }
    
    // Final fallback to default center
    return defaultCenter;
  };

  return (
    <div className="space-y-4">
      {/* Stats Overlay - Moved to top outside map */}
      <div className="bg-emerald-600 text-white rounded-2xl p-3 shadow-lg">
        <div className="grid grid-cols-4 gap-2 text-center">
          <div>
            <div className="text-lg tabular-nums font-bold">
              {remainingSec !== null ? fmtMinSec(remainingSec) : displayDistance(stepRemainingKm, units)}
            </div>
            <div className="text-xs text-emerald-100">
              {remainingSec !== null ? "Time Left" : "Remaining"}
            </div>
          </div>
          
          <div>
            <div className="text-lg tabular-nums font-bold">{displayDistance(coveredKm, units)}</div>
            <div className="text-xs text-emerald-100">Total</div>
          </div>
          
          <div>
            <div className="text-lg tabular-nums font-bold">{displayDistance(stepCoveredKm, units)}</div>
            <div className="text-xs text-emerald-100">Step</div>
          </div>

          <div>
            <div className="text-lg tabular-nums font-bold">
              {running ? fmtMinSec(totalElapsedTime) : '0:00'}
            </div>
            <div className="text-xs text-emerald-100">Total Time</div>
          </div>

          <div>
            <div className="text-lg tabular-nums font-bold">
              {livePace ? formatPace(livePace, units) : '-:--'}
            </div>
            <div className="text-xs text-emerald-100">Live</div>
          </div>

          <div>
            <div className="text-lg tabular-nums font-bold">
              {currentStepPace ? formatPace(currentStepPace, units) : '-:--'}
            </div>
            <div className="text-xs text-emerald-100">Pace</div>
          </div>

          <div>
            <div className="text-lg tabular-nums font-bold">
              {currentTargetPace ? formatPaceWithUnits(currentTargetPace, units) : '-:--'}
            </div>
            <div className="text-xs text-emerald-100">Target</div>
          </div>

          <div>
            <div className="text-lg tabular-nums font-bold">
              {running && stepElapsedTime > 0 ? fmtMinSec(stepElapsedTime) : '0:00'}
            </div>
            <div className="text-xs text-emerald-100">Step Time</div>
          </div>
        </div>
      </div>

      {/* Map Container */}
      <div className="relative h-96 bg-gray-800 rounded-3xl overflow-hidden">
        <MapContainer
          center={getMapCenter() as [number, number]}
          zoom={16}
          className="h-full w-full"
          zoomControl={false}
          attributionControl={false}
        >
          <TileLayer
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          />

          {gpsTrack.length > 1 && (
            <Polyline
              positions={gpsTrack.map(point => [point.lat, point.lng])}
              color="#10b981"
              weight={6}
              opacity={0.9}
              smoothFactor={1}
            />
          )}

          {gpsTrack.length > 0 && (
            <Marker position={[gpsTrack[0].lat, gpsTrack[0].lng]} icon={startPositionIcon}>
              <Popup>
                <div className="text-center">
                  <div className="font-bold text-green-600">Start</div>
                  <div className="text-sm text-gray-600">
                    {new Date(gpsTrack[0].timestamp).toLocaleTimeString()}
                  </div>
                </div>
              </Popup>
            </Marker>
          )}

          {position && 
           !isNaN(position.coords.latitude) && 
           !isNaN(position.coords.longitude) && 
           position.coords.latitude !== 0 && 
           position.coords.longitude !== 0 && (
            <Marker 
              position={[position.coords.latitude, position.coords.longitude]} 
              icon={createSimpleCurrentPositionIcon()}
              key={`current-${position.coords.latitude}-${position.coords.longitude}`}
              eventHandlers={{
                add: (e) => {
                  console.log('Current position marker added to map:', e);
                },
                error: (e) => {
                  console.error('Error with current position marker:', e);
                }
              }}
            >
              <Popup>
                <div className="text-center">
                  <div className="font-bold text-red-600">Current Position</div>
                  <div className="text-sm text-gray-600">
                    Accuracy: {Math.round(position.coords.accuracy)}m
                  </div>
                </div>
              </Popup>
            </Marker>
          )}

          <MapUpdater gpsTrack={gpsTrack} position={position} />
          <CenterOnUser position={position} />
        </MapContainer>

        {/* GPS Status - Keep inside map */}
        {!geoSupported && (
          <div className="absolute top-4 right-4 bg-amber-500 text-white px-3 py-2 rounded-2xl text-sm font-medium">
            GPS Not Supported
          </div>
        )}
        
        {geoError && (
          <div className="absolute top-16 right-4 bg-red-500 text-white px-3 py-2 rounded-2xl text-sm font-medium max-w-xs">
            GPS Error: {geoError}
          </div>
        )}

        {/* Track Info - Keep inside map */}
        {gpsTrack.length > 0 && (
          <div className="absolute top-4 left-4 bg-black/50 backdrop-blur-sm text-white px-3 py-2 rounded-2xl text-sm">
            <div className="flex items-center gap-2">
              <div className="w-2 h-2 bg-green-400 rounded-full animate-pulse"></div>
              Track: {gpsTrack.length} points
            </div>
          </div>
        )}
        
        {/* GPS Active Indicator */}
        {position && 
         !isNaN(position.coords.latitude) && 
         !isNaN(position.coords.longitude) && 
         position.coords.latitude !== 0 && 
         position.coords.longitude !== 0 ? (
          <div className="absolute bottom-4 left-4 bg-green-600 text-white px-3 py-2 rounded-2xl text-sm font-medium">
            <div className="flex items-center gap-2">
              <div className="w-2 h-2 bg-white rounded-full animate-pulse"></div>
              GPS Active
            </div>
            <div className="text-xs text-green-100 mt-1">
              ±{Math.round(position.coords.accuracy)}m accuracy
            </div>
          </div>
        ) : position ? (
          <div className="absolute bottom-4 left-4 bg-amber-500 text-white px-3 py-2 rounded-2xl text-sm font-medium">
            <div className="flex items-center gap-2">
              <div className="w-2 h-2 bg-white rounded-full animate-pulse"></div>
              GPS Data Invalid
            </div>
            <div className="text-xs text-amber-100 mt-1">
              Waiting for valid coordinates
            </div>
          </div>
        ) : null}
      </div>

      {/* Control Panel - Moved to bottom outside map */}
      <div className="bg-emerald-600 rounded-3xl p-6 shadow-lg">
        <div className="flex flex-wrap items-center justify-center gap-4 mb-4">
          {!running ? (
            <button
              onClick={onStartWorkout}
              disabled={panelLocked}
              className="flex items-center justify-center w-16 h-16 rounded-2xl bg-white text-emerald-600 shadow-lg hover:bg-emerald-50 hover:shadow-xl transition-all transform hover:scale-105 disabled:opacity-50 disabled:cursor-not-allowed"
              title="Start Workout"
            >
              <svg className="w-8 h-8" fill="currentColor" viewBox="0 0 24 24">
                <path d="M8 5v14l11-7z"/>
              </svg>
            </button>
          ) : (
            <>
              <button onClick={onPreviousStep} disabled={panelLocked} className="flex items-center justify-center w-12 h-12 rounded-2xl bg-white/20 text-white hover:bg-white/30 transition-all shadow-sm hover:shadow-md backdrop-blur-sm disabled:opacity-50 disabled:cursor-not-allowed" title="Previous Step">
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                </svg>
              </button>
              
              {paused ? (
                <button onClick={onResumeWorkout} disabled={panelLocked} className="flex items-center justify-center w-16 h-16 rounded-2xl bg-white text-emerald-600 shadow-lg hover:bg-emerald-50 hover:shadow-xl transition-all transform hover:scale-105 disabled:opacity-50 disabled:cursor-not-allowed" title="Resume Workout">
                  <svg className="w-8 h-8" fill="currentColor" viewBox="0 0 24 24">
                    <path d="M8 5v14l11-7z"/>
                  </svg>
                </button>
              ) : (
                <button onClick={onPauseWorkout} disabled={panelLocked} className="flex items-center justify-center w-16 h-16 rounded-2xl bg-white text-emerald-600 shadow-lg hover:bg-emerald-50 hover:shadow-xl transition-all transform hover:scale-105 disabled:opacity-50 disabled:cursor-not-allowed" title="Pause Workout">
                  <svg className="w-6 h-6" fill="currentColor" viewBox="0 0 24 24">
                    <path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/>
                  </svg>
                </button>
              )}
              
              <button onClick={onNextStep} disabled={panelLocked} className="flex items-center justify-center w-12 h-12 rounded-2xl bg-white/20 text-white hover:bg-white/30 transition-all shadow-sm hover:shadow-md backdrop-blur-sm disabled:opacity-50 disabled:cursor-not-allowed" title="Next Step">
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                </svg>
              </button>
            </>
          )}
        </div>
        
        {running && (
          <div className="flex flex-wrap items-center justify-center gap-4 pt-4 border-t border-white/20">
            <button onClick={onRestartStep} disabled={panelLocked} className="flex items-center justify-center w-16 h-16 rounded-2xl bg-amber-500 text-white shadow-lg hover:bg-amber-600 hover:shadow-xl transition-all transform hover:scale-105 disabled:opacity-50 disabled:cursor-not-allowed" title="Restart Step">
              <svg className="w-8 h-8" fill="currentColor" viewBox="0 0 24 24">
                <path d="M12 5V1L7 6l5 5V7c3.31 0 6 2.69 6 6s-2.69 6-6 6-6-2.69-6-6H4c0 4.42 3.58 8 8 8s8-3.58 8-8-3.58-8-8-8z"/>
              </svg>
            </button>
            
            <button 
              onClick={() => setPanelLocked(!panelLocked)} 
              className={`flex items-center justify-center w-16 h-16 rounded-2xl shadow-lg hover:shadow-xl transition-all transform hover:scale-105 ${
                panelLocked 
                  ? 'bg-yellow-500 text-white hover:bg-yellow-600' 
                  : 'bg-gray-500 text-white hover:bg-gray-600'
              }`} 
              title={panelLocked ? "Unlock Panel" : "Lock Panel"}
            >
              <svg className="w-8 h-8" fill="currentColor" viewBox="0 0 24 24">
                {panelLocked ? (
                  <path d="M12 17c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm6-9h-1V6c0-2.76-2.24-5-5-5S7 3.24 7 6v2H6c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V10c0-1.1-.9-2-2-2zM9 6c0-1.66 1.34-3 3-3s3 1.34 3 3v2H9V6z"/>
                ) : (
                  <path d="M18 8h-1V6c0-2.76-2.24-5-5-5S7 3.24 7 6v2H6c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V10c0-1.1-.9-2-2-2zM9 6c0-1.66 1.34-3 3-3s3 1.34 3 3v2H9V6z"/>
                )}
              </svg>
            </button>
            
            <button onClick={onStopWorkout} disabled={panelLocked} className="flex items-center justify-center w-16 h-16 rounded-2xl bg-red-500 text-white shadow-lg hover:bg-red-600 hover:shadow-xl transition-all transform hover:scale-105 disabled:opacity-50 disabled:cursor-not-allowed" title="Stop Workout">
              <svg className="w-8 h-8" fill="currentColor" viewBox="0 0 24 24">
                <path d="M6 6h12v12H6z"/>
              </svg>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
