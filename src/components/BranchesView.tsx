import { FormEvent, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Crosshair,
  Edit3,
  MapPin,
  Plus,
  RefreshCw,
  Search,
  Table2,
  Trash2,
} from 'lucide-react';
import {
  Employee,
  MapLocation,
  ShiftSchedule,
  UserRole,
} from '../types/attendance';
import { getCurrentGPSPosition } from '../lib/geo';

interface BranchesViewProps {
  effectiveRole: UserRole;
  sheetConnected: boolean;
  sheetTitle: string | null;
  isSyncing?: boolean;
  mapLocations: MapLocation[];
  employees: Employee[];
  shifts: ShiftSchedule[];
  defaultRadiusMeters: number;
  onSaveLocation: (loc: MapLocation) => void;
  onDeleteLocation: (loc: MapLocation) => void;
  onClearAllLocations: () => void;
  onGoToMap: () => void;
  onGoToSheets: () => void;
  onRefreshFromSheet?: () => void;
}

export function BranchesView({
  effectiveRole,
  sheetConnected,
  sheetTitle,
  isSyncing = false,
  mapLocations,
  employees,
  shifts,
  defaultRadiusMeters,
  onSaveLocation,
  onDeleteLocation,
  onClearAllLocations,
  onGoToMap,
  onGoToSheets,
  onRefreshFromSheet,
}: BranchesViewProps) {
  const isAdmin = effectiveRole === 'admin';
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [editing, setEditing] = useState<Partial<MapLocation> | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [gpsLoading, setGpsLoading] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return mapLocations.filter((loc) => {
      if (statusFilter === 'active' && !loc.active) return false;
      if (statusFilter === 'inactive' && loc.active) return false;
      if (!q) return true;
      return (
        loc.name.toLowerCase().includes(q) ||
        (loc.branchCode || '').toLowerCase().includes(q) ||
        (loc.address || '').toLowerCase().includes(q)
      );
    });
  }, [mapLocations, search, statusFilter]);

  const countEmployeesFor = (locName: string) => {
    const key = locName.trim().toLowerCase();
    return employees.filter((e) => (e.branch || '').trim().toLowerCase() === key).length;
  };

  const countShiftsFor = (locName: string) => {
    const key = locName.trim().toLowerCase();
    return shifts.filter((s) => (s.branch || '').trim().toLowerCase() === key).length;
  };

  const openNewModal = () => {
    setFormError(null);
    setEditing({
      branchCode: '',
      name: '',
      address: '',
      lat: undefined,
      lng: undefined,
      radiusMeters: defaultRadiusMeters,
      active: true,
    });
  };

  const openEditModal = (loc: MapLocation) => {
    setFormError(null);
    setEditing({ ...loc });
  };

  const handleCaptureGps = async () => {
    setGpsLoading(true);
    setFormError(null);
    try {
      const fix = await getCurrentGPSPosition();
      setEditing((prev) => (prev ? { ...prev, lat: fix.lat, lng: fix.lng } : prev));
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal membaca GPS perangkat.');
    } finally {
      setGpsLoading(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !editing) return;

    const branchCode = (editing.branchCode || '').trim().toUpperCase();
    const name = (editing.name || '').trim();
    const lat = Number(editing.lat);
    const lng = Number(editing.lng);

    if (!branchCode || !name) {
      setFormError('Kode Cabang dan Nama Kantor Cabang wajib diisi oleh Admin.');
      return;
    }

    if (
      editing.lat === undefined ||
      editing.lng === undefined ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      Math.abs(lat) > 90 ||
      Math.abs(lng) > 180
    ) {
      setFormError(
        'Koordinat Latitude dan Longitude wajib valid (gunakan GPS, ketik manual, atau atur di Peta).'
      );
      return;
    }

    const duplicateCode = mapLocations.some(
      (l) => l.id !== editing.id && (l.branchCode || '').trim().toUpperCase() === branchCode
    );
    if (duplicateCode) {
      setFormError(`Kode Cabang "${branchCode}" sudah digunakan cabang lain.`);
      return;
    }

    onSaveLocation({
      id: editing.id || `loc-${Date.now()}`,
      branchCode,
      name,
      address: (editing.address || '').trim(),
      lat,
      lng,
      radiusMeters: Math.max(25, Number(editing.radiusMeters) || defaultRadiusMeters),
      active: editing.active ?? true,
      updatedAt: new Date().toISOString(),
    });
    setEditing(null);
    setFormError(null);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#D4AF37]/25 pb-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#F8F6F0]">
            Kantor Cabang &amp; Geo Tag
          </h1>
          <p className="mt-1 text-sm text-[#A9A18E]">
            Daftar kantor cabang ini menjadi satu-satunya sumber pilihan pada menu{' '}
            <strong className="text-[#F5D87D]">Data Karyawan</strong>,{' '}
            <strong className="text-[#F5D87D]">Jadwal Shift</strong>,{' '}
            <strong className="text-[#F5D87D]">Map Tagging</strong> &amp;{' '}
            <strong className="text-[#F5D87D]">Barcode</strong> (sinkron tab{' '}
            <strong className="text-[#F5D87D]">Lokasi_Map</strong>).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {sheetConnected && onRefreshFromSheet && (
            <button
              type="button"
              onClick={onRefreshFromSheet}
              disabled={isSyncing}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4AF37]/35 bg-[#14120E] px-3 py-2 text-xs font-medium text-[#E8E2D4] hover:bg-white/5 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
              Tarik GSheet
            </button>
          )}
          <button
            type="button"
            onClick={onGoToMap}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4AF37]/35 bg-[#14120E] px-3 py-2 text-xs font-medium text-[#F5D87D] hover:bg-[#1F1B12] whitespace-nowrap shrink-0"
          >
            <MapPin className="h-3.5 w-3.5" />
            Atur Titik di Peta
          </button>
          {isAdmin && mapLocations.length > 0 && (
            <button
              type="button"
              onClick={onClearAllLocations}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs font-medium text-red-300 hover:bg-red-500/20 whitespace-nowrap shrink-0"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Hapus Semua
            </button>
          )}
          {isAdmin && (
            <button
              type="button"
              onClick={openNewModal}
              className="gold-btn inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" />
              Tambah Kantor Cabang
            </button>
          )}
        </div>
      </div>

      {/* Warning banner if GSheet disconnected */}
      {!sheetConnected && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
            <span>
              Google Sheets belum terhubung. Perubahan kantor cabang tersimpan sementara di sesi
              ini; hubungkan Google Sheets agar tersimpan permanen di tab{' '}
              <strong>Lokasi_Map</strong>.
            </span>
          </div>
          {isAdmin && (
            <button
              type="button"
              onClick={onGoToSheets}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#D4AF37] px-3 py-1.5 font-semibold text-[#0A0907] hover:brightness-105 whitespace-nowrap shrink-0"
            >
              <Table2 className="h-3.5 w-3.5" />
              Hubungkan Google Sheets
            </button>
          )}
        </div>
      )}

      {/* Search & Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A9A18E]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari kode, nama kantor cabang, atau alamat..."
            className="w-full rounded-lg border border-[#D4AF37]/30 bg-[#11100c] py-2 pl-9 pr-3 text-sm text-[#F8F6F0] placeholder:text-[#787060] focus:border-[#F5D87D] focus:outline-none"
          />
        </div>
        <div className="flex items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'inactive')}
            className="rounded-lg border border-[#D4AF37]/30 bg-[#11100c] px-3 py-2 text-xs text-[#F8F6F0] focus:border-[#F5D87D] focus:outline-none"
          >
            <option value="all">Semua Status ({mapLocations.length})</option>
            <option value="active">
              Aktif ({mapLocations.filter((l) => l.active).length})
            </option>
            <option value="inactive">
              Nonaktif ({mapLocations.filter((l) => !l.active).length})
            </option>
          </select>
          {sheetTitle && (
            <span className="hidden text-xs text-[#A9A18E] md:inline">
              Sheet: <strong className="text-[#F5D87D]">{sheetTitle}</strong>
            </span>
          )}
        </div>
      </div>

      {/* Table / Empty State */}
      <section className="gold-surface overflow-hidden rounded-2xl">
        {filtered.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <Building2 className="mx-auto h-10 w-10 text-[#D4AF37]/65" />
            <p className="mt-3 text-sm font-semibold text-[#F8F6F0]">
              {mapLocations.length === 0
                ? 'Belum ada kantor cabang & geo tag'
                : 'Tidak ada kantor cabang yang sesuai pencarian'}
            </p>
            <p className="mx-auto mt-1 max-w-md text-xs text-[#A9A18E]">
              {mapLocations.length === 0
                ? 'Tidak ada pilihan cabang bawaan sistem. Hanya Admin yang dapat menambahkan kantor cabang beserta titik koordinat geo tag.'
                : 'Ubah kata kunci pencarian atau filter status.'}
            </p>
            {isAdmin && mapLocations.length === 0 && (
              <div className="mt-5 flex flex-wrap justify-center gap-2.5">
                <button
                  type="button"
                  onClick={openNewModal}
                  className="gold-btn inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs"
                >
                  <Plus className="h-4 w-4" />
                  Tambah Kantor Cabang Pertama
                </button>
                <button
                  type="button"
                  onClick={onGoToMap}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4AF37]/35 px-4 py-2 text-xs font-medium text-[#F5D87D] hover:bg-white/5"
                >
                  <MapPin className="h-4 w-4" />
                  Pilih Titik di Peta
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-left text-xs">
              <thead>
                <tr className="border-b border-[#D4AF37]/25 bg-[#0D0C09] text-[#A9A18E]">
                  <th className="px-5 py-3 font-medium">Kode</th>
                  <th className="px-4 py-3 font-medium">Nama Kantor Cabang &amp; Alamat</th>
                  <th className="px-4 py-3 font-medium">Koordinat Geo Tag</th>
                  <th className="px-4 py-3 font-medium">Radius</th>
                  <th className="px-4 py-3 font-medium">Penugasan</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  {isAdmin && <th className="px-5 py-3 text-right font-medium">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D4AF37]/12">
                {filtered.map((loc) => {
                  const empCount = countEmployeesFor(loc.name);
                  const shiftCount = countShiftsFor(loc.name);
                  return (
                    <tr key={loc.id} className="hover:bg-white/[0.025]">
                      <td className="px-5 py-3 font-mono-tabular font-semibold text-[#F5D87D] whitespace-nowrap">
                        {loc.branchCode || '-'}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-[#F8F6F0]">{loc.name}</p>
                        <p className="mt-0.5 text-[11px] text-[#A9A18E]">{loc.address || '-'}</p>
                      </td>
                      <td className="px-4 py-3 font-mono-tabular text-[#CFC8B8] whitespace-nowrap">
                        {loc.lat}, {loc.lng}
                      </td>
                      <td className="px-4 py-3 font-mono-tabular text-[#F8F6F0] whitespace-nowrap">
                        {loc.radiusMeters} m
                      </td>
                      <td className="px-4 py-3 text-[#CFC8B8] whitespace-nowrap">
                        <span className="font-mono-tabular text-[#F5D87D]">{empCount}</span> karyawan
                        {' · '}
                        <span className="font-mono-tabular text-[#F8F6F0]">{shiftCount}</span> shift
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`font-semibold ${
                            loc.active ? 'text-emerald-400' : 'text-[#9C9482]'
                          }`}
                        >
                          {loc.active ? 'Aktif' : 'Nonaktif'}
                        </span>
                      </td>
                      {isAdmin && (
                        <td className="px-5 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditModal(loc)}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#D4AF37]/35 px-2.5 py-1.5 text-xs font-medium text-[#F5D87D] hover:bg-white/5"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteLocation(loc)}
                              aria-label={`Hapus ${loc.name}`}
                              className="rounded-lg border border-red-500/30 p-1.5 text-red-400 hover:bg-red-500/10"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Add / Edit Modal */}
      {editing && isAdmin && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSubmit}
            className="w-full max-w-lg rounded-xl border border-[#D4AF37]/45 bg-[#12100c] p-6 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-semibold text-[#F5D87D]">
                  {editing.id ? 'Edit Kantor Cabang & Geo Tag' : 'Tambah Kantor Cabang Baru'}
                </h2>
                <p className="mt-1 text-xs text-[#A9A18E]">
                  Perubahan otomatis disinkronkan ke tab <strong>Lokasi_Map</strong>, dan jika nama
                  cabang diubah akan diperbarui pada data Karyawan &amp; Jadwal Shift.
                </p>
              </div>
              <button
                type="button"
                onClick={handleCaptureGps}
                disabled={gpsLoading}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4AF37]/40 bg-[#1A160E] px-3 py-1.5 text-xs font-medium text-[#F5D87D] hover:bg-[#241E12] whitespace-nowrap shrink-0"
              >
                <Crosshair className={`h-3.5 w-3.5 ${gpsLoading ? 'animate-spin' : ''}`} />
                {gpsLoading ? 'GPS...' : 'Ambil GPS'}
              </button>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2 text-sm">
              <div>
                <label className="block text-xs text-[#CFC8B8]">Kode Cabang (Wajib)</label>
                <input
                  required
                  value={editing.branchCode || ''}
                  onChange={(e) =>
                    setEditing({ ...editing, branchCode: e.target.value.toUpperCase() })
                  }
                  placeholder="Contoh: CBG-01"
                  className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2 font-mono-tabular text-xs text-[#F5D87D] placeholder:text-[#787060] focus:border-[#F5D87D] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs text-[#CFC8B8]">Nama Kantor Cabang (Wajib)</label>
                <input
                  required
                  value={editing.name || ''}
                  onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                  placeholder="Ketik nama kantor cabang..."
                  className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2 text-xs text-[#F8F6F0] placeholder:text-[#787060] focus:border-[#F5D87D] focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs text-[#CFC8B8]">Alamat Lengkap</label>
                <input
                  value={editing.address || ''}
                  onChange={(e) => setEditing({ ...editing, address: e.target.value })}
                  placeholder="Alamat kantor cabang..."
                  className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2 text-xs text-[#F8F6F0] placeholder:text-[#787060] focus:border-[#F5D87D] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs text-[#CFC8B8]">Latitude (Wajib)</label>
                <input
                  required
                  type="number"
                  step="any"
                  value={editing.lat ?? ''}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      lat: e.target.value === '' ? undefined : Number(e.target.value),
                    })
                  }
                  placeholder="Contoh: -6.200000"
                  className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2 font-mono-tabular text-xs text-[#F8F6F0] placeholder:text-[#787060] focus:border-[#F5D87D] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs text-[#CFC8B8]">Longitude (Wajib)</label>
                <input
                  required
                  type="number"
                  step="any"
                  value={editing.lng ?? ''}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      lng: e.target.value === '' ? undefined : Number(e.target.value),
                    })
                  }
                  placeholder="Contoh: 106.816666"
                  className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2 font-mono-tabular text-xs text-[#F8F6F0] placeholder:text-[#787060] focus:border-[#F5D87D] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs text-[#CFC8B8]">Radius Geofence (Meter)</label>
                <input
                  required
                  type="number"
                  min={25}
                  value={editing.radiusMeters ?? defaultRadiusMeters}
                  onChange={(e) =>
                    setEditing({ ...editing, radiusMeters: Number(e.target.value) })
                  }
                  className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2 font-mono-tabular text-xs text-[#F8F6F0] focus:border-[#F5D87D] focus:outline-none"
                />
              </div>
              <label className="flex items-center gap-2 self-end pb-2 text-xs text-[#CFC8B8]">
                <input
                  type="checkbox"
                  checked={editing.active ?? true}
                  onChange={(e) => setEditing({ ...editing, active: e.target.checked })}
                  className="accent-[#D4AF37]"
                />
                Cabang Aktif
              </label>
            </div>

            {formError && <p className="mt-3 text-xs text-red-400">{formError}</p>}

            <div className="mt-6 flex flex-wrap items-center justify-between gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setEditing(null);
                  setFormError(null);
                  onGoToMap();
                }}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#F5D87D] hover:underline"
              >
                <MapPin className="h-3.5 w-3.5" />
                Atur koordinat langsung di Peta
              </button>
              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setEditing(null);
                    setFormError(null);
                  }}
                  className="rounded-lg border border-[#D4AF37]/30 px-4 py-2 text-xs font-medium text-[#E8E2D4] hover:bg-white/5"
                >
                  Batal
                </button>
                <button type="submit" className="gold-btn rounded-lg px-4 py-2 text-xs">
                  Simpan &amp; Sinkron GSheet
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
