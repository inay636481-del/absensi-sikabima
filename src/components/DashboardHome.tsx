import { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowRight,
  ChevronRight,
  Clock,
  MapPin,
  RefreshCw,
  ScanBarcode,
  Table2,
  Users,
} from 'lucide-react';
import {
  AttendanceRecord,
  Employee,
  MapLocation,
  NavSection,
  OfficeSettings,
  SheetConnection,
  UserRole,
} from '../types/attendance';
import { formatDateLongID, getWIBDate, pad2, todayISO } from '../lib/geo';
import { SikabimaLogo } from './SikabimaLogo';

interface DashboardHomeProps {
  userName: string;
  effectiveRole: UserRole;
  employees: Employee[];
  attendance: AttendanceRecord[];
  mapLocations: MapLocation[];
  settings: OfficeSettings;
  sheetConnection: SheetConnection | null;
  todayUserRecord: AttendanceRecord | null;
  onNavigate: (section: NavSection) => void;
  onSyncNow: () => void;
  isSyncing: boolean;
}

export function DashboardHome({
  userName,
  effectiveRole,
  employees,
  attendance,
  mapLocations,
  settings,
  sheetConnection,
  todayUserRecord,
  onNavigate,
  onSyncNow,
  isSyncing,
}: DashboardHomeProps) {
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const wib = getWIBDate(now);
  const hh = pad2(wib.getHours());
  const mm = pad2(wib.getMinutes());
  const ss = pad2(wib.getSeconds());
  const today = todayISO(now);

  const stats = useMemo(() => {
    const adminCount = employees.filter((e) => e.role === 'admin').length;
    const empCount = employees.filter((e) => e.role === 'karyawan').length;
    const activeBarcodeCount = employees.filter((e) => e.barcodeActive !== false && e.status === 'Aktif').length;
    const todayRecords = attendance.filter((a) => a.date === today);
    const hadirToday = todayRecords.filter((a) => a.status === 'Hadir').length;
    const terlambatToday = todayRecords.filter((a) => a.status === 'Terlambat').length;
    const mapTaggedToday = todayRecords.filter((a) => a.lat !== null && a.lng !== null).length;
    const barcodeVerifiedToday = todayRecords.filter((a) => a.barcodeVerified || a.method === 'barcode').length;
    const totalEmployees = Math.max(employees.filter((e) => e.status === 'Aktif').length, 1);
    const presentPct = Math.min(100, Math.round(((hadirToday + terlambatToday) / totalEmployees) * 100));
    const barcodePct =
      employees.length > 0 ? Math.min(100, Math.round((activeBarcodeCount / employees.length) * 100)) : 0;

    return {
      adminCount,
      empCount,
      activeBarcodeCount,
      barcodePct,
      todayTotal: todayRecords.length,
      hadirToday,
      terlambatToday,
      mapTaggedToday,
      barcodeVerifiedToday,
      presentPct,
    };
  }, [employees, attendance, today]);

  const weeklyChartData = useMemo(() => {
    const dayLabels = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
    const buckets: { label: string; iso: string; Hadir: number; Terlambat: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now.getTime() - i * 86400000);
      const dw = getWIBDate(d);
      const iso = `${dw.getFullYear()}-${pad2(dw.getMonth() + 1)}-${pad2(dw.getDate())}`;
      const dayRecords = attendance.filter((a) => a.date === iso);
      buckets.push({
        label: `${dayLabels[dw.getDay()]} ${dw.getDate()}`,
        iso,
        Hadir: dayRecords.filter((r) => r.status === 'Hadir').length,
        Terlambat: dayRecords.filter((r) => r.status === 'Terlambat').length,
      });
    }
    return buckets;
  }, [attendance, now]);

  const recentRecords = useMemo(() => {
    return [...attendance]
      .sort((a, b) => `${b.date} ${b.clockIn}`.localeCompare(`${a.date} ${a.clockIn}`))
      .slice(0, 5);
  }, [attendance]);

  return (
    <div className="space-y-6">
      {/* Hero Banner matching SIKABIMA reference layout */}
      <section className="relative overflow-hidden rounded-2xl border border-[#D4AF37]/45 bg-[#100E0A]">
        <div className="grid items-stretch lg:grid-cols-12">
          <div className="relative z-10 flex flex-col justify-center gap-4 p-6 sm:p-8 lg:col-span-7">
            <div className="flex flex-wrap items-center gap-4">
              <SikabimaLogo size={64} showText={false} />
              <div>
                <h1 className="font-display text-2xl font-bold tracking-wide gold-text-gradient sm:text-3xl [text-wrap:balance]">
                  {settings.companyName}
                </h1>
                <p className="mt-1 text-sm italic text-[#D5C9AA]">
                  Disiplin Waktu, Akurasi Lokasi, Integritas Kerja
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[#C6BFA8]">
              <span>
                Halo, <strong className="text-[#F8F6F0]">{userName}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>Peran: {effectiveRole === 'admin' ? 'Admin' : 'Karyawan'}</span>
              <span aria-hidden="true">·</span>
              <span>
                Shift {settings.shiftStart} – {settings.shiftEnd} WIB
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => onNavigate('absen')}
                className="gold-btn inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-sm whitespace-nowrap shrink-0"
              >
                <Clock className="h-4 w-4" />
                {!todayUserRecord
                  ? 'Absen Masuk Sekarang'
                  : !todayUserRecord.clockOut
                  ? 'Absen Pulang Sekarang'
                  : 'Lihat Status Absen'}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('gsheet')}
                className="inline-flex items-center gap-2 rounded-lg border border-[#D4AF37]/40 bg-[#1A160E] px-4 py-2.5 text-sm font-medium text-[#F5D87D] transition-colors hover:bg-[#241E12] whitespace-nowrap shrink-0"
              >
                <Table2 className="h-4 w-4" />
                {sheetConnection ? 'Kelola Google Sheets' : 'Hubungkan Google Sheets'}
              </button>
            </div>
          </div>

          <div className="relative min-h-[190px] lg:col-span-5 lg:min-h-[240px]">
            <img
              src="/src/assets/images/sikabima_hq_banner_1798089111107.jpg"
              alt="Gedung Kantor PT Sigap Karya Bintang Marunda"
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#100E0A] via-[#100E0A]/45 to-transparent" />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#100E0A]/75 via-transparent to-transparent" />
          </div>
        </div>
      </section>

      {/* Main 2-column split inspired by middle screen of reference */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left column: Live Clock Tiles + Quick Progress */}
        <div className="space-y-6 lg:col-span-7">
          <div className="gold-surface rounded-2xl p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-semibold text-[#F8F6F0]">
                  Waktu Operasional &amp; Kehadiran
                </h2>
                <p className="mt-0.5 text-xs text-[#A9A18E]">{formatDateLongID(now)}</p>
              </div>
              <span className="font-mono-tabular text-xs text-[#E8C352]">
                Toleransi terlambat {settings.lateToleranceMinutes} menit
              </span>
            </div>

            {/* 4 iconic Gold-bordered digital clock tiles */}
            <div className="mt-5 grid grid-cols-4 gap-3">
              {[
                { value: hh, label: 'Jam' },
                { value: mm, label: 'Menit' },
                { value: ss, label: 'Detik' },
                { value: 'WIB', label: 'Zona' },
              ].map((tile) => (
                <div
                  key={tile.label}
                  className="flex flex-col items-center justify-center rounded-xl border border-[#D4AF37]/40 bg-[#0A0907] py-4"
                >
                  <span className="font-mono-tabular text-2xl font-bold text-[#F5D87D] sm:text-3xl">
                    {tile.value}
                  </span>
                  <span className="mt-1 text-xs text-[#A9A18E]">{tile.label}</span>
                </div>
              ))}
            </div>

            {/* Attendance & Biometric progress bars */}
            <div className="mt-6 space-y-4">
              <div>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[#E8E2D4]">Kehadiran Hari Ini</span>
                  <span className="font-mono-tabular text-[#F5D87D]">
                    {stats.hadirToday + stats.terlambatToday} / {employees.filter((e) => e.status === 'Aktif').length || 0} ({stats.presentPct}%)
                  </span>
                </div>
                <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-[#242018]">
                  <div
                    className="gold-progress-fill h-full rounded-full transition-all duration-300"
                    style={{ width: `${stats.presentPct}%` }}
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[#E8E2D4]">Kartu Barcode Karyawan Aktif</span>
                  <span className="font-mono-tabular text-[#F5D87D]">
                    {stats.activeBarcodeCount} / {employees.length} ({stats.barcodePct}%)
                  </span>
                </div>
                <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-[#242018]">
                  <div
                    className="gold-progress-fill h-full rounded-full transition-all duration-300"
                    style={{ width: `${stats.barcodePct}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* 7-day trend chart */}
          <div className="gold-surface rounded-2xl p-6">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-base font-semibold text-[#F8F6F0]">
                  Tren Kehadiran 7 Hari Terakhir
                </h2>
                <p className="mt-0.5 text-xs text-[#A9A18E]">
                  Rekap hadir tepat waktu dan terlambat dari data tersinkron
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('laporan')}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#F2CA52] hover:underline whitespace-nowrap shrink-0"
              >
                Laporan Lengkap
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="mt-4 h-56 w-full">
              {attendance.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center rounded-xl border border-dashed border-[#D4AF37]/25 bg-[#0A0907] px-4 text-center">
                  <p className="text-sm font-medium text-[#D8D1C0]">Belum ada catatan absensi</p>
                  <p className="mt-1 text-xs text-[#9C9482]">
                    Lakukan Absen In/Out atau tarik data dari Google Sheets untuk melihat grafik.
                  </p>
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={weeklyChartData} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                    <CartesianGrid stroke="rgba(212,175,55,0.12)" strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="label" tick={{ fill: '#A9A18E', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{ fill: '#A9A18E', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#14120e',
                        borderColor: 'rgba(212,175,55,0.45)',
                        borderRadius: '10px',
                        color: '#F8F6F0',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="Hadir" fill="#D4AF37" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="Terlambat" fill="#9A5B13" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>
        </div>

        {/* Right column: Quick Access tiles + Google Sheets status + Summary */}
        <div className="space-y-6 lg:col-span-5">
          {/* Quick Access Grid (tribute to "Akses Cepat" in reference) */}
          <div className="gold-surface rounded-2xl p-6">
            <h2 className="font-display text-base font-semibold text-[#F5D87D]">Akses Cepat</h2>
            <div className="mt-4 grid grid-cols-3 gap-3">
              <button
                type="button"
                onClick={() => onNavigate('absen')}
                className="flex flex-col items-center justify-center gap-2 rounded-xl border border-[#D4AF37]/30 bg-[#0A0907] p-4 text-center transition-colors hover:border-[#F5D87D] hover:bg-[#1B170E]"
              >
                <Clock className="h-6 w-6 text-[#F2CA52]" />
                <span className="text-xs font-medium text-[#F8F6F0]">Absen In/Out</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('map')}
                className="flex flex-col items-center justify-center gap-2 rounded-xl border border-[#D4AF37]/30 bg-[#0A0907] p-4 text-center transition-colors hover:border-[#F5D87D] hover:bg-[#1B170E]"
              >
                <MapPin className="h-6 w-6 text-[#F2CA52]" />
                <span className="text-xs font-medium text-[#F8F6F0]">Map Tagging</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('barcode')}
                className="flex flex-col items-center justify-center gap-2 rounded-xl border border-[#D4AF37]/30 bg-[#0A0907] p-4 text-center transition-colors hover:border-[#F5D87D] hover:bg-[#1B170E]"
              >
                <ScanBarcode className="h-6 w-6 text-[#F2CA52]" />
                <span className="text-xs font-medium text-[#F8F6F0]">Barcode</span>
              </button>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-3 border-t border-[#D4AF37]/20 pt-5">
              <div>
                <p className="text-xs text-[#A9A18E]">Karyawan Aktif</p>
                <p className="mt-1 font-mono-tabular text-2xl font-bold text-[#F8F6F0]">
                  {stats.empCount}
                  <span className="ml-1 text-xs font-normal text-[#A9A18E]">/ {settings.maxEmployees}</span>
                </p>
              </div>
              <div>
                <p className="text-xs text-[#A9A18E]">Skema Admin</p>
                <p className="mt-1 font-mono-tabular text-2xl font-bold text-[#F5D87D]">
                  {stats.adminCount}
                  <span className="ml-1 text-xs font-normal text-[#A9A18E]">/ {settings.maxAdmins}</span>
                </p>
              </div>
              <div>
                <p className="text-xs text-[#A9A18E]">Titik Geofence</p>
                <p className="mt-1 font-mono-tabular text-xl font-semibold text-[#F8F6F0]">
                  {mapLocations.filter((l) => l.active).length} Lokasi
                </p>
              </div>
              <div>
                <p className="text-xs text-[#A9A18E]">Terlambat Hari Ini</p>
                <p className="mt-1 font-mono-tabular text-xl font-semibold text-amber-400">
                  {stats.terlambatToday} Org
                </p>
              </div>
            </div>
          </div>

          {/* Google Sheets 2-Way Card */}
          <div className="gold-surface rounded-2xl p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-semibold text-[#F8F6F0]">
                  Koneksi Google Sheets
                </h2>
                <p className="mt-1 text-xs text-[#A9A18E]">
                  {sheetConnection
                    ? sheetConnection.title
                    : 'Belum ada spreadsheet terhubung'}
                </p>
              </div>
              <Table2 className="h-5 w-5 shrink-0 text-[#F2CA52]" />
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              {sheetConnection ? (
                <>
                  <button
                    type="button"
                    onClick={onSyncNow}
                    disabled={isSyncing}
                    className="gold-btn inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs whitespace-nowrap shrink-0"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                    {isSyncing ? 'Menyinkronkan...' : 'Sinkron 2 Arah'}
                  </button>
                  <a
                    href={sheetConnection.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4AF37]/35 px-3.5 py-2 text-xs font-medium text-[#F5D87D] hover:bg-white/5 whitespace-nowrap shrink-0"
                  >
                    Buka Spreadsheet
                    <ArrowRight className="h-3.5 w-3.5" />
                  </a>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => onNavigate('gsheet')}
                  className="gold-btn inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs whitespace-nowrap shrink-0"
                >
                  Buat atau Hubungkan Sheet
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Recent attendance */}
          <div className="gold-surface rounded-2xl p-6">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-[#F8F6F0]">
                Aktivitas Terbaru
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('karyawan')}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#F2CA52] hover:underline whitespace-nowrap shrink-0"
              >
                <Users className="h-3.5 w-3.5" />
                Direktori
              </button>
            </div>

            {recentRecords.length === 0 ? (
              <p className="mt-4 text-xs text-[#9C9482]">
                Belum ada catatan masuk atau pulang. Mulailah dari menu Absen In/Out atau sinkronkan
                dari Google Sheets.
              </p>
            ) : (
              <div className="mt-4 divide-y divide-[#D4AF37]/15">
                {recentRecords.map((rec) => (
                  <div key={rec.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-[#F8F6F0]">
                        {rec.employeeName}
                      </p>
                      <p className="mt-0.5 text-xs text-[#A9A18E]">
                        {rec.date} · {rec.method === 'barcode' ? 'Barcode' : rec.method === 'map' ? 'Map Tag' : 'Absen'} · {rec.locationLabel}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-mono-tabular text-xs font-semibold text-[#F5D87D]">
                        {rec.clockIn}{rec.clockOut ? ` – ${rec.clockOut}` : ''}
                      </p>
                      <p
                        className={`mt-0.5 text-xs ${
                          rec.status === 'Hadir'
                            ? 'text-emerald-400'
                            : rec.status === 'Terlambat'
                            ? 'text-amber-400'
                            : 'text-[#A9A18E]'
                        }`}
                      >
                        {rec.status}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
