import { Employee, MapLocation } from '../types/attendance';
import { GeoFix, haversineDistanceMeters } from './geo';

export interface EncodedBarcodeQrPayload {
  v: 1 | 2;
  code: string;
  nik: string;
  b: string; // branchCode
  loc: string; // branchName
  lat: number;
  lng: number;
  r: number; // radiusMeters
  iat?: number; // unix epoch seconds issued
  sig?: string; // 16-hex SHA-256 integrity seal
}

export interface ParsedBarcodeTag {
  raw: string;
  format: 'qr-json' | 'tagged-code' | 'legacy';
  version: 0 | 1 | 2;
  isTagged: boolean;
  barcodeCode: string;
  nik: string;
  branchCode: string;
  branchName: string;
  lat: number | null;
  lng: number | null;
  radiusMeters: number | null;
  iat: number | null;
  sig: string | null;
}

export interface ResolvedBarcodeLocation {
  branchCode: string;
  name: string;
  lat: number;
  lng: number;
  radiusMeters: number;
  sourceLocation: MapLocation | null;
}

export function normalizeBranchCode(input: string, fallbackName = ''): string {
  const cleaned = (input || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8);
  if (cleaned) return cleaned;

  const words = (fallbackName || '')
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, '')
    .split(/\s+/)
    .filter((w) => w && !['PT', 'KANTOR', 'CABANG', 'UNIT', 'SITE', 'AREA'].includes(w));

  if (words.length >= 2) {
    return words
      .slice(0, 3)
      .map((w) => w.charAt(0))
      .join('');
  }
  if (words.length === 1) {
    return words[0].slice(0, 4);
  }
  return 'KTR';
}

export function normalizeNikToken(nik: string): string {
  return (nik || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '')
    .replace(/[^A-Z0-9_-]/g, '');
}

export function buildLocationBarcodeCode(nik: string, branchCode: string): string {
  const b = normalizeBranchCode(branchCode);
  const n = normalizeNikToken(nik) || '001';
  return `SKB.${b}.${n}`;
}

export function isLocationTaggedCode(code: string | undefined | null): boolean {
  if (!code) return false;
  return /^SKB\.[A-Z0-9]{2,8}\.[A-Z0-9_-]+$/.test(code.trim().toUpperCase());
}

export function findLocationForEmployee(
  employee: Employee | null | undefined,
  mapLocations: MapLocation[]
): MapLocation | null {
  if (mapLocations.length === 0) return null;
  if (!employee) return mapLocations.find((l) => l.active) || mapLocations[0];

  const branchLower = (employee.branch || '').trim().toLowerCase();
  if (branchLower) {
    const exactName = mapLocations.find((l) => l.name.trim().toLowerCase() === branchLower);
    if (exactName) return exactName;

    const byCode = mapLocations.find(
      (l) => normalizeBranchCode(l.branchCode, l.name).toLowerCase() === branchLower
    );
    if (byCode) return byCode;

    const partial = mapLocations.find(
      (l) =>
        l.name.toLowerCase().includes(branchLower) ||
        branchLower.includes(l.name.toLowerCase())
    );
    if (partial) return partial;
  }

  // Fallback to branch code embedded inside employee.barcodeCode if present
  const parsed = parseLocationBarcodePayload(employee.barcodeCode || '');
  if (parsed.isTagged && parsed.branchCode) {
    const fromTag = mapLocations.find(
      (l) => normalizeBranchCode(l.branchCode, l.name) === parsed.branchCode
    );
    if (fromTag) return fromTag;
  }

  return null;
}

export function findLocationByBranchCode(
  branchCode: string,
  branchName: string,
  mapLocations: MapLocation[]
): MapLocation | null {
  const codeNorm = normalizeBranchCode(branchCode);
  if (codeNorm) {
    const exact = mapLocations.find(
      (l) => normalizeBranchCode(l.branchCode, l.name) === codeNorm
    );
    if (exact) return exact;
  }
  const nameLower = (branchName || '').trim().toLowerCase();
  if (nameLower) {
    const byName = mapLocations.find((l) => l.name.trim().toLowerCase() === nameLower);
    if (byName) return byName;
  }
  return null;
}

async function computeBarcodeIntegritySeal(payload: {
  code: string;
  nik: string;
  b: string;
  lat: number;
  lng: number;
  r: number;
  iat: number;
}): Promise<string> {
  const canonical = [
    'SKB-SEAL-V2',
    payload.code.trim().toUpperCase(),
    payload.nik.trim().toUpperCase(),
    payload.b.trim().toUpperCase(),
    payload.lat.toFixed(6),
    payload.lng.toFixed(6),
    String(Math.round(payload.r)),
    String(payload.iat),
  ].join('|');

  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const data = new TextEncoder().encode(canonical);
    const digest = await crypto.subtle.digest('SHA-256', data);
    const bytes = Array.from(new Uint8Array(digest));
    return bytes
      .slice(0, 8)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase();
  }

  // Fallback non-empty deterministic checksum if SubtleCrypto is unavailable
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < canonical.length; i++) {
    const c = canonical.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`.toUpperCase();
}

export async function verifyBarcodeQrSeal(parsed: ParsedBarcodeTag): Promise<boolean> {
  if (parsed.format !== 'qr-json' || parsed.version !== 2) return true;
  if (!parsed.sig || !parsed.iat || parsed.lat === null || parsed.lng === null || parsed.radiusMeters === null) {
    return false;
  }
  const expected = await computeBarcodeIntegritySeal({
    code: parsed.barcodeCode,
    nik: parsed.nik,
    b: parsed.branchCode,
    lat: parsed.lat,
    lng: parsed.lng,
    r: parsed.radiusMeters,
    iat: parsed.iat,
  });
  return expected === parsed.sig.toUpperCase();
}

export async function buildSignedLocationQrPayload(
  employee: Employee,
  location: MapLocation
): Promise<string> {
  const branchCode = normalizeBranchCode(location.branchCode, location.name);
  const code = isLocationTaggedCode(employee.barcodeCode)
    ? employee.barcodeCode.trim().toUpperCase()
    : buildLocationBarcodeCode(employee.nik, branchCode);
  const nik = employee.nik.trim().toUpperCase();
  const lat = Number(location.lat.toFixed(6));
  const lng = Number(location.lng.toFixed(6));
  const r = Math.max(20, Math.round(location.radiusMeters || 150));
  const iat = Math.floor(Date.now() / 1000);
  const sig = await computeBarcodeIntegritySeal({ code, nik, b: branchCode, lat, lng, r, iat });

  const payload: EncodedBarcodeQrPayload = {
    v: 2,
    code,
    nik,
    b: branchCode,
    loc: location.name.trim().slice(0, 48),
    lat,
    lng,
    r,
    iat,
    sig,
  };
  return JSON.stringify(payload);
}

export function buildLocationQrPayload(employee: Employee, location: MapLocation): string {
  const branchCode = normalizeBranchCode(location.branchCode, location.name);
  const code = isLocationTaggedCode(employee.barcodeCode)
    ? employee.barcodeCode.trim().toUpperCase()
    : buildLocationBarcodeCode(employee.nik, branchCode);

  const payload: EncodedBarcodeQrPayload = {
    v: 1,
    code,
    nik: employee.nik.trim().toUpperCase(),
    b: branchCode,
    loc: location.name.trim().slice(0, 48),
    lat: Number(location.lat.toFixed(6)),
    lng: Number(location.lng.toFixed(6)),
    r: Math.max(20, Math.round(location.radiusMeters || 150)),
  };
  return JSON.stringify(payload);
}

export function parseLocationBarcodePayload(rawInput: string): ParsedBarcodeTag {
  const raw = (rawInput || '').trim();
  if (!raw) {
    return {
      raw: '',
      format: 'legacy',
      version: 0,
      isTagged: false,
      barcodeCode: '',
      nik: '',
      branchCode: '',
      branchName: '',
      lat: null,
      lng: null,
      radiusMeters: null,
      iat: null,
      sig: null,
    };
  }

  // 1) Try JSON QR payload containing embedded coordinates (+ optional v2 integrity seal)
  if (raw.startsWith('{') && raw.endsWith('}')) {
    try {
      const obj = JSON.parse(raw) as Partial<EncodedBarcodeQrPayload>;
      if (obj && (obj.v === 1 || obj.v === 2) && obj.nik && obj.b) {
        const branchCode = normalizeBranchCode(String(obj.b));
        const nik = normalizeNikToken(String(obj.nik));
        const code = obj.code
          ? String(obj.code).trim().toUpperCase()
          : buildLocationBarcodeCode(nik, branchCode);
        const lat = typeof obj.lat === 'number' && Number.isFinite(obj.lat) ? obj.lat : null;
        const lng = typeof obj.lng === 'number' && Number.isFinite(obj.lng) ? obj.lng : null;
        const radiusMeters =
          typeof obj.r === 'number' && Number.isFinite(obj.r) && obj.r > 0
            ? Math.round(obj.r)
            : null;
        const iat =
          typeof obj.iat === 'number' && Number.isFinite(obj.iat) && obj.iat > 0
            ? Math.floor(obj.iat)
            : null;
        const sig = typeof obj.sig === 'string' && obj.sig.trim() ? obj.sig.trim().toUpperCase() : null;
        return {
          raw,
          format: 'qr-json',
          version: obj.v,
          isTagged: true,
          barcodeCode: code,
          nik,
          branchCode,
          branchName: obj.loc ? String(obj.loc) : '',
          lat,
          lng,
          radiusMeters,
          iat,
          sig,
        };
      }
    } catch {
      // Fall through to linear code parser
    }
  }

  // 2) Try structured Code128 / manual code: SKB.<BRANCH>.<NIK>
  const upper = raw.toUpperCase();
  const taggedMatch = upper.match(/^SKB\.([A-Z0-9]{2,8})\.([A-Z0-9_-]+)$/);
  if (taggedMatch) {
    return {
      raw,
      format: 'tagged-code',
      version: 0,
      isTagged: true,
      barcodeCode: upper,
      branchCode: taggedMatch[1],
      nik: taggedMatch[2],
      branchName: '',
      lat: null,
      lng: null,
      radiusMeters: null,
      iat: null,
      sig: null,
    };
  }

  // 3) Legacy untagged plain code or NIK
  return {
    raw,
    format: 'legacy',
    version: 0,
    isTagged: false,
    barcodeCode: upper,
    nik: upper,
    branchCode: '',
    branchName: '',
    lat: null,
    lng: null,
    radiusMeters: null,
    iat: null,
    sig: null,
  };
}

export type BarcodeVerificationResult =
  | {
      ok: true;
      employee: Employee;
      parsed: ParsedBarcodeTag;
      location: ResolvedBarcodeLocation;
      gps: GeoFix;
      distanceMeters: number;
    }
  | {
      ok: false;
      reason: string;
      logLabel: string;
      employee?: Employee;
      codeLabel: string;
    };

export function verifyBarcodeWithLocationTag(params: {
  rawInput: string;
  employees: Employee[];
  mapLocations: MapLocation[];
  gpsFix: GeoFix;
  enforceSelfEmail?: string | null; // set for Karyawan so they can only scan their own barcode
  qrSealValid?: boolean;
}): BarcodeVerificationResult {
  const { rawInput, employees, mapLocations, gpsFix, enforceSelfEmail, qrSealValid = true } = params;
  const parsed = parseLocationBarcodePayload(rawInput);

  if (!parsed.barcodeCode) {
    return {
      ok: false,
      reason: 'Masukkan atau pindai kode barcode terlebih dahulu.',
      logLabel: 'Kode kosong',
      codeLabel: '-',
    };
  }

  // Match employee by barcodeCode or NIK
  const employee = employees.find((e) => {
    const eCode = (e.barcodeCode || '').trim().toUpperCase();
    const eNik = (e.nik || '').trim().toUpperCase();
    if (eCode && eCode === parsed.barcodeCode) return true;
    if (parsed.nik && eNik === parsed.nik) return true;
    if (!parsed.isTagged && (eCode === parsed.raw.toUpperCase() || eNik === parsed.raw.toUpperCase())) {
      return true;
    }
    return false;
  });

  if (!employee) {
    return {
      ok: false,
      reason: `Barcode "${parsed.barcodeCode}" belum terdaftar atau belum dibuat oleh Admin di tab Karyawan.`,
      logLabel: 'Tidak terdaftar',
      codeLabel: parsed.barcodeCode,
    };
  }

  if (employee.status !== 'Aktif') {
    return {
      ok: false,
      reason: `Akses ditolak: Status ${employee.name} (${employee.nik}) saat ini "${employee.status}".`,
      logLabel: `Status ${employee.status}`,
      employee,
      codeLabel: parsed.barcodeCode,
    };
  }

  if (employee.barcodeActive === false) {
    return {
      ok: false,
      reason: `Kartu barcode ${employee.name} (${employee.nik}) sedang dinonaktifkan oleh Admin.`,
      logLabel: 'Kartu nonaktif',
      employee,
      codeLabel: parsed.barcodeCode,
    };
  }

  if (
    enforceSelfEmail &&
    (!employee.email || employee.email.trim().toLowerCase() !== enforceSelfEmail.trim().toLowerCase())
  ) {
    return {
      ok: false,
      reason: `Barcode ini milik ${employee.name} (${employee.nik}), bukan akun Anda. Gunakan Kartu Barcode lokasi milik Anda sendiri.`,
      logLabel: 'Bukan milik akun',
      employee,
      codeLabel: parsed.barcodeCode,
    };
  }

  // Must be a location-tagged barcode created by Admin
  if (!parsed.isTagged) {
    return {
      ok: false,
      reason: `Barcode "${parsed.barcodeCode}" belum memuat tag lokasi kantor. Minta Admin membuat Kartu Barcode Lokasi (format SKB.CABANG.NIK) di menu Barcode.`,
      logLabel: 'Tanpa tag lokasi',
      employee,
      codeLabel: parsed.barcodeCode,
    };
  }

  // Verify v2 SHA-256 integrity seal (rejects hand-edited QR JSON immediately)
  if (parsed.format === 'qr-json' && parsed.version === 2 && !qrSealValid) {
    return {
      ok: false,
      reason: 'Segel integritas QR Code tidak valid! Isi barcode terindikasi telah diubah atau dipalsukan. Gunakan kartu resmi dari Admin.',
      logLabel: 'QR dimodifikasi (segel invalid)',
      employee,
      codeLabel: parsed.barcodeCode,
    };
  }

  // Cross-check QR internal NIK & code consistency
  if (parsed.format === 'qr-json') {
    const expectedCode = buildLocationBarcodeCode(parsed.nik, parsed.branchCode);
    if (parsed.barcodeCode !== expectedCode || parsed.nik !== normalizeNikToken(employee.nik)) {
      return {
        ok: false,
        reason: 'Isi data NIK / kode pada QR Code tidak konsisten dengan data resmi karyawan (indikasi manipulasi barcode).',
        logLabel: 'QR tidak konsisten',
        employee,
        codeLabel: parsed.barcodeCode,
      };
    }
  }

  // Match the barcode's embedded code strictly against the employee's latest Admin-issued code
  if (
    isLocationTaggedCode(employee.barcodeCode) &&
    employee.barcodeCode.trim().toUpperCase() !== parsed.barcodeCode
  ) {
    return {
      ok: false,
      reason: `Kartu barcode lama (${parsed.barcodeCode}) tidak sesuai dengan barcode terbaru yang diterbitkan Admin (${employee.barcodeCode}). Unduh ulang kartu terbaru.`,
      logLabel: 'Barcode kedaluwarsa',
      employee,
      codeLabel: parsed.barcodeCode,
    };
  }

  // Authoritative location lookup: Admin's mapLocations is the SINGLE SOURCE OF TRUTH
  const matchedLoc = findLocationByBranchCode(parsed.branchCode, parsed.branchName, mapLocations);
  const assignedLoc = findLocationForEmployee(employee, mapLocations);

  if (!matchedLoc) {
    return {
      ok: false,
      reason: `Tag lokasi [${parsed.branchCode}] pada barcode tidak terdaftar di Map Tagging Admin. Sistem menolak koordinat yang hanya berasal dari isi barcode demi mencegah pemalsuan lokasi.`,
      logLabel: `Cabang tidak terdaftar (${parsed.branchCode})`,
      employee,
      codeLabel: parsed.barcodeCode,
    };
  }

  if (!matchedLoc.active) {
    return {
      ok: false,
      reason: `Lokasi kantor [${parsed.branchCode}] ${matchedLoc.name} sedang dinonaktifkan oleh Admin.`,
      logLabel: 'Lokasi nonaktif',
      employee,
      codeLabel: parsed.barcodeCode,
    };
  }

  if (assignedLoc) {
    const assignedCode = normalizeBranchCode(assignedLoc.branchCode, assignedLoc.name);
    if (assignedCode !== parsed.branchCode) {
      return {
        ok: false,
        reason: `Tag lokasi pada barcode [${parsed.branchCode}] berbeda dengan kantor penugasan karyawan [${assignedCode}] ${assignedLoc.name}. Minta Admin menerbitkan ulang Kartu Barcode.`,
        logLabel: `Beda cabang (${parsed.branchCode}≠${assignedCode})`,
        employee,
        codeLabel: parsed.barcodeCode,
      };
    }
  }

  // Reject tampered QR coordinates or enlarged radius compared against Admin's mapLocations
  if (parsed.format === 'qr-json') {
    if (parsed.lat !== null && parsed.lng !== null) {
      const qrToAdminDrift = haversineDistanceMeters(
        parsed.lat,
        parsed.lng,
        matchedLoc.lat,
        matchedLoc.lng
      );
      if (qrToAdminDrift > 25) {
        return {
          ok: false,
          reason: `Koordinat di dalam QR Code telah berubah (${qrToAdminDrift} m dari titik resmi Maps Admin). Minta Admin menerbitkan ulang Kartu Barcode terbaru.`,
          logLabel: `Tag QR diubah (${qrToAdminDrift}m)`,
          employee,
          codeLabel: parsed.barcodeCode,
        };
      }
    }
    if (
      parsed.radiusMeters !== null &&
      Math.abs(parsed.radiusMeters - Math.round(matchedLoc.radiusMeters)) > 5
    ) {
      return {
        ok: false,
        reason: `Radius di dalam QR Code (${parsed.radiusMeters} m) tidak sesuai dengan batas resmi Admin (${matchedLoc.radiusMeters} m). Gunakan Kartu Barcode terbaru dari Admin.`,
        logLabel: `Radius QR diubah (${parsed.radiusMeters}≠${matchedLoc.radiusMeters}m)`,
        employee,
        codeLabel: parsed.barcodeCode,
      };
    }
  }

  const targetLat = matchedLoc.lat;
  const targetLng = matchedLoc.lng;
  const targetRadius = Math.max(20, Math.round(matchedLoc.radiusMeters || 150));
  const targetName = matchedLoc.name || employee.branch || `Cabang ${parsed.branchCode}`;

  // Validate live GPS distance strictly against Admin's authoritative office location
  const dist = haversineDistanceMeters(gpsFix.lat, gpsFix.lng, targetLat, targetLng);
  if (dist > targetRadius) {
    return {
      ok: false,
      reason: `Di luar tag lokasi barcode! Posisi Anda ${dist} m dari [${parsed.branchCode}] ${targetName} (batas radius ${targetRadius} m). Absen ditolak.`,
      logLabel: `Luar radius (${dist}m > ${targetRadius}m)`,
      employee,
      codeLabel: parsed.barcodeCode,
    };
  }

  return {
    ok: true,
    employee,
    parsed,
    location: {
      branchCode: parsed.branchCode,
      name: targetName,
      lat: targetLat,
      lng: targetLng,
      radiusMeters: targetRadius,
      sourceLocation: matchedLoc,
    },
    gps: gpsFix,
    distanceMeters: dist,
  };
}
