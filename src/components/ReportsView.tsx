import { useMemo, useState } from 'react';
import {
  Download,
  Edit3,
  Lock,
  Search,
  Trash2,
} from 'lucide-react';
import {
  AttendanceMethod,
  AttendanceRecord,
  AttendanceStatus,
  UserRole,
} from '../types/attendance';
import { downloadCSV, formatDistance } from '../lib/geo';

interface ReportsViewProps {
  effectiveRole: UserRole;
  currentUserEmail: string;
  attendance: AttendanceRecord[];
  onSaveAttendance: (rec: AttendanceRecord) => void;
  onDeleteAttendance: (rec: AttendanceRecord) => void;
}

export function ReportsView({
  effectiveRole,
  currentUserEmail,
  attendance,
  onSaveAttendance,
  onDeleteAttendance,
}: ReportsViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | AttendanceStatus>('all');
  const [methodFilter, setMethodFilter] = useState<'all' | AttendanceMethod>('all');
  const [dateFilter, setDateFilter] = useState('');
  const [editing, setEditing] = useState<AttendanceRecord | null>(null);

  const visibleRecords = useMemo(() => {
    const base =
      effectiveRole === 'admin'
        ? attendance
        : attendance.filter(
            (r) => !r.email || r.email.toLowerCase() === currentUserEmail.toLowerCase()
          );

    const q = search.trim().toLowerCase();
    return [...base]
      .filter((r) => {
        if (statusFilter !== 'all' && r.status !== statusFilter) return false;
        if (methodFilter !== 'all' && r.method !== methodFilter) return false;
        if (dateFilter && r.date !== dateFilter) return false;
        if (!q) return true;
        return (
          r.employeeName.toLowerCase().includes(q) ||
          r.nik.toLowerCase().includes(q) ||
          r.division.toLowerCase().includes(q) ||
          r.locationLabel.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => `${b.date} ${b.clockIn}`.localeCompare(`${a.date} ${a.clockIn}`));
  }, [attendance, effectiveRole, currentUserEmail, search, statusFilter, methodFilter, dateFilter]);

  const counts = useMemo(() => {
    return {
      total: visibleRecords.length,
      hadir: visibleRecords.filter((r) => r.status === 'Hadir').length,
      terlambat: visibleRecords.filter((r) => r.status === 'Terlambat').length,
      izinSakit: visibleRecords.filter((r) => r.status === 'Izin' || r.status === 'Sakit').length,
    };
  }, [visibleRecords]);

  const handleExport = () => {
    downloadCSV(
      `sikabima-laporan-absensi-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        'NIK',
        'Nama',
        'Divisi',
        'Tanggal',
        'Jam Masuk',
        'Jam Pulang',
        'Metode',
        'Status',
        'Lokasi',
        'Lat',
        'Lng',
        'Jarak (m)',
        'Catatan',
        'Sumber',
      ],
      visibleRecords.map((r) => [
        r.nik,
        r.employeeName,
        r.division,
        r.date,
        r.clockIn,
        r.clockOut,
        r.method,
        r.status,
        r.locationLabel,
        r.lat,
        r.lng,
        r.distanceMeters,
        r.note,
        r.source,
      ])
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#D4AF37]/25 pb-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#F8F6F0]">
            Riwayat &amp; Laporan Absensi
          </h1>
          <p className="mt-1 text-sm text-[#A9A18E]">
            {effectiveRole === 'admin'
              ? 'Semua catatan kehadiran 100 karyawan & 3 admin · Admin dapat mengubah data.'
              : 'Riwayat kehadiran pribadi Anda · Perubahan hanya dapat dilakukan Admin.'}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {effectiveRole !== 'admin' && (
            <span className="inline-flex items-center gap-1 text-xs text-[#A9A18E]">
              <Lock className="h-3.5 w-3.5 text-[#D4AF37]" /> Read-only
            </span>
          )}
          <button
            type="button"
            onClick={handleExport}
            disabled={visibleRecords.length === 0}
            className="gold-btn inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            Unduh CSV
          </button>
        </div>
      </div>

      {/* Compact Summary Strip */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {[
          { label: 'Total Catatan', value: counts.total, color: 'text-[#F5D87D]' },
          { label: 'Hadir Tepat Waktu', value: counts.hadir, color: 'text-emerald-400' },
          { label: 'Terlambat', value: counts.terlambat, color: 'text-amber-400' },
          { label: 'Izin / Sakit', value: counts.izinSakit, color: 'text-[#E8E2D4]' },
        ].map((item) => (
          <div key={item.label} className="gold-surface rounded-xl p-4">
            <p className="text-xs text-[#A9A18E]">{item.label}</p>
            <p className={`mt-1 font-mono-tabular text-2xl font-bold ${item.color}`}>
              {item.value}
            </p>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A9A18E]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama, NIK, lokasi..."
            className="w-full rounded-lg border border-[#D4AF37]/30 bg-[#11100c] py-2 pl-9 pr-3 text-sm text-[#F8F6F0] placeholder:text-[#787060] focus:border-[#F5D87D] focus:outline-none"
          />
        </div>

        <input
          type="date"
          value={dateFilter}
          onChange={(e) => setDateFilter(e.target.value)}
          className="rounded-lg border border-[#D4AF37]/30 bg-[#11100c] px-3 py-2 text-xs text-[#F8F6F0] focus:border-[#F5D87D] focus:outline-none"
        />

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | AttendanceStatus)}
          className="rounded-lg border border-[#D4AF37]/30 bg-[#11100c] px-3 py-2 text-xs text-[#F8F6F0] focus:border-[#F5D87D] focus:outline-none"
        >
          <option value="all">Semua Status</option>
          <option value="Hadir">Hadir</option>
          <option value="Terlambat">Terlambat</option>
          <option value="Izin">Izin</option>
          <option value="Sakit">Sakit</option>
          <option value="Alpa">Alpa</option>
        </select>

        <select
          value={methodFilter}
          onChange={(e) => setMethodFilter(e.target.value as 'all' | AttendanceMethod)}
          className="rounded-lg border border-[#D4AF37]/30 bg-[#11100c] px-3 py-2 text-xs text-[#F8F6F0] focus:border-[#F5D87D] focus:outline-none"
        >
          <option value="all">Semua Metode</option>
          <option value="absen">Absen In/Out</option>
          <option value="map">Map Tagging</option>
          <option value="barcode">Barcode</option>
        </select>
      </div>

      {/* Table */}
      <section className="gold-surface overflow-hidden rounded-2xl">
        {visibleRecords.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm text-[#A9A18E]">
            Belum ada catatan absensi yang sesuai dengan filter saat ini.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-xs">
              <thead>
                <tr className="border-b border-[#D4AF37]/25 bg-[#0D0C09] text-[#A9A18E]">
                  <th className="px-5 py-3 font-medium">Tanggal</th>
                  <th className="px-4 py-3 font-medium">Karyawan</th>
                  <th className="px-4 py-3 font-medium">Masuk – Pulang</th>
                  <th className="px-4 py-3 font-medium">Metode</th>
                  <th className="px-4 py-3 font-medium">Lokasi &amp; Jarak</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Sumber</th>
                  {effectiveRole === 'admin' && (
                    <th className="px-5 py-3 text-right font-medium">Aksi</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D4AF37]/12">
                {visibleRecords.map((r) => (
                  <tr key={r.id} className="hover:bg-white/[0.025]">
                    <td className="px-5 py-3 font-mono-tabular text-[#CFC8B8] whitespace-nowrap">
                      {r.date}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-[#F8F6F0]">{r.employeeName}</p>
                      <p className="font-mono-tabular text-[11px] text-[#A9A18E]">
                        {r.nik} · {r.division}
                      </p>
                    </td>
                    <td className="px-4 py-3 font-mono-tabular font-semibold text-[#F5D87D] whitespace-nowrap">
                      {r.clockIn || '--:--'} – {r.clockOut || '--:--'}
                    </td>
                    <td className="px-4 py-3 capitalize text-[#E8E2D4]">
                      {r.method === 'barcode'
                        ? 'Barcode'
                        : r.method === 'map'
                        ? 'Map Tagging'
                        : 'Absen'}
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-[#E8E2D4]">{r.locationLabel}</p>
                      {r.distanceMeters !== null && (
                        <p className="font-mono-tabular text-[11px] text-[#A9A18E]">
                          {formatDistance(r.distanceMeters)} · {r.inGeofence ? 'Valid' : 'Luar Radius'}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`font-semibold ${
                          r.status === 'Hadir'
                            ? 'text-emerald-400'
                            : r.status === 'Terlambat'
                            ? 'text-amber-400'
                            : r.status === 'Alpa'
                            ? 'text-red-400'
                            : 'text-[#E8E2D4]'
                        }`}
                      >
                        {r.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-[#A9A18E]">
                      {r.source === 'gsheet' ? 'Google Sheet' : 'Aplikasi'}
                    </td>
                    {effectiveRole === 'admin' && (
                      <td className="px-5 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setEditing({ ...r })}
                            aria-label={`Edit absensi ${r.employeeName}`}
                            className="rounded p-1.5 text-[#A9A18E] hover:bg-white/5 hover:text-[#F5D87D]"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteAttendance(r)}
                            aria-label={`Hapus absensi ${r.employeeName}`}
                            className="rounded p-1.5 text-[#A9A18E] hover:bg-red-500/10 hover:text-red-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Admin Edit Attendance Modal */}
      {editing && effectiveRole === 'admin' && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onSaveAttendance({
                ...editing,
                updatedAt: new Date().toISOString(),
                source: 'app',
              });
              setEditing(null);
            }}
            className="w-full max-w-md rounded-xl border border-[#D4AF37]/45 bg-[#12100c] p-6 shadow-2xl"
          >
            <h2 className="font-display text-lg font-semibold text-[#F5D87D]">
              Koreksi Catatan Absensi
            </h2>
            <p className="mt-1 text-xs text-[#A9A18E]">
              {editing.employeeName} · {editing.date}
            </p>
            <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
              <div>
                <label className="block text-xs text-[#CFC8B8]">Jam Masuk</label>
                <input
                  value={editing.clockIn}
                  onChange={(e) => setEditing({ ...editing, clockIn: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2 font-mono-tabular text-xs text-[#F8F6F0]"
                />
              </div>
              <div>
                <label className="block text-xs text-[#CFC8B8]">Jam Pulang</label>
                <input
                  value={editing.clockOut}
                  onChange={(e) => setEditing({ ...editing, clockOut: e.target.value })}
                  placeholder="17:00:00"
                  className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2 font-mono-tabular text-xs text-[#F8F6F0]"
                />
              </div>
              <div className="col-span-2">
                <label className="block text-xs text-[#CFC8B8]">Status Kehadiran</label>
                <select
                  value={editing.status}
                  onChange={(e) =>
                    setEditing({ ...editing, status: e.target.value as AttendanceStatus })
                  }
                  className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2 text-xs text-[#F8F6F0]"
                >
                  <option value="Hadir">Hadir</option>
                  <option value="Terlambat">Terlambat</option>
                  <option value="Izin">Izin</option>
                  <option value="Sakit">Sakit</option>
                  <option value="Alpa">Alpa</option>
                </select>
              </div>
              <div className="col-span-2">
                <label className="block text-xs text-[#CFC8B8]">Catatan</label>
                <input
                  value={editing.note}
                  onChange={(e) => setEditing({ ...editing, note: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2 text-xs text-[#F8F6F0]"
                />
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="rounded-lg border border-[#D4AF37]/30 px-4 py-2 text-xs font-medium text-[#E8E2D4] hover:bg-white/5"
              >
                Batal
              </button>
              <button type="submit" className="gold-btn rounded-lg px-4 py-2 text-xs">
                Simpan Koreksi
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
