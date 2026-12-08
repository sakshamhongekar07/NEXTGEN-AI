import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  APIProvider,
  APILoadingStatus,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useApiLoadingStatus,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  AlertTriangle,
  Bookmark,
  Compass,
  ExternalLink,
  Loader2,
  MapPin,
  Navigation,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { fetchMapsConfig, runSingleChatTurn } from '../services/apiClient.ts';
import type { GroundingSource } from '../shared/chatTypes.ts';
import { MarkdownRenderer } from '../components/common/MarkdownRenderer.tsx';
import { NextgenEnergyOrb } from '../components/common/NextgenEnergyOrb.tsx';
import { useApp } from '../contexts/AppContext.tsx';

interface SelectedPlaceInfo {
  id: string;
  name: string;
  address: string;
  location: { lat: number; lng: number };
  rating?: number;
  userRatingCount?: number;
  websiteURI?: string;
  googleMapsURI?: string;
}

interface SavedPlacePin {
  placeId: string;
  label: string;
  lat: number;
  lng: number;
}

type MapsAdvancedMarkerElement = unknown;
type MapsSessionToken = unknown;

interface MapsAutocompleteSuggestion {
  placePrediction?: {
    text: { text: string };
    toPlace: () => {
      fetchFields: (opts: { fields: string[] }) => Promise<void>;
      id?: string;
      displayName?: string;
      formattedAddress?: string;
      location?: { lat: () => number; lng: () => number } | null;
      viewport?: unknown;
      rating?: number;
      userRatingCount?: number;
      websiteURI?: string;
      googleMapsURI?: string;
    };
  };
}

const DEFAULT_CENTER = { lat: 37.7749, lng: -122.4194 };
const SAVED_PINS_STORAGE_KEY = 'nextgen_maps_saved_pins_v1';

function useAdvancedMarkerRefCallback() {
  const [marker, setMarker] = useState<MapsAdvancedMarkerElement | null>(null);
  const refCallback = useCallback((m: MapsAdvancedMarkerElement | null) => {
    setMarker(m);
  }, []);
  return [refCallback, marker] as const;
}

function MapsInnerExplorer({
  center,
  onCenterChange,
  onSavePlace,
  savedPins,
}: {
  center: { lat: number; lng: number };
  onCenterChange: (coords: { lat: number; lng: number }) => void;
  onSavePlace: (place: SelectedPlaceInfo) => void;
  savedPins: SavedPlacePin[];
}) {
  const map = useMap();
  const placesLib = useMapsLibrary('places');
  const loadingStatus = useApiLoadingStatus();

  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<MapsAutocompleteSuggestion[]>([]);
  const [searching, setSearching] = useState(false);
  const [selectedPlace, setSelectedPlace] = useState<SelectedPlaceInfo | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);
  const [markerRef, marker] = useAdvancedMarkerRefCallback();
  const sessionTokenRef = useRef<MapsSessionToken | null>(null);

  useEffect(() => {
    if (
      loadingStatus === APILoadingStatus.AUTH_FAILURE ||
      loadingStatus === APILoadingStatus.FAILED
    ) {
      window.dispatchEvent(
        new CustomEvent('nextgen-maps-quota-error', {
          detail: {
            reason:
              'Google Maps JavaScript API returned an authorization or quota failure.',
          },
        })
      );
    }
  }, [loadingStatus]);

  useEffect(() => {
    if (!placesLib || !query.trim()) {
      setSuggestions([]);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        setSearching(true);
        const { AutocompleteSessionToken, AutocompleteSuggestion } = placesLib;
        if (!sessionTokenRef.current) {
          sessionTokenRef.current = new AutocompleteSessionToken();
        }
        const res = await AutocompleteSuggestion.fetchAutocompleteSuggestions({
          input: query.trim(),
          sessionToken: sessionTokenRef.current,
          locationBias: center,
        });
        if (!cancelled) {
          setSuggestions(res.suggestions);
        }
      } catch (err) {
        if (!cancelled) {
          setSuggestions([]);
          const msg = err instanceof Error ? err.message : '';
          if (/429|quota|overquota/i.test(msg)) {
            window.dispatchEvent(
              new CustomEvent('nextgen-maps-quota-error', { detail: { reason: msg } })
            );
          }
        }
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 240);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [placesLib, query, center]);

  const handleSelectSuggestion = async (suggestion: MapsAutocompleteSuggestion) => {
    if (!placesLib || !suggestion.placePrediction) return;
    try {
      const place = suggestion.placePrediction.toPlace();
      await place.fetchFields({
        fields: [
          'id',
          'displayName',
          'formattedAddress',
          'location',
          'viewport',
          'rating',
          'userRatingCount',
          'websiteURI',
          'googleMapsURI',
        ],
      });

      const loc = place.location;
      if (loc) {
        const nextLoc = { lat: loc.lat(), lng: loc.lng() };
        onCenterChange(nextLoc);
        if (map) {
          if (place.viewport) {
            (map as unknown as { fitBounds: (b: unknown) => void }).fitBounds(place.viewport);
          } else {
            map.panTo(nextLoc);
            map.setZoom(15);
          }
        }
        setSelectedPlace({
          id: place.id || `${nextLoc.lat},${nextLoc.lng}`,
          name: place.displayName || suggestion.placePrediction.text.text,
          address: place.formattedAddress || '',
          location: nextLoc,
          rating: typeof place.rating === 'number' ? place.rating : undefined,
          userRatingCount:
            typeof place.userRatingCount === 'number' ? place.userRatingCount : undefined,
          websiteURI: place.websiteURI || undefined,
          googleMapsURI: place.googleMapsURI || undefined,
        });
        setInfoOpen(true);
      }

      sessionTokenRef.current = null;
      setSuggestions([]);
      setQuery('');
    } catch {
      sessionTokenRef.current = null;
    }
  };

  const centerOnDevice = () => {
    if (!navigator.geolocation || !map) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const loc = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        onCenterChange(loc);
        map.panTo(loc);
        map.setZoom(14);
      },
      () => {},
      { enableHighAccuracy: false, timeout: 4000 }
    );
  };

  return (
    <div className="relative w-full h-full min-h-[420px]">
      {/* Top Floating Search Control */}
      <div className="absolute top-3 left-3 right-3 z-10 flex items-start gap-2 max-w-lg">
        <div className="flex-1 relative">
          <div
            className="flex items-center gap-2 h-11 px-3 rounded-xl border border-[var(--ng-border-strong)] bg-[var(--ng-glass)] backdrop-blur-md"
            style={{ boxShadow: 'var(--ng-shadow-md)' }}
          >
            {searching ? (
              <Loader2 className="w-4 h-4 animate-spin text-[var(--ng-cyan)] shrink-0" />
            ) : (
              <Search className="w-4 h-4 text-[var(--ng-cyan)] shrink-0" />
            )}
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search places, landmarks, or addresses..."
              aria-label="Search Google Places"
              className="flex-1 bg-transparent text-xs sm:text-sm text-[var(--ng-text)] placeholder:text-[var(--ng-text-soft)] focus:outline-none"
            />
          </div>

          {suggestions.length > 0 && (
            <ul
              className="mt-1.5 rounded-xl border border-[var(--ng-border-strong)] bg-[var(--ng-surface)] overflow-hidden divide-y divide-[var(--ng-border)] max-h-60 overflow-y-auto"
              style={{ boxShadow: 'var(--ng-shadow-lg)' }}
            >
              {suggestions.map((s, idx) => (
                <li key={idx}>
                  <button
                    type="button"
                    onClick={() => void handleSelectSuggestion(s)}
                    className="w-full text-left px-3 py-2.5 text-xs text-[var(--ng-text)] hover:bg-[var(--ng-surface-2)] flex items-center gap-2 cursor-pointer"
                  >
                    <MapPin className="w-3.5 h-3.5 text-[var(--ng-cyan)] shrink-0" />
                    <span className="truncate">{s.placePrediction?.text.text}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <button
          type="button"
          onClick={centerOnDevice}
          title="Center on my location"
          aria-label="Center map on current location"
          className="h-11 w-11 rounded-xl border border-[var(--ng-border-strong)] bg-[var(--ng-glass)] backdrop-blur-md hover:bg-[var(--ng-surface-2)] text-[var(--ng-cyan)] flex items-center justify-center cursor-pointer shrink-0"
          style={{ boxShadow: 'var(--ng-shadow-md)' }}
        >
          <Navigation className="w-4 h-4" />
        </button>
      </div>

      <GoogleMap
        mapId="DEMO_MAP_ID"
        defaultCenter={center}
        defaultZoom={12}
        gestureHandling="greedy"
        internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
        onCameraChanged={(ev) => {
          onCenterChange(ev.detail.center);
        }}
        className="w-full h-full min-h-[420px] rounded-2xl overflow-hidden"
      >
        {selectedPlace && (
          <>
            <AdvancedMarker
              ref={markerRef}
              position={selectedPlace.location}
              title={selectedPlace.name}
              onClick={() => setInfoOpen(true)}
            >
              <Pin background="#7C3AED" borderColor="#22D3EE" glyphColor="#FFFFFF" />
            </AdvancedMarker>
            {infoOpen && Boolean(marker) && (
              <InfoWindow
                anchor={marker as never}
                onCloseClick={() => setInfoOpen(false)}
                maxWidth={260}
              >
                <div className="text-slate-900 space-y-1.5 p-0.5">
                  <p className="font-semibold text-sm">{selectedPlace.name}</p>
                  {selectedPlace.address && (
                    <p className="text-xs text-slate-600">{selectedPlace.address}</p>
                  )}
                  {typeof selectedPlace.rating === 'number' && (
                    <p className="text-xs font-medium text-amber-700">
                      Rating: {selectedPlace.rating.toFixed(1)} ({selectedPlace.userRatingCount ?? 0} reviews)
                    </p>
                  )}
                  <div className="flex items-center gap-2 pt-1 flex-wrap">
                    <button
                      type="button"
                      onClick={() => onSavePlace(selectedPlace)}
                      className="px-2 py-1 rounded bg-violet-600 text-white text-[11px] font-medium cursor-pointer"
                    >
                      Save Pin
                    </button>
                    {selectedPlace.googleMapsURI && (
                      <a
                        href={selectedPlace.googleMapsURI}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[11px] text-blue-700 underline"
                      >
                        Open in Maps
                      </a>
                    )}
                  </div>
                </div>
              </InfoWindow>
            )}
          </>
        )}

        {savedPins.map((pin) => (
          <AdvancedMarker
            key={pin.placeId}
            position={{ lat: pin.lat, lng: pin.lng }}
            title={pin.label}
            onClick={() => {
              map?.panTo({ lat: pin.lat, lng: pin.lng });
              map?.setZoom(15);
            }}
          >
            <Pin background="#0891B2" borderColor="#ECFEFF" glyphColor="#FFFFFF" scale={0.9} />
          </AdvancedMarker>
        ))}
      </GoogleMap>
    </div>
  );
}

export function MapsPage() {
  const { models, selectedProvider, selectedModelId } = useApp();
  const activeMapsGroundingModel =
    (selectedProvider === 'gemini' && selectedModelId) ||
    models.find((m) => m.provider === 'gemini' && m.id === 'gemini-4-hydrogen' && m.availability === 'ready')?.id ||
    models.find((m) => m.provider === 'gemini' && m.availability === 'ready')?.id ||
    'gemini-3.1-flash-lite';

  const [mapsKey, setMapsKey] = useState<string>('');
  const [keyLoading, setKeyLoading] = useState<boolean>(true);
  const [center, setCenter] = useState<{ lat: number; lng: number }>(DEFAULT_CENTER);
  const [savedPins, setSavedPins] = useState<SavedPlacePin[]>(() => {
    try {
      const raw = localStorage.getItem(SAVED_PINS_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as SavedPlacePin[]) : [];
    } catch {
      return [];
    }
  });

  // Gemini Google Maps Grounding Assistant
  const [aiQuery, setAiQuery] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiAnswer, setAiAnswer] = useState('');
  const [aiSources, setAiSources] = useState<GroundingSource[]>([]);
  const [aiError, setAiError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void fetchMapsConfig()
      .then((cfg) => {
        if (!cancelled) {
          setMapsKey(cfg.apiKey || '');
        }
      })
      .finally(() => {
        if (!cancelled) setKeyLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const persistPins = (next: SavedPlacePin[]) => {
    setSavedPins(next);
    try {
      localStorage.setItem(SAVED_PINS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  };

  const handleSavePlace = (place: SelectedPlaceInfo) => {
    const entry: SavedPlacePin = {
      placeId: place.id,
      label: place.name,
      lat: place.location.lat,
      lng: place.location.lng,
    };
    persistPins([entry, ...savedPins.filter((p) => p.placeId !== entry.placeId)].slice(0, 20));
  };

  const handleAskGroundedMaps = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiQuery.trim() || aiLoading) return;
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await runSingleChatTurn({
        provider: 'gemini',
        modelId: activeMapsGroundingModel,
        prompt: aiQuery.trim(),
        grounding: {
          googleMaps: true,
          userLocation: { latitude: center.lat, longitude: center.lng },
        },
      });
      setAiAnswer(res.text);
      setAiSources(res.groundingSources ?? []);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Maps Grounding query failed.');
    } finally {
      setAiLoading(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-y-auto lg:overflow-hidden p-3 sm:p-5 gap-4">
      {/* Left: Interactive Google Map Canvas */}
      <div className="lg:flex-1 min-h-[420px] rounded-2xl border border-[var(--ng-border)] bg-[var(--ng-surface)] overflow-hidden relative">
        {keyLoading ? (
          <div className="h-full min-h-[420px] flex items-center justify-center gap-2 text-sm text-[var(--ng-text-muted)]">
            <Loader2 className="w-5 h-5 animate-spin text-[var(--ng-cyan)]" />
            <span>Initializing Google Maps Platform...</span>
          </div>
        ) : !mapsKey ? (
          <div className="h-full min-h-[420px] flex flex-col items-center justify-center p-6 text-center space-y-3">
            <AlertTriangle className="w-9 h-9 text-[var(--ng-warning)]" />
            <h2 className="font-display font-semibold text-base text-[var(--ng-text)]">
              Google Maps Browser Key Required
            </h2>
            <p className="text-xs sm:text-sm text-[var(--ng-text-muted)] max-w-md">
              Set <code className="font-mono">VITE_GOOGLE_MAPS_API_KEY</code> in your AI Studio environment or secrets to display the interactive map canvas. You can still use Gemini Google Maps Grounding on the right.
            </p>
          </div>
        ) : (
          <APIProvider
            apiKey={mapsKey}
            libraries={['places', 'marker']}
            language="en"
            region="US"
          >
            <MapsInnerExplorer
              center={center}
              onCenterChange={setCenter}
              onSavePlace={handleSavePlace}
              savedPins={savedPins}
            />
          </APIProvider>
        )}
      </div>

      {/* Right: Gemini Maps Grounding Place Finder + Saved Pins */}
      <div className="w-full lg:w-[390px] xl:w-[420px] shrink-0 flex flex-col gap-4 lg:overflow-y-auto ng-scrollbar">
        <div className="rounded-2xl ng-card p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Compass className="w-4 h-4 text-[var(--ng-cyan)]" />
              <h2 className="font-display font-semibold text-sm text-[var(--ng-text)]">
                Maps Grounding Assistant
              </h2>
            </div>
            <span className="text-[11px] font-mono text-[var(--ng-cyan)]">{activeMapsGroundingModel}</span>
          </div>
          <p className="text-xs text-[var(--ng-text-muted)] tabular-nums">
            Ask location-aware questions near ({center.lat.toFixed(3)}, {center.lng.toFixed(3)}). Results include live Google Maps citations.
          </p>

          <form onSubmit={(e) => void handleAskGroundedMaps(e)} className="space-y-2">
            <textarea
              rows={2}
              value={aiQuery}
              onChange={(e) => setAiQuery(e.target.value)}
              placeholder="e.g., Quiet specialty coffee shops with fast Wi-Fi near the map center"
              className="w-full rounded-xl border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] p-2.5 text-xs text-[var(--ng-text)] focus:outline-none focus:border-[var(--ng-border-strong)]"
            />
            <button
              type="submit"
              disabled={!aiQuery.trim() || aiLoading}
              className="w-full min-h-[40px] rounded-xl bg-[var(--ng-accent)] hover:bg-[var(--ng-accent-hover)] text-[var(--ng-accent-fg)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {aiLoading ? (
                <>
                  <NextgenEnergyOrb size={22} />
                  <span>Searching Google Maps...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Ask with Maps Grounding</span>
                </>
              )}
            </button>
          </form>

          {aiError && (
            <div className="rounded-xl border border-[var(--ng-danger)]/40 bg-[var(--ng-danger-soft)] p-3 text-xs text-[var(--ng-text)]">
              {aiError}
            </div>
          )}

          {aiAnswer && (
            <div className="rounded-xl border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] p-3 space-y-2.5">
              <MarkdownRenderer content={aiAnswer} />
              {aiSources.length > 0 && (
                <div className="pt-2 border-t border-[var(--ng-border)] space-y-1.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--ng-text-soft)]">
                    Google Maps Sources
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {aiSources.map((src, idx) => (
                      <a
                        key={idx}
                        href={src.uri}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[var(--ng-border)] bg-[var(--ng-surface)] text-[11px] text-[var(--ng-cyan)]"
                      >
                        <MapPin className="w-3 h-3 shrink-0" />
                        <span className="truncate max-w-[200px]">{src.title}</span>
                        <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Saved Pins */}
        <div className="rounded-2xl ng-card p-4 space-y-2.5">
          <div className="flex items-center gap-2">
            <Bookmark className="w-4 h-4 text-[var(--ng-cyan)]" />
            <h3 className="font-display font-semibold text-sm text-[var(--ng-text)] tabular-nums">
              Saved Place Pins ({savedPins.length})
            </h3>
          </div>
          {savedPins.length === 0 ? (
            <p className="text-xs text-[var(--ng-text-soft)]">
              Search a place on the map and click &ldquo;Save Pin&rdquo; inside its info window.
            </p>
          ) : (
            <div className="space-y-1.5">
              {savedPins.map((pin) => (
                <div
                  key={pin.placeId}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] px-3 py-2"
                >
                  <button
                    type="button"
                    onClick={() => setCenter({ lat: pin.lat, lng: pin.lng })}
                    className="text-left min-w-0 flex-1 cursor-pointer"
                  >
                    <p className="text-xs font-medium text-[var(--ng-text)] truncate">
                      {pin.label}
                    </p>
                    <p className="text-[10px] font-mono text-[var(--ng-text-soft)] tabular-nums">
                      {pin.lat.toFixed(4)}, {pin.lng.toFixed(4)}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => persistPins(savedPins.filter((p) => p.placeId !== pin.placeId))}
                    aria-label={`Remove ${pin.label}`}
                    className="p-1.5 rounded-lg text-[var(--ng-text-soft)] hover:text-[var(--ng-danger)] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
