import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  LogIn,
  LogOut,
  MapPin,
  Navigation,
  ScanBarcode,
  UserCheck,
} from 'lucide-react';
import {
  AttendanceMethod,
  AttendanceRecord,
  Employee,
  MapLocation,
  OfficeSettings,
  ShiftSchedule,
  UserRole,
} from '../types/attendance';
import {
  computeLateStatus,
  formatDateLongID,
  formatDistance,
  formatTimeWIB,
  getCurrentGPSPosition,
  GeoFix,
  haversineDistanceMeters,
  todayISO,
} from '../lib/geo';

interface AbsenViewProps {
  currentUserEmail: string;
  currentUserName: string;
  effectiveRole: UserRole;
  employees: Employee[];
  attendance: AttendanceRecord[];
  mapLocations: MapLocation[];
  shifts?: ShiftSchedule[];
  settings: OfficeSettings;
  onClockIn: (payload: {
    employee: { nik: string; name: string; email: string; division: string };
    method: AttendanceMethod;
    locationLabel: string;
    lat: number | null;
    lng: number | null;
    distanceMeters: number | null;
    inGeofence: boolean;
    barcodeVerified: boolean;
    note: string;
  }) => Promise<void>;
  onClockOut: (recordId: string, note: string) => Promise<void>;
}

export function AbsenView({
  currentUserEmail,
  currentUserName,
  effectiveRole,
  employees,
  attendance,
  mapLocations,
  shifts = [],
  settings,
  onClockIn,
  onClockOut,
}: AbsenViewProps) {
  const [now, setNow] = useState(() => new Date());
  const [selectedEmpId, setSelectedEmpId] = useState<string>('');
  const [note, setNote] = useState('');
  const [gpsFix, setGpsFix] = useState<GeoFix | null>(null);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const selfEmployee = useMemo(() => {
    const match = employees.find(
      (e) => e.email.toLowerCase() === currentUserEmail.toLowerCase()
    );
    if (match) return match;
    return {
      id: 'self',
      nik: 'SKB-USR-001',
      name: currentUserName,
      email: currentUserEmail,
      phone: '',
      division: 'Operasional',
      position: effectiveRole === 'admin' ? 'Administrator' : 'Karyawan',
      role: effectiveRole,
      status: 'Aktif' as const,
      shift: `${settings.shiftStart} - ${settings.shiftEnd}`,
      branch: mapLocations[0]?.name || '',
      barcodeActive: true,
      barcodeCode: 'SKB-USR-001',
      updatedAt: '',
      updatedBy: '',
      source: 'app' as const,
    };
  }, [employees, currentUserEmail, currentUserName, effectiveRole, settings, mapLocations]);

  const activeEmployee = useMemo(() => {
    if (effectiveRole === 'admin' && selectedEmpId) {
      const found = employees.find((e) => e.id === selectedEmpId);
      if (found) return found;
    }
    return selfEmployee;
  }, [effectiveRole, selectedEmpId, employees, selfEmployee]);

  const today = todayISO(now);
  const currentTime = formatTimeWIB(now);
  const activeShiftSchedule = useMemo(() => {
    const label = (activeEmployee.shift || '').trim().toLowerCase();
    return (
      shifts.find(
        (s) =>
          `${s.clockIn} - ${s.clockOut}`.toLowerCase() === label ||
          s.name.toLowerCase() === label ||
          s.code.toLowerCase() === label ||
          (label && label.startsWith(s.clockIn))
      ) || null
    );
  }, [shifts, activeEmployee.shift]);
  const shiftStartEff = activeShiftSchedule?.clockIn || settings.shiftStart;
  const shiftEndEff = activeShiftSchedule?.clockOut || settings.shiftEnd;
  const toleranceEff = activeShiftSchedule?.lateToleranceMinutes ?? settings.lateToleranceMinutes;
  const liveLateStatus = computeLateStatus(currentTime, shiftStartEff, toleranceEff);

  const todayRecord = useMemo(() => {
    return (
      attendance.find(
        (r) =>
          r.date === today &&
          ((r.email && r.email.toLowerCase() === activeEmployee.email.toLowerCase()) ||
            (r.nik && activeEmployee.nik && r.nik === activeEmployee.nik))
      ) || null
    );
  }, [attendance, today, activeEmployee]);

  const nearestLocation = useMemo(() => {
    const activeLocs = mapLocations.filter((l) => l.active);
    if (activeLocs.length === 0) return null;
    const assigned = activeEmployee.branch
      ? activeLocs.find((l) => l.name.toLowerCase() === activeEmployee.branch.toLowerCase())
      : undefined;
    if (!gpsFix) {
      return { loc: assigned || activeLocs[0], distance: null as number | null, inRadius: true };
    }
    let best = assigned || activeLocs[0];
    let bestDist = haversineDistanceMeters(gpsFix.lat, gpsFix.lng, best.lat, best.lng);
    for (let i = 0; i < activeLocs.length; i++) {
      const d = haversineDistanceMeters(
        gpsFix.lat,
        gpsFix.lng,
        activeLocs[i].lat,
        activeLocs[i].lng
      );
      if (d < bestDist) {
        best = activeLocs[i];
        bestDist = d;
      }
    }
    return {
      loc: best,
      distance: bestDist,
      inRadius: bestDist <= best.radiusMeters,
    };
  }, [mapLocations, gpsFix, activeEmployee.branch]);

  const handleReadGps = async () => {
    setGpsLoading(true);
    setGpsError(null);
    try {
      const fix = await getCurrentGPSPosition();
      setGpsFix(fix);
    } catch (err) {
      setGpsError(err instanceof Error ? err.message : 'Gagal mengambil lokasi GPS.');
    } finally {
      setGpsLoading(false);
    }
  };

  const handleClockInSubmit = async () => {
    setSubmitting(true);
    setFeedback(null);
    try {
      await onClockIn({
        employee: {
          nik: activeEmployee.nik,
          name: activeEmployee.name,
          email: activeEmployee.email,
          division: activeEmployee.division,
        },
        method: gpsFix ? 'map' : 'absen',
        locationLabel: nearestLocation?.loc.name || '',
        lat: gpsFix?.lat ?? null,
        lng: gpsFix?.lng ?? null,
        distanceMeters: nearestLocation?.distance ?? null,
        inGeofence: nearestLocation ? nearestLocation.inRadius : true,
        barcodeVerified: false,
        note: note.trim(),
      });
      setNote('');
      setFeedback({
        type: 'ok',
        text: `Absen masuk tercatat untuk ${activeEmployee.name} pukul ${currentTime} WIB (${liveLateStatus}).`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mencatat absen masuk.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleClockOutSubmit = async () => {
    if (!todayRecord) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      await onClockOut(todayRecord.id, note.trim());
      setNote('');
      setFeedback({
        type: 'ok',
        text: `Absen pulang tercatat untuk ${activeEmployee.name} pukul ${currentTime} WIB.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mencatat absen pulang.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const personalHistory = useMemo(() => {
    return [...attendance]
      .filter(
        (r) =>
          (r.email && r.email.toLowerCase() === activeEmployee.email.toLowerCase()) ||
          (r.nik && activeEmployee.nik && r.nik === activeEmployee.nik)
      )
      .sort((a, b) => `${b.date} ${b.clockIn}`.localeCompare(`${a.date} ${a.clockIn}`))
      .slice(0, 8);
  }, [attendance, activeEmployee]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#D4AF37]/25 pb-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#F8F6F0]">Absen In &amp; Out</h1>
          <p className="mt-1 text-sm text-[#A9A18E]">
            {formatDateLongID(now)} · {activeShiftSchedule ? `${activeShiftSchedule.name} ` : 'Shift '}
            {shiftStartEff} – {shiftEndEff} WIB
          </p>
        </div>
        {effectiveRole === 'admin' && employees.length > 0 && (
          <div className="w-full sm:w-72">
            <label htmlFor="emp-select" className="block text-xs text-[#A9A18E]">
              Mode Kiosk Admin (Pilih Karyawan)
            </label>
            <select
              id="emp-select"
              value={selectedEmpId}
              onChange={(e) => setSelectedEmpId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#D4AF37]/35 bg-[#12100c] px-3 py-2 text-sm text-[#F8F6F0] focus:border-[#F5D87D] focus:outline-none"
            >
              <option value="">Akun Saya ({selfEmployee.name})</option>
              {employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.nik} — {emp.name} ({emp.division})
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Main Clock Terminal */}
        <section className="gold-surface-strong rounded-2xl p-6 sm:p-8 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#D4AF37]/40 bg-[#1B170E] text-[#F5D87D]">
                <UserCheck className="h-5 w-5" />
              </div>
              <div>
                <p className="text-base font-semibold text-[#F8F6F0]">{activeEmployee.name}</p>
                <p className="text-xs text-[#A9A18E]">
                  {activeEmployee.nik} · {activeEmployee.division} · {activeEmployee.position}
                </p>
              </div>
            </div>
            <span className="font-mono-tabular text-xs text-[#E8C352]">
              {liveLateStatus === 'Hadir'
                ? 'Dalam Jam Tepat Waktu'
                : 'Melewati Toleransi Masuk'}
            </span>
          </div>

          <div className="mt-8 rounded-xl border border-[#D4AF37]/30 bg-[#0A0907] p-6 text-center">
            <p className="text-xs text-[#A9A18E]">Waktu Server WIB Saat Ini</p>
            <p className="mt-2 font-mono-tabular text-4xl font-bold tracking-wider gold-text-gradient sm:text-5xl">
              {currentTime}
            </p>
            <p className="mt-2 text-xs text-[#A9A18E]">
              Batas masuk: {shiftStartEff} WIB (+{toleranceEff} menit toleransi)
            </p>
          </div>

          {/* GPS optional verification strip */}
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#D4AF37]/25 bg-[#0C0B08] p-4">
            <div className="flex items-start gap-3">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#F2CA52]" />
              <div>
                <p className="text-xs font-medium text-[#F8F6F0]">
                  {nearestLocation ? nearestLocation.loc.name : 'Lokasi Belum Diatur'}
                </p>
                <p className="mt-0.5 font-mono-tabular text-xs text-[#A9A18E]">
                  {gpsFix
                    ? `${gpsFix.lat}, ${gpsFix.lng} · Jarak ${formatDistance(
                        nearestLocation?.distance ?? null
                      )} (${nearestLocation?.inRadius ? 'Dalam Radius' : 'Luar Radius'})`
                    : 'GPS opsional — klik Ambil Lokasi untuk verifikasi Map Tagging'}
                </p>
                {gpsError && <p className="mt-1 text-xs text-red-400">{gpsError}</p>}
              </div>
            </div>
            <button
              type="button"
              onClick={handleReadGps}
              disabled={gpsLoading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4AF37]/40 px-3 py-1.5 text-xs font-medium text-[#F5D87D] transition-colors hover:bg-white/5 whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <Navigation className={`h-3.5 w-3.5 ${gpsLoading ? 'animate-spin' : ''}`} />
              {gpsLoading ? 'Membaca GPS...' : 'Ambil Lokasi'}
            </button>
          </div>

          {/* Note input */}
          <div className="mt-5">
            <label htmlFor="absen-note" className="block text-xs font-medium text-[#CFC8B8]">
              Catatan Kehadiran (opsional)
            </label>
            <input
              id="absen-note"
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Contoh: Dinas luar, shift pagi, lembur..."
              className="mt-1.5 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3.5 py-2.5 text-sm text-[#F8F6F0] placeholder:text-[#787060] focus:border-[#F5D87D] focus:outline-none"
            />
          </div>

          {/* Action buttons */}
          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={handleClockInSubmit}
              disabled={submitting || Boolean(todayRecord)}
              className="gold-btn flex items-center justify-center gap-2 rounded-xl px-5 py-3.5 text-sm whitespace-nowrap"
            >
              <LogIn className="h-4 w-4" />
              {todayRecord ? 'Sudah Absen Masuk' : submitting ? 'Menyimpan...' : 'Absen Masuk (IN)'}
            </button>
            <button
              type="button"
              onClick={handleClockOutSubmit}
              disabled={submitting || !todayRecord || Boolean(todayRecord.clockOut)}
              className="flex items-center justify-center gap-2 rounded-xl border border-[#D4AF37]/45 bg-[#1B170E] px-5 py-3.5 text-sm font-semibold text-[#F5D87D] transition-colors hover:bg-[#262013] whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-40"
            >
              <LogOut className="h-4 w-4" />
              {todayRecord?.clockOut
                ? 'Sudah Absen Pulang'
                : submitting
                ? 'Menyimpan...'
                : 'Absen Pulang (OUT)'}
            </button>
          </div>

          {feedback && (
            <div
              className={`mt-4 flex items-center gap-2 rounded-lg border px-3.5 py-2.5 text-xs ${
                feedback.type === 'ok'
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                  : 'border-red-500/40 bg-red-500/10 text-red-300'
              }`}
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{feedback.text}</span>
            </div>
          )}
        </section>

        {/* Today Status & Personal History */}
        <section className="space-y-6 lg:col-span-5">
          <div className="gold-surface rounded-2xl p-6">
            <h2 className="font-display text-base font-semibold text-[#F5D87D]">
              Status Hari Ini
            </h2>
            {todayRecord ? (
              <div className="mt-4 space-y-3 text-sm">
                <div className="flex items-center justify-between border-b border-[#D4AF37]/15 pb-2.5">
                  <span className="text-[#A9A18E]">Status</span>
                  <span
                    className={`font-semibold ${
                      todayRecord.status === 'Hadir'
                        ? 'text-emerald-400'
                        : todayRecord.status === 'Terlambat'
                        ? 'text-amber-400'
                        : 'text-[#F8F6F0]'
                    }`}
                  >
                    {todayRecord.status}
                  </span>
                </div>
                <div className="flex items-center justify-between border-b border-[#D4AF37]/15 pb-2.5">
                  <span className="text-[#A9A18E]">Jam Masuk</span>
                  <span className="font-mono-tabular font-semibold text-[#F8F6F0]">
                    {todayRecord.clockIn} WIB
                  </span>
                </div>
                <div className="flex items-center justify-between border-b border-[#D4AF37]/15 pb-2.5">
                  <span className="text-[#A9A18E]">Jam Pulang</span>
                  <span className="font-mono-tabular font-semibold text-[#F8F6F0]">
                    {todayRecord.clockOut ? `${todayRecord.clockOut} WIB` : 'Belum Pulang'}
                  </span>
                </div>
                <div className="flex items-center justify-between border-b border-[#D4AF37]/15 pb-2.5">
                  <span className="text-[#A9A18E]">Metode</span>
                  <span className="inline-flex items-center gap-1.5 text-[#F5D87D]">
                    {todayRecord.method === 'barcode' ? (
                      <>
                        <ScanBarcode className="h-3.5 w-3.5" /> Barcode
                      </>
                    ) : todayRecord.method === 'map' ? (
                      <>
                        <MapPin className="h-3.5 w-3.5" /> Map Tagging
                      </>
                    ) : (
                      <>
                        <Clock className="h-3.5 w-3.5" /> Absen In/Out
                      </>
                    )}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#A9A18E]">Lokasi</span>
                  <span className="text-right text-xs text-[#E5DEC9]">
                    {todayRecord.locationLabel}
                  </span>
                </div>
              </div>
            ) : (
              <p className="mt-4 text-sm text-[#A9A18E]">
                Belum ada absen masuk hari ini untuk <strong className="text-[#F8F6F0]">{activeEmployee.name}</strong>.
              </p>
            )}
          </div>

          <div className="gold-surface rounded-2xl p-6">
            <h2 className="font-display text-base font-semibold text-[#F8F6F0]">
              Riwayat Terakhir ({activeEmployee.nik})
            </h2>
            {personalHistory.length === 0 ? (
              <p className="mt-3 text-xs text-[#9C9482]">Belum ada catatan riwayat absen.</p>
            ) : (
              <div className="mt-3 divide-y divide-[#D4AF37]/15">
                {personalHistory.map((r) => (
                  <div key={r.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                    <div>
                      <p className="font-medium text-[#F8F6F0]">{r.date}</p>
                      <p className="text-[#A9A18E]">{r.locationLabel}</p>
                    </div>
                    <div className="text-right">
                      <p className="font-mono-tabular text-[#F5D87D]">
                        {r.clockIn} – {r.clockOut || '--:--'}
                      </p>
                      <p
                        className={
                          r.status === 'Hadir'
                            ? 'text-emerald-400'
                            : r.status === 'Terlambat'
                            ? 'text-amber-400'
                            : 'text-[#A9A18E]'
                        }
                      >
                        {r.status}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
