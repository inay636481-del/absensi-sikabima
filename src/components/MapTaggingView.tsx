import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import {
  CheckCircle2,
  Crosshair,
  Edit3,
  Lock,
  MapPin,
  MousePointerClick,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  AttendanceMethod,
  AttendanceRecord,
  Employee,
  MapLocation,
  UserRole,
} from '../types/attendance';
import {
  formatDistance,
  GeoFix,
  getCurrentGPSPosition,
  haversineDistanceMeters,
} from '../lib/geo';

interface MapTaggingViewProps {
  currentUserEmail: string;
  currentUserName: string;
  effectiveRole: UserRole;
  employees: Employee[];
  attendance: AttendanceRecord[];
  mapLocations: MapLocation[];
  defaultRadiusMeters: number;
  onSaveLocation: (loc: MapLocation) => void;
  onDeleteLocation: (loc: MapLocation) => void;
  onClearAllLocations?: () => void;
  onClockInWithMap: (payload: {
    employee: { nik: string; name: string; email: string; division: string };
    method: AttendanceMethod;
    locationLabel: string;
    lat: number;
    lng: number;
    distanceMeters: number;
    inGeofence: boolean;
    barcodeVerified: boolean;
    note: string;
  }) => Promise<void>;
}

export function MapTaggingView({
  currentUserEmail,
  currentUserName,
  effectiveRole,
  employees,
  attendance,
  mapLocations,
  defaultRadiusMeters,
  onSaveLocation,
  onDeleteLocation,
  onClearAllLocations,
  onClockInWithMap,
}: MapTaggingViewProps) {
  const mapElRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const pickModeRef = useRef<boolean>(false);

  const [gpsFix, setGpsFix] = useState<GeoFix | null>(null);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [selectedLocId, setSelectedLocId] = useState<string>(mapLocations[0]?.id || '');
  const [tagNote, setTagNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Admin form for add/edit branch office geotag
  const [editingLoc, setEditingLoc] = useState<Partial<MapLocation> | null>(null);
  const [locFormError, setLocFormError] = useState<string | null>(null);
  const [mapPickMode, setMapPickMode] = useState(false);

  useEffect(() => {
    pickModeRef.current = mapPickMode;
  }, [mapPickMode]);

  const activeLocations = useMemo(() => mapLocations.filter((l) => l.active), [mapLocations]);

  const selfEmp = useMemo(() => {
    return (
      employees.find((e) => e.email.toLowerCase() === currentUserEmail.toLowerCase()) || {
        nik: 'SKB-USR-001',
        name: currentUserName,
        email: currentUserEmail,
        division: 'Operasional',
        branch: mapLocations[0]?.name || '',
      }
    );
  }, [employees, currentUserEmail, currentUserName, mapLocations]);

  // Default selected branch to employee's assigned branch if present
  useEffect(() => {
    if (selfEmp.branch) {
      const match = mapLocations.find(
        (l) => l.name.toLowerCase() === selfEmp.branch.toLowerCase()
      );
      if (match && !selectedLocId) {
        setSelectedLocId(match.id);
      }
    }
  }, [selfEmp.branch, mapLocations, selectedLocId]);

  const focusLocation = useMemo(() => {
    return (
      mapLocations.find((l) => l.id === selectedLocId) ||
      activeLocations[0] ||
      mapLocations[0] ||
      null
    );
  }, [mapLocations, activeLocations, selectedLocId]);

  const gpsStats = useMemo(() => {
    if (!gpsFix || !focusLocation) return null;
    const dist = haversineDistanceMeters(
      gpsFix.lat,
      gpsFix.lng,
      focusLocation.lat,
      focusLocation.lng
    );
    return {
      distance: dist,
      inRadius: dist <= focusLocation.radiusMeters,
    };
  }, [gpsFix, focusLocation]);

  // Initialize Leaflet dark map with click-to-pick geotag coordinate support for Admin
  useEffect(() => {
    if (!mapElRef.current || mapInstanceRef.current) return;
    const startLat = focusLocation?.lat ?? -2.5489;
    const startLng = focusLocation?.lng ?? 118.0149;
    const startZoom = focusLocation ? 14 : 5;

    const map = L.map(mapElRef.current, {
      center: [startLat, startLng],
      zoom: startZoom,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
      attribution: '&copy; OpenStreetMap &copy; CARTO',
      maxZoom: 19,
    }).addTo(map);

    map.on('click', (e: L.LeafletMouseEvent) => {
      if (!pickModeRef.current) return;
      const lat = Number(e.latlng.lat.toFixed(6));
      const lng = Number(e.latlng.lng.toFixed(6));
      setEditingLoc((prev) => (prev ? { ...prev, lat, lng } : prev));
      setMapPickMode(false);
    });

    layerGroupRef.current = L.layerGroup().addTo(map);
    mapInstanceRef.current = map;

    window.setTimeout(() => map.invalidateSize(), 150);

    return () => {
      map.remove();
      mapInstanceRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  // Update cursor when picking coordinates on map
  useEffect(() => {
    const el = mapElRef.current;
    if (!el) return;
    el.style.cursor = mapPickMode ? 'crosshair' : '';
  }, [mapPickMode]);

  // Render branch geofences, preview editing pin, attendance tags, and live user GPS pin
  useEffect(() => {
    const map = mapInstanceRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;
    group.clearLayers();

    mapLocations.forEach((loc) => {
      const isSelected = focusLocation?.id === loc.id;
      const circle = L.circle([loc.lat, loc.lng], {
        radius: loc.radiusMeters,
        color: loc.active ? (isSelected ? '#FCE79D' : '#D4AF37') : '#6B7280',
        weight: isSelected ? 3 : 2,
        dashArray: '6, 6',
        fillColor: loc.active ? '#D4AF37' : '#6B7280',
        fillOpacity: isSelected ? 0.2 : 0.12,
      });
      circle.addTo(group);

      const labelCode = (loc.branchCode || 'CBG').slice(0, 5);
      const icon = L.divIcon({
        className: '',
        html: `<div style="padding:0 7px;height:26px;border-radius:9999px;background:#12100c;border:2px solid ${
          loc.active ? (isSelected ? '#FCE79D' : '#D4AF37') : '#6B7280'
        };display:inline-flex;align-items:center;justify-content:center;color:${
          loc.active ? '#F5D87D' : '#9CA3AF'
        };font-weight:700;font-size:10px;white-space:nowrap;box-shadow:0 4px 14px rgba(0,0,0,0.65);">${labelCode}</div>`,
        iconSize: [52, 26],
        iconAnchor: [26, 13],
      });

      L.marker([loc.lat, loc.lng], { icon })
        .bindPopup(
          `<div style="min-width:190px;">
            <div style="font-weight:700;color:#F5D87D;font-size:13px;">${
              loc.branchCode ? `[${loc.branchCode}] ` : ''
            }${loc.name}</div>
            <div style="color:#CFC8B8;font-size:11px;margin-top:4px;">${loc.address || '-'}</div>
            <div style="color:#A9A18E;font-size:11px;margin-top:6px;">Radius Geofence: ${
              loc.radiusMeters
            } m</div>
            <div style="font-family:monospace;color:#E8C352;font-size:10px;margin-top:2px;">${
              loc.lat
            }, ${loc.lng}</div>
          </div>`
        )
        .addTo(group);
    });

    // Live preview pin while Admin edits/moves a branch coordinate
    if (editingLoc && Number.isFinite(editingLoc.lat) && Number.isFinite(editingLoc.lng)) {
      L.circle([editingLoc.lat as number, editingLoc.lng as number], {
        radius: Number(editingLoc.radiusMeters) || defaultRadiusMeters,
        color: '#38BDF8',
        weight: 2,
        fillColor: '#38BDF8',
        fillOpacity: 0.14,
      }).addTo(group);
    }

    // Recent map-tagged attendance pins
    attendance
      .filter((r) => r.lat !== null && r.lng !== null)
      .slice(0, 25)
      .forEach((rec) => {
        const dotColor = rec.inGeofence ? '#22C55E' : '#EF4444';
        L.circleMarker([rec.lat as number, rec.lng as number], {
          radius: 6,
          color: '#0A0907',
          weight: 1.5,
          fillColor: dotColor,
          fillOpacity: 0.92,
        })
          .bindPopup(
            `<div style="min-width:170px;">
              <div style="font-weight:700;color:#F8F6F0;font-size:12px;">${rec.employeeName}</div>
              <div style="color:#A9A18E;font-size:11px;">${rec.date} · ${rec.clockIn} WIB</div>
              <div style="color:${dotColor};font-size:11px;margin-top:3px;">${
              rec.inGeofence ? 'Dalam Radius' : 'Di Luar Radius'
            } (${formatDistance(rec.distanceMeters)})</div>
            </div>`
          )
          .addTo(group);
      });

    // User current live GPS pin
    if (gpsFix) {
      const gpsIcon = L.divIcon({
        className: '',
        html: `<div style="width:18px;height:18px;border-radius:9999px;background:#38BDF8;border:3px solid #FFFFFF;box-shadow:0 0 0 6px rgba(56,189,248,0.28);"></div>`,
        iconSize: [18, 18],
        iconAnchor: [9, 9],
      });
      L.marker([gpsFix.lat, gpsFix.lng], { icon: gpsIcon })
        .bindPopup(
          `<div><strong style="color:#38BDF8;">Lokasi GPS Anda</strong><div style="font-size:11px;color:#CFC8B8;margin-top:3px;">${gpsFix.lat}, ${gpsFix.lng} (±${gpsFix.accuracy}m)</div></div>`
        )
        .addTo(group);
    }
  }, [mapLocations, attendance, gpsFix, focusLocation, editingLoc, defaultRadiusMeters]);

  const panTo = (lat: number, lng: number, zoom = 15) => {
    mapInstanceRef.current?.setView([lat, lng], zoom, { animate: true });
  };

  const handleCaptureGps = async () => {
    setGpsLoading(true);
    setGpsError(null);
    setFeedback(null);
    try {
      const fix = await getCurrentGPSPosition();
      setGpsFix(fix);
      panTo(fix.lat, fix.lng, 16);
    } catch (err) {
      setGpsError(err instanceof Error ? err.message : 'Gagal memperoleh koordinat GPS.');
    } finally {
      setGpsLoading(false);
    }
  };

  const handleUseGpsForBranch = async () => {
    setGpsLoading(true);
    setGpsError(null);
    try {
      const fix = await getCurrentGPSPosition();
      setGpsFix(fix);
      setEditingLoc((prev) => (prev ? { ...prev, lat: fix.lat, lng: fix.lng } : prev));
      panTo(fix.lat, fix.lng, 16);
    } catch (err) {
      setGpsError(err instanceof Error ? err.message : 'Gagal memperoleh GPS saat ini.');
    } finally {
      setGpsLoading(false);
    }
  };

  const handleMapCheckIn = async () => {
    if (!focusLocation) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      let currentFix = gpsFix;
      if (!currentFix) {
        currentFix = await getCurrentGPSPosition();
        setGpsFix(currentFix);
        panTo(currentFix.lat, currentFix.lng, 16);
      }
      const dist = haversineDistanceMeters(
        currentFix.lat,
        currentFix.lng,
        focusLocation.lat,
        focusLocation.lng
      );
      await onClockInWithMap({
        employee: {
          nik: selfEmp.nik,
          name: selfEmp.name,
          email: selfEmp.email,
          division: selfEmp.division,
        },
        method: 'map',
        locationLabel: focusLocation.name,
        lat: currentFix.lat,
        lng: currentFix.lng,
        distanceMeters: dist,
        inGeofence: dist <= focusLocation.radiusMeters,
        barcodeVerified: false,
        note: tagNote.trim() || `Tagging GPS ${focusLocation.branchCode || ''} (±${currentFix.accuracy}m)`.trim(),
      });
      setTagNote('');
      setFeedback(
        `Tagging lokasi berhasil dikirim (${formatDistance(dist)} dari ${focusLocation.name}).`
      );
    } catch (err) {
      setGpsError(err instanceof Error ? err.message : 'Gagal melakukan map tagging.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLocationFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (effectiveRole !== 'admin' || !editingLoc) return;
    const name = (editingLoc.name || '').trim();
    const branchCode = (editingLoc.branchCode || '').trim().toUpperCase();
    const lat = Number(editingLoc.lat);
    const lng = Number(editingLoc.lng);
    if (!branchCode || !name) {
      setLocFormError('Kode Cabang dan Nama Kantor Cabang wajib diisi oleh Admin.');
      return;
    }
    if (
      editingLoc.lat === undefined ||
      editingLoc.lng === undefined ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      Math.abs(lat) > 90 ||
      Math.abs(lng) > 180
    ) {
      setLocFormError(
        'Koordinat Latitude dan Longitude wajib valid (gunakan GPS, klik titik di peta, atau ketik manual).'
      );
      return;
    }
    const saved: MapLocation = {
      id: editingLoc.id || `loc-${Date.now()}`,
      branchCode,
      name,
      address: (editingLoc.address || '').trim(),
      lat,
      lng,
      radiusMeters: Math.max(25, Number(editingLoc.radiusMeters) || defaultRadiusMeters),
      active: editingLoc.active ?? true,
      updatedAt: new Date().toISOString(),
    };
    onSaveLocation(saved);
    setSelectedLocId(saved.id);
    panTo(saved.lat, saved.lng, 15);
    setEditingLoc(null);
    setLocFormError(null);
    setMapPickMode(false);
  };

  const recentMapTags = useMemo(() => {
    const withCoords = attendance.filter((r) => r.lat !== null && r.lng !== null);
    if (effectiveRole === 'admin') return withCoords.slice(0, 6);
    const emailLower = (currentUserEmail || '').toLowerCase();
    return withCoords
      .filter(
        (r) =>
          (r.email && r.email.toLowerCase() === emailLower) ||
          (selfEmp.nik && r.nik && r.nik === selfEmp.nik)
      )
      .slice(0, 6);
  }, [attendance, effectiveRole, currentUserEmail, selfEmp.nik]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#D4AF37]/25 pb-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#F8F6F0]">
            Map Tagging &amp; Geotag Kantor Cabang
          </h1>
          <p className="mt-1 text-sm text-[#A9A18E]">
            Atur dan ubah koordinat geotag untuk setiap kantor cabang berbeda serta pantau check-in
            GPS lapangan.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleCaptureGps}
            disabled={gpsLoading}
            className="inline-flex items-center gap-2 rounded-lg border border-[#D4AF37]/40 bg-[#14120E] px-4 py-2 text-xs font-semibold text-[#F5D87D] transition-colors hover:bg-[#1F1B12] whitespace-nowrap shrink-0"
          >
            <Crosshair className={`h-4 w-4 ${gpsLoading ? 'animate-spin' : ''}`} />
            {gpsLoading ? 'Membaca GPS...' : 'Deteksi Lokasi Saya'}
          </button>
          {effectiveRole === 'admin' && (
            <button
              type="button"
              onClick={() => {
                setMapPickMode(false);
                setLocFormError(null);
                setEditingLoc({
                  branchCode: '',
                  name: '',
                  address: '',
                  lat: gpsFix?.lat,
                  lng: gpsFix?.lng,
                  radiusMeters: defaultRadiusMeters,
                  active: true,
                });
              }}
              className="gold-btn inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" />
              Tambah Kantor Cabang
            </button>
          )}
        </div>
      </div>

      {/* Pick coordinate active helper bar */}
      {mapPickMode && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-400/50 bg-sky-500/10 px-4 py-2.5 text-xs text-sky-200">
          <span className="inline-flex items-center gap-2">
            <MousePointerClick className="h-4 w-4 text-sky-300" />
            Mode pilih titik aktif: <strong>Klik lokasi kantor cabang langsung di atas peta</strong>{' '}
            untuk memindahkan geotag.
          </span>
          <button
            type="button"
            onClick={() => setMapPickMode(false)}
            className="font-semibold underline hover:text-white whitespace-nowrap"
          >
            Batal Pilih
          </button>
        </div>
      )}

      {/* Quick Branch Switcher Strip */}
      <div className="flex flex-wrap items-center gap-2">
        {mapLocations.map((loc) => {
          const isSelected = focusLocation?.id === loc.id;
          return (
            <button
              key={loc.id}
              type="button"
              onClick={() => {
                setSelectedLocId(loc.id);
                panTo(loc.lat, loc.lng, 15);
              }}
              className={`rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                isSelected
                  ? 'border-[#F5D87D] bg-[#D4AF37] font-semibold text-[#0A0907]'
                  : 'border-[#D4AF37]/30 bg-[#12100c] text-[#E5DEC9] hover:border-[#F5D87D]/60 hover:text-[#F5D87D]'
              }`}
            >
              {loc.branchCode ? `${loc.branchCode} · ` : ''}
              {loc.name}
            </button>
          );
        })}
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Interactive Map Canvas */}
        <section className="gold-surface overflow-hidden rounded-2xl lg:col-span-8">
          <div ref={mapElRef} className="h-[440px] w-full bg-[#0B0A08]" />
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#D4AF37]/20 bg-[#0D0C09] px-5 py-3 text-xs text-[#A9A18E]">
            <div className="flex flex-wrap items-center gap-4">
              <span>Lingkaran Emas: Geofence Cabang</span>
              <span aria-hidden="true">·</span>
              <span className="text-emerald-400">Titik Hijau: Dalam Radius</span>
              <span aria-hidden="true">·</span>
              <span className="text-red-400">Titik Merah: Luar Radius</span>
            </div>
            {gpsFix && (
              <span className="font-mono-tabular text-[#F5D87D]">
                GPS: {gpsFix.lat}, {gpsFix.lng} (±{gpsFix.accuracy}m)
              </span>
            )}
          </div>
        </section>

        {/* Action & Locations Panel */}
        <section className="space-y-5 lg:col-span-4">
          <div className="gold-surface-strong rounded-2xl p-5">
            <h2 className="font-display text-base font-semibold text-[#F5D87D]">
              Check-In Map Tagging
            </h2>
            <p className="mt-1 text-xs text-[#A9A18E]">
              Pilih kantor cabang acuan untuk memvalidasi jarak GPS Anda secara otomatis.
            </p>

            <div className="mt-4 space-y-3">
              <div>
                <label htmlFor="loc-target" className="block text-xs text-[#CFC8B8]">
                  Kantor Cabang Acuan
                </label>
                <select
                  id="loc-target"
                  value={focusLocation?.id || ''}
                  onChange={(e) => {
                    setSelectedLocId(e.target.value);
                    const found = mapLocations.find((l) => l.id === e.target.value);
                    if (found) panTo(found.lat, found.lng, 15);
                  }}
                  className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2 text-xs text-[#F8F6F0] focus:border-[#F5D87D] focus:outline-none"
                >
                  {mapLocations.length === 0 ? (
                    <option value="">-- Belum ada kantor cabang --</option>
                  ) : (
                    mapLocations.map((loc) => (
                      <option key={loc.id} value={loc.id}>
                        {loc.branchCode ? `[${loc.branchCode}] ` : ''}
                        {loc.name} ({loc.radiusMeters}m)
                      </option>
                    ))
                  )}
                </select>
              </div>

              {gpsStats && (
                <div className="rounded-lg border border-[#D4AF37]/25 bg-[#0A0907] p-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-[#A9A18E]">Jarak ke Cabang</span>
                    <span className="font-mono-tabular font-semibold text-[#F8F6F0]">
                      {formatDistance(gpsStats.distance)}
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between">
                    <span className="text-[#A9A18E]">Status Geofence</span>
                    <span
                      className={`font-semibold ${
                        gpsStats.inRadius ? 'text-emerald-400' : 'text-red-400'
                      }`}
                    >
                      {gpsStats.inRadius ? 'Dalam Radius' : 'Di Luar Radius'}
                    </span>
                  </div>
                </div>
              )}

              <div>
                <label htmlFor="tag-note" className="block text-xs text-[#CFC8B8]">
                  Catatan Kunjungan / Cabang
                </label>
                <input
                  id="tag-note"
                  type="text"
                  value={tagNote}
                  onChange={(e) => setTagNote(e.target.value)}
                  placeholder="Contoh: Kunjungan lapangan / dinas luar..."
                  className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2 text-sm text-[#F8F6F0] placeholder:text-[#787060] focus:border-[#F5D87D] focus:outline-none"
                />
              </div>

              <button
                type="button"
                onClick={handleMapCheckIn}
                disabled={submitting || !focusLocation}
                className="gold-btn flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm whitespace-nowrap"
              >
                <MapPin className="h-4 w-4" />
                {submitting ? 'Mengirim Tagging...' : 'Absen dengan Map Tagging'}
              </button>

              {gpsError && <p className="text-xs text-red-400">{gpsError}</p>}
              {feedback && (
                <p className="flex items-center gap-1.5 text-xs text-emerald-400">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  {feedback}
                </p>
              )}
            </div>
          </div>

          <div className="gold-surface rounded-2xl p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-sm font-semibold text-[#F8F6F0]">
                Daftar Kantor Cabang ({mapLocations.length})
              </h2>
              {effectiveRole === 'admin' && mapLocations.length > 0 && onClearAllLocations ? (
                <button
                  type="button"
                  onClick={onClearAllLocations}
                  className="inline-flex items-center gap-1 rounded-md border border-red-500/35 bg-red-500/10 px-2.5 py-1 text-[11px] font-medium text-red-300 transition-colors hover:bg-red-500/20 whitespace-nowrap shrink-0"
                >
                  <Trash2 className="h-3 w-3" />
                  Hapus Semua
                </button>
              ) : effectiveRole !== 'admin' ? (
                <span className="inline-flex items-center gap-1 text-[11px] text-[#A9A18E]">
                  <Lock className="h-3 w-3" /> Edit Admin
                </span>
              ) : null}
            </div>

            <div className="mt-3 max-h-60 divide-y divide-[#D4AF37]/15 overflow-y-auto pr-1">
              {mapLocations.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#D4AF37]/30 bg-[#0A0907] px-4 py-6 text-center">
                  <MapPin className="mx-auto h-7 w-7 text-[#D4AF37]/60" />
                  <p className="mt-2 text-xs font-medium text-[#F8F6F0]">
                    Geo Tag Kantor Masih Kosong
                  </p>
                  <p className="mt-1 text-[11px] text-[#A9A18E]">
                    {effectiveRole === 'admin'
                      ? 'Hanya Admin yang dapat menambahkan. Klik "Tambah Kantor Cabang" di atas untuk membuat titik lokasi pertama.'
                      : 'Admin belum menambahkan titik lokasi kantor cabang.'}
                  </p>
                </div>
              ) : (
                mapLocations.map((loc) => (
                  <div key={loc.id} className="flex items-start justify-between gap-2 py-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedLocId(loc.id);
                        panTo(loc.lat, loc.lng, 15);
                      }}
                      className="min-w-0 text-left"
                    >
                      <p className="truncate text-xs font-semibold text-[#F8F6F0] hover:text-[#F5D87D]">
                        {loc.branchCode ? `[${loc.branchCode}] ` : ''}
                        {loc.name}
                      </p>
                      <p className="mt-0.5 font-mono-tabular text-[11px] text-[#A9A18E]">
                        {loc.lat}, {loc.lng} · {loc.radiusMeters}m
                      </p>
                    </button>
                    {effectiveRole === 'admin' && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setMapPickMode(false);
                            setEditingLoc(loc);
                            panTo(loc.lat, loc.lng, 15);
                          }}
                          aria-label={`Ubah geotag ${loc.name}`}
                          className="rounded p-1.5 text-[#A9A18E] hover:bg-white/5 hover:text-[#F5D87D]"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteLocation(loc)}
                          aria-label={`Hapus ${loc.name}`}
                          className="rounded p-1.5 text-[#A9A18E] hover:bg-red-500/10 hover:text-red-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </section>
      </div>

      {/* Inline Admin Geotag Editor (keeps map visible so Admin can click directly on map!) */}
      {editingLoc && effectiveRole === 'admin' && (
        <section className="gold-surface-strong rounded-2xl p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#D4AF37]/20 pb-3">
            <div>
              <h2 className="font-display text-lg font-semibold text-[#F5D87D]">
                {editingLoc.id
                  ? `Ubah Geotag Cabang: ${editingLoc.name || ''}`
                  : 'Tambah Geotag Kantor Cabang Baru'}
              </h2>
              <p className="text-xs text-[#A9A18E]">
                Ubah koordinat secara manual, gunakan GPS perangkat Anda, atau klik langsung pada
                peta di atas.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setMapPickMode((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                  mapPickMode
                    ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                    : 'border-[#D4AF37]/40 bg-[#1A160E] text-[#F5D87D] hover:bg-[#241E12]'
                }`}
              >
                <MousePointerClick className="h-3.5 w-3.5" />
                {mapPickMode ? 'Klik Peta Sekarang...' : 'Pilih Titik di Peta'}
              </button>
              <button
                type="button"
                onClick={handleUseGpsForBranch}
                disabled={gpsLoading}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4AF37]/40 px-3 py-1.5 text-xs font-medium text-[#F5D87D] hover:bg-white/5 whitespace-nowrap"
              >
                <Crosshair className="h-3.5 w-3.5" />
                Gunakan GPS Saat Ini
              </button>
            </div>
          </div>

          <form onSubmit={handleLocationFormSubmit} className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-6 text-sm">
            <div className="lg:col-span-1">
              <label className="block text-xs text-[#CFC8B8]">Kode Cabang</label>
              <input
                required
                value={editingLoc.branchCode || ''}
                onChange={(e) =>
                  setEditingLoc({ ...editingLoc, branchCode: e.target.value.toUpperCase() })
                }
                placeholder="Contoh: CBG-01"
                className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2 font-mono-tabular text-xs text-[#F5D87D]"
              />
            </div>
            <div className="lg:col-span-2">
              <label className="block text-xs text-[#CFC8B8]">Nama Kantor Cabang</label>
              <input
                required
                value={editingLoc.name || ''}
                onChange={(e) => setEditingLoc({ ...editingLoc, name: e.target.value })}
                placeholder="Ketik nama kantor cabang..."
                className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2 text-xs text-[#F8F6F0]"
              />
            </div>
            <div className="lg:col-span-3">
              <label className="block text-xs text-[#CFC8B8]">Alamat Lengkap</label>
              <input
                value={editingLoc.address || ''}
                onChange={(e) => setEditingLoc({ ...editingLoc, address: e.target.value })}
                className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2 text-xs text-[#F8F6F0]"
              />
            </div>
            <div className="lg:col-span-2">
              <label className="block text-xs text-[#CFC8B8]">Latitude</label>
              <input
                required
                type="number"
                step="any"
                value={editingLoc.lat ?? ''}
                onChange={(e) =>
                  setEditingLoc({
                    ...editingLoc,
                    lat: e.target.value === '' ? undefined : Number(e.target.value),
                  })
                }
                placeholder="Klik peta / GPS / ketik"
                className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2 font-mono-tabular text-xs text-[#F8F6F0] placeholder:text-[#787060]"
              />
            </div>
            <div className="lg:col-span-2">
              <label className="block text-xs text-[#CFC8B8]">Longitude</label>
              <input
                required
                type="number"
                step="any"
                value={editingLoc.lng ?? ''}
                onChange={(e) =>
                  setEditingLoc({
                    ...editingLoc,
                    lng: e.target.value === '' ? undefined : Number(e.target.value),
                  })
                }
                placeholder="Klik peta / GPS / ketik"
                className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2 font-mono-tabular text-xs text-[#F8F6F0] placeholder:text-[#787060]"
              />
            </div>
            <div className="lg:col-span-1">
              <label className="block text-xs text-[#CFC8B8]">Radius (m)</label>
              <input
                required
                type="number"
                min={25}
                value={editingLoc.radiusMeters ?? defaultRadiusMeters}
                onChange={(e) =>
                  setEditingLoc({ ...editingLoc, radiusMeters: Number(e.target.value) })
                }
                className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2 font-mono-tabular text-xs text-[#F8F6F0]"
              />
            </div>
            <div className="flex items-end lg:col-span-1">
              <label className="flex items-center gap-2 pb-2 text-xs text-[#CFC8B8]">
                <input
                  type="checkbox"
                  checked={editingLoc.active ?? true}
                  onChange={(e) => setEditingLoc({ ...editingLoc, active: e.target.checked })}
                  className="accent-[#D4AF37]"
                />
                Cabang Aktif
              </label>
            </div>

            {locFormError && (
              <p className="text-xs text-red-400 sm:col-span-2 lg:col-span-6">{locFormError}</p>
            )}

            <div className="flex flex-wrap justify-end gap-2.5 sm:col-span-2 lg:col-span-6">
              <button
                type="button"
                onClick={() => {
                  setEditingLoc(null);
                  setLocFormError(null);
                  setMapPickMode(false);
                }}
                className="rounded-lg border border-[#D4AF37]/30 px-4 py-2 text-xs font-medium text-[#E8E2D4] hover:bg-white/5"
              >
                Batal
              </button>
              <button type="submit" className="gold-btn rounded-lg px-5 py-2 text-xs">
                Simpan Geotag Cabang ke GSheet
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Recent Tagging Logs */}
      <section className="gold-surface rounded-2xl p-6">
        <h2 className="font-display text-base font-semibold text-[#F8F6F0]">
          Riwayat Tagging GPS Terbaru
        </h2>
        {recentMapTags.length === 0 ? (
          <p className="mt-3 text-xs text-[#9C9482]">
            Belum ada absen dengan koordinat GPS. Gunakan tombol &ldquo;Absen dengan Map Tagging&rdquo; di atas.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-xs">
              <thead>
                <tr className="border-b border-[#D4AF37]/25 text-[#A9A18E]">
                  <th className="py-2 pr-4 font-medium">Karyawan</th>
                  <th className="py-2 pr-4 font-medium">Tanggal &amp; Jam</th>
                  <th className="py-2 pr-4 font-medium">Kantor Cabang</th>
                  <th className="py-2 pr-4 font-medium">Koordinat</th>
                  <th className="py-2 text-right font-medium">Jarak</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D4AF37]/12">
                {recentMapTags.map((r) => (
                  <tr key={r.id} className="hover:bg-white/[0.02]">
                    <td className="py-2.5 pr-4 font-medium text-[#F8F6F0]">
                      {r.employeeName}
                      <span className="ml-2 font-mono-tabular text-[11px] text-[#A9A18E]">
                        {r.nik}
                      </span>
                    </td>
                    <td className="py-2.5 pr-4 font-mono-tabular text-[#CFC8B8]">
                      {r.date} · {r.clockIn}
                    </td>
                    <td className="py-2.5 pr-4 text-[#CFC8B8]">{r.locationLabel}</td>
                    <td className="py-2.5 pr-4 font-mono-tabular text-[#E8C352]">
                      {r.lat}, {r.lng}
                    </td>
                    <td
                      className={`py-2.5 text-right font-mono-tabular font-medium ${
                        r.inGeofence ? 'text-emerald-400' : 'text-red-400'
                      }`}
                    >
                      {formatDistance(r.distanceMeters)} · {r.inGeofence ? 'Valid' : 'Luar'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
