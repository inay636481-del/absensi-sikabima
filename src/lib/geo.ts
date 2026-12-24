export function getWIBDate(now: Date = new Date()): Date {
  const utc = now.getTime() + now.getTimezoneOffset() * 60000;
  return new Date(utc + 7 * 3600000);
}

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function todayISO(now: Date = new Date()): string {
  const wib = getWIBDate(now);
  return `${wib.getFullYear()}-${pad2(wib.getMonth() + 1)}-${pad2(wib.getDate())}`;
}

export function formatTimeWIB(now: Date = new Date()): string {
  const wib = getWIBDate(now);
  return `${pad2(wib.getHours())}:${pad2(wib.getMinutes())}:${pad2(wib.getSeconds())}`;
}

export function formatDateLongID(now: Date = new Date()): string {
  const wib = getWIBDate(now);
  const days = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  const months = [
    'Januari',
    'Februari',
    'Maret',
    'April',
    'Mei',
    'Juni',
    'Juli',
    'Agustus',
    'September',
    'Oktober',
    'November',
    'Desember',
  ];
  return `${days[wib.getDay()]}, ${wib.getDate()} ${months[wib.getMonth()]} ${wib.getFullYear()}`;
}

export function formatDateShortID(isoDate: string): string {
  if (!isoDate) return '-';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const m = Number(parts[1]) - 1;
  return `${Number(parts[2])} ${months[m] || parts[1]} ${parts[0]}`;
}

export function formatDateTimeID(iso: string | null): string {
  if (!iso) return 'Belum pernah';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const wib = getWIBDate(d);
  return `${pad2(wib.getDate())}/${pad2(wib.getMonth() + 1)}/${wib.getFullYear()} ${pad2(
    wib.getHours()
  )}:${pad2(wib.getMinutes())}:${pad2(wib.getSeconds())} WIB`;
}

export function haversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

export function formatDistance(meters: number | null): string {
  if (meters === null || Number.isNaN(meters)) return '-';
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(2)} km`;
}

export interface GeoFix {
  lat: number;
  lng: number;
  accuracy: number;
  timestamp: string;
  altitude?: number | null;
  speed?: number | null;
  heading?: number | null;
  capturedAtMs?: number;
  gpsTimestampMs?: number;
}

export interface FakeGpsAssessment {
  ok: boolean;
  riskScore: number; // 0-100
  riskLevel: 'Aman' | 'Waspada' | 'Ditolak';
  flags: string[];
  reason?: string;
  sampleCount: number;
  driftMeters: number;
}

export interface VerifiedLiveGpsResult {
  fix: GeoFix;
  samples: GeoFix[];
  assessment: FakeGpsAssessment;
}

export interface PreviousGpsReference {
  lat: number;
  lng: number;
  timestampIso: string;
  label?: string;
}

function toGeoFix(pos: GeolocationPosition): GeoFix {
  const gpsMs = pos.timestamp || Date.now();
  return {
    lat: Number(pos.coords.latitude.toFixed(6)),
    lng: Number(pos.coords.longitude.toFixed(6)),
    accuracy: Number.isFinite(pos.coords.accuracy) ? Math.round(pos.coords.accuracy * 10) / 10 : -1,
    timestamp: new Date(gpsMs).toISOString(),
    altitude: typeof pos.coords.altitude === 'number' ? pos.coords.altitude : null,
    speed: typeof pos.coords.speed === 'number' ? pos.coords.speed : null,
    heading: typeof pos.coords.heading === 'number' ? pos.coords.heading : null,
    capturedAtMs: Date.now(),
    gpsTimestampMs: gpsMs,
  };
}

function mapGeoError(err: GeolocationPositionError): Error {
  if (err.code === err.PERMISSION_DENIED) {
    return new Error('Izin lokasi ditolak. Aktifkan izin GPS pada browser untuk verifikasi tag lokasi.');
  }
  if (err.code === err.POSITION_UNAVAILABLE) {
    return new Error('Sinyal lokasi GPS tidak tersedia saat ini. Pastikan GPS aktif.');
  }
  if (err.code === err.TIMEOUT) {
    return new Error('Permintaan GPS melebihi batas waktu. Coba lagi di area terbuka.');
  }
  return new Error('Gagal membaca koordinat GPS.');
}

export function getCurrentGPSPosition(timeoutMs = 10000): Promise<GeoFix> {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) {
      reject(new Error('Browser Anda tidak mendukung layanan GPS/Geolocation.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve(toGeoFix(pos)),
      (err) => reject(mapGeoError(err)),
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 0 }
    );
  });
}

function hasSuspiciousRoundCoords(lat: number, lng: number): boolean {
  const fracZeros = (n: number) => {
    const parts = n.toFixed(6).split('.');
    if (parts.length < 2) return 0;
    const m = parts[1].match(/0+$/);
    return m ? m[0].length : 0;
  };
  return fracZeros(lat) >= 3 && fracZeros(lng) >= 3;
}

export function assessFakeGpsRisk(params: {
  samples: GeoFix[];
  maxRadiusMeters?: number;
  previousFix?: PreviousGpsReference | null;
  referenceTimeMs?: number;
}): FakeGpsAssessment {
  const { samples, maxRadiusMeters = 150, previousFix, referenceTimeMs = Date.now() } = params;
  const flags: string[] = [];
  let riskScore = 0;

  if (samples.length === 0) {
    return {
      ok: false,
      riskScore: 100,
      riskLevel: 'Ditolak',
      flags: ['Tidak ada sinyal GPS'],
      reason: 'Tidak berhasil membaca sinyal GPS langsung dari perangkat.',
      sampleCount: 0,
      driftMeters: 0,
    };
  }

  const latest = samples[samples.length - 1];

  // Hard sanity checks
  if (
    !Number.isFinite(latest.lat) ||
    !Number.isFinite(latest.lng) ||
    Math.abs(latest.lat) > 90 ||
    Math.abs(latest.lng) > 180
  ) {
    return {
      ok: false,
      riskScore: 100,
      riskLevel: 'Ditolak',
      flags: ['Koordinat tidak valid'],
      reason: 'Koordinat GPS di luar rentang bumi yang valid (indikasi manipulasi data).',
      sampleCount: samples.length,
      driftMeters: 0,
    };
  }

  if (latest.lat === 0 && latest.lng === 0) {
    return {
      ok: false,
      riskScore: 100,
      riskLevel: 'Ditolak',
      flags: ['Koordinat Null (0,0)'],
      reason: 'Koordinat GPS bernilai 0,0 (indikasi mock/fake GPS).',
      sampleCount: samples.length,
      driftMeters: 0,
    };
  }

  if (!Number.isFinite(latest.accuracy) || latest.accuracy <= 0) {
    return {
      ok: false,
      riskScore: 100,
      riskLevel: 'Ditolak',
      flags: ['Akurasi GPS tidak valid'],
      reason: 'Nilai akurasi GPS bernilai 0/tidak valid (ciri umum aplikasi Fake GPS).',
      sampleCount: samples.length,
      driftMeters: 0,
    };
  }

  // Stale / cached GPS timestamp replay check
  const gpsMs = latest.gpsTimestampMs ?? Date.parse(latest.timestamp);
  if (Number.isFinite(gpsMs)) {
    const ageMs = referenceTimeMs - gpsMs;
    if (ageMs > 30_000) {
      return {
        ok: false,
        riskScore: 100,
        riskLevel: 'Ditolak',
        flags: [`Sinyal GPS kedaluwarsa (${Math.round(ageMs / 1000)} dtk lalu)`],
        reason: `Sinyal GPS terlalu lama (${Math.round(ageMs / 1000)} detik lalu). Sistem menolak lokasi cache untuk mencegah manipulasi.`,
        sampleCount: samples.length,
        driftMeters: 0,
      };
    }
    if (ageMs < -15_000) {
      return {
        ok: false,
        riskScore: 100,
        riskLevel: 'Ditolak',
        flags: ['Timestamp GPS dari masa depan'],
        reason: 'Timestamp GPS mendahului waktu aktual (indikasi manipulasi jam atau Fake GPS).',
        sampleCount: samples.length,
        driftMeters: 0,
      };
    }
  }

  // Accuracy ceiling check (blocks coarse IP/cell-tower spoofing or unstable fix)
  const maxAllowedAccuracy = Math.min(Math.max(Math.round(maxRadiusMeters * 1.25), 100), 250);
  if (latest.accuracy > maxAllowedAccuracy) {
    return {
      ok: false,
      riskScore: 85,
      riskLevel: 'Ditolak',
      flags: [`Akurasi rendah (±${Math.round(latest.accuracy)}m > maks ${maxAllowedAccuracy}m)`],
      reason: `Akurasi GPS terlalu rendah (±${Math.round(latest.accuracy)} m, maksimal ±${maxAllowedAccuracy} m). Pindah ke area terbuka atau matikan aplikasi pengubah lokasi.`,
      sampleCount: samples.length,
      driftMeters: 0,
    };
  }

  // Check jump / teleportation between consecutive live samples
  let driftMeters = 0;
  if (samples.length >= 2) {
    const first = samples[0];
    driftMeters = haversineDistanceMeters(first.lat, first.lng, latest.lat, latest.lng);
    const dtSec = Math.max(
      0.5,
      Math.abs((latest.gpsTimestampMs ?? Date.now()) - (first.gpsTimestampMs ?? Date.now())) / 1000
    );
    const speedMps = driftMeters / dtSec;

    if (driftMeters > 120 && speedMps > 15) {
      return {
        ok: false,
        riskScore: 100,
        riskLevel: 'Ditolak',
        flags: [`Lonjakan GPS ${driftMeters}m dalam ${dtSec.toFixed(1)} dtk`],
        reason: `Terdeteksi lonjakan lokasi tidak wajar (${driftMeters} m dalam ${dtSec.toFixed(1)} detik). Kemungkinan Fake GPS aktif.`,
        sampleCount: samples.length,
        driftMeters,
      };
    }

    // Identical coordinates + identical exact integer accuracy + missing hardware telemetry
    const exactSameCoords = first.lat === latest.lat && first.lng === latest.lng;
    const missingTelemetry =
      latest.altitude === null && latest.speed === null && latest.heading === null;
    if (
      exactSameCoords &&
      missingTelemetry &&
      Number.isInteger(latest.accuracy) &&
      latest.accuracy <= 10
    ) {
      riskScore += 30;
      flags.push('Koordinat & akurasi bulat identik tanpa telemetri sensor');
    }
  }

  // Check impossible travel against previous recorded attendance/scan fix
  if (previousFix && Number.isFinite(previousFix.lat) && Number.isFinite(previousFix.lng)) {
    const prevMs = Date.parse(previousFix.timestampIso);
    if (Number.isFinite(prevMs)) {
      const elapsedSec = (referenceTimeMs - prevMs) / 1000;
      if (elapsedSec > 5 && elapsedSec <= 3600) {
        const jumpMeters = haversineDistanceMeters(
          previousFix.lat,
          previousFix.lng,
          latest.lat,
          latest.lng
        );
        const speedKmh = (jumpMeters / 1000) / (elapsedSec / 3600);
        if (jumpMeters > 500 && speedKmh > 140) {
          return {
            ok: false,
            riskScore: 100,
            riskLevel: 'Ditolak',
            flags: [`Teleportasi ${formatDistance(jumpMeters)} (${Math.round(speedKmh)} km/jam)`],
            reason: `Terdeteksi perpindahan lokasi mustahil (${formatDistance(jumpMeters)} dalam ${Math.max(1, Math.round(elapsedSec / 60))} menit, setara ${Math.round(speedKmh)} km/jam). Indikasi kuat Fake GPS.`,
            sampleCount: samples.length,
            driftMeters,
          };
        }
      }
    }
  }

  // Classic mock GPS heuristic flags
  const missingTelemetry =
    latest.altitude === null && latest.speed === null && latest.heading === null;

  if (latest.accuracy <= 1) {
    riskScore += 45;
    flags.push(`Akurasi buatan sangat kecil (±${latest.accuracy}m)`);
  } else if (Number.isInteger(latest.accuracy) && latest.accuracy <= 5 && missingTelemetry) {
    riskScore += 35;
    flags.push(`Akurasi bulat tepat ±${latest.accuracy}m tanpa data ketinggian/kecepatan`);
  }

  if (hasSuspiciousRoundCoords(latest.lat, latest.lng)) {
    riskScore += 25;
    flags.push('Koordinat terlalu bulat (pola input manual/mock)');
  }

  if (
    latest.altitude === 0 &&
    (latest.speed === 0 || latest.speed === null) &&
    Number.isInteger(latest.accuracy) &&
    latest.accuracy <= 10
  ) {
    riskScore += 25;
    flags.push('Altitude 0 m & akurasi bulat (pola umum Fake GPS)');
  }

  if (riskScore >= 55) {
    return {
      ok: false,
      riskScore: Math.min(100, riskScore),
      riskLevel: 'Ditolak',
      flags,
      reason: `Terdeteksi indikasi Fake GPS / mock location (${flags.join('; ')}). Matikan aplikasi pengubah lokasi dan gunakan GPS asli perangkat.`,
      sampleCount: samples.length,
      driftMeters,
    };
  }

  return {
    ok: true,
    riskScore,
    riskLevel: riskScore >= 25 ? 'Waspada' : 'Aman',
    flags,
    sampleCount: samples.length,
    driftMeters,
  };
}

/**
 * Captures up to 2 fresh live GPS samples (maximumAge: 0) to detect teleportation,
 * cached replay, and common Fake GPS / mock-location signatures.
 */
export async function captureVerifiedLiveGPS(params?: {
  maxRadiusMeters?: number;
  previousFix?: PreviousGpsReference | null;
  referenceTimeMs?: number;
  timeoutMs?: number;
}): Promise<VerifiedLiveGpsResult> {
  const timeoutMs = params?.timeoutMs ?? 12000;
  const firstFix = await getCurrentGPSPosition(timeoutMs);
  const samples: GeoFix[] = [firstFix];

  // Brief pause then take a second fresh reading to compare drift/consistency
  await new Promise((r) => setTimeout(r, 850));
  try {
    const secondFix = await getCurrentGPSPosition(Math.min(6000, timeoutMs));
    samples.push(secondFix);
  } catch {
    // If device is slow to lock a 2nd reading, proceed with the 1st fresh reading
  }

  const assessment = assessFakeGpsRisk({
    samples,
    maxRadiusMeters: params?.maxRadiusMeters,
    previousFix: params?.previousFix,
    referenceTimeMs: params?.referenceTimeMs,
  });

  return {
    fix: samples[samples.length - 1],
    samples,
    assessment,
  };
}

export interface NetworkTimeCheck {
  checked: boolean;
  ok: boolean;
  serverTimeMs: number;
  offsetMs: number; // serverTimeMs - deviceTimeMs
  reason?: string;
}

/**
 * Compares device clock against the app origin's HTTP Date header
 * to prevent employees from changing their phone clock to bypass late status.
 */
export async function fetchNetworkTimeOffsetMs(
  maxAllowedDriftMs = 3 * 60 * 1000
): Promise<NetworkTimeCheck> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 3000);
  try {
    const res = await fetch(`${window.location.origin}/?_t=${Date.now()}`, {
      method: 'HEAD',
      cache: 'no-store',
      signal: controller.signal,
    });
    const dateHeader = res.headers.get('date');
    if (!dateHeader) {
      return { checked: false, ok: true, serverTimeMs: Date.now(), offsetMs: 0 };
    }
    const serverMs = Date.parse(dateHeader);
    if (!Number.isFinite(serverMs)) {
      return { checked: false, ok: true, serverTimeMs: Date.now(), offsetMs: 0 };
    }
    const offsetMs = serverMs - Date.now();
    if (Math.abs(offsetMs) > maxAllowedDriftMs) {
      const diffMin = Math.round(Math.abs(offsetMs) / 60000);
      return {
        checked: true,
        ok: false,
        serverTimeMs: serverMs,
        offsetMs,
        reason: `Jam perangkat tidak sesuai waktu server (selisih ±${diffMin} menit). Aktifkan pengaturan "Tanggal & Waktu Otomatis" pada perangkat Anda.`,
      };
    }
    return { checked: true, ok: true, serverTimeMs: serverMs, offsetMs };
  } catch {
    return { checked: false, ok: true, serverTimeMs: Date.now(), offsetMs: 0 };
  } finally {
    window.clearTimeout(timer);
  }
}

export function computeLateStatus(
  clockInTime: string,
  shiftStart: string,
  toleranceMinutes: number
): 'Hadir' | 'Terlambat' {
  const [inH, inM] = clockInTime.split(':').map(Number);
  const [stH, stM] = shiftStart.split(':').map(Number);
  if ([inH, inM, stH, stM].some((v) => Number.isNaN(v))) return 'Hadir';
  const inTotal = inH * 60 + inM;
  const deadline = stH * 60 + stM + toleranceMinutes;
  return inTotal > deadline ? 'Terlambat' : 'Hadir';
}

export function downloadCSV(filename: string, headers: string[], rows: (string | number | boolean | null)[][]) {
  const escapeCell = (val: string | number | boolean | null) => {
    const str = val === null || val === undefined ? '' : String(val);
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csv = [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join('\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
