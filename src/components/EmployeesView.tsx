import { useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Edit3,
  Lock,
  Plus,
  Search,
  Trash2,
  Users,
} from 'lucide-react';
import {
  Employee,
  EmployeeStatus,
  MapLocation,
  OfficeSettings,
  ShiftSchedule,
  UserRole,
} from '../types/attendance';
import {
  buildLocationBarcodeCode,
  isLocationTaggedCode,
  normalizeBranchCode,
} from '../lib/barcodeTag';

interface EmployeesViewProps {
  effectiveRole: UserRole;
  currentUserEmail: string;
  employees: Employee[];
  mapLocations: MapLocation[];
  shifts?: ShiftSchedule[];
  settings: OfficeSettings;
  onSaveEmployee: (emp: Employee) => void;
  onDeleteEmployee: (emp: Employee) => void;
  onLoad100Template: () => void;
  onGoToBranches?: () => void;
}

const PAGE_SIZE = 15;

export function EmployeesView({
  effectiveRole,
  currentUserEmail,
  employees,
  mapLocations,
  shifts = [],
  settings,
  onSaveEmployee,
  onDeleteEmployee,
  onLoad100Template,
  onGoToBranches,
}: EmployeesViewProps) {
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');
  const [divisionFilter, setDivisionFilter] = useState<string>('all');
  const [branchFilter, setBranchFilter] = useState<string>('all');
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<Partial<Employee> | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const adminCount = employees.filter((e) => e.role === 'admin').length;
  const karyawanCount = employees.filter((e) => e.role === 'karyawan').length;

  const divisions = useMemo(() => {
    const set = new Set<string>();
    employees.forEach((e) => {
      if (e.division) set.add(e.division);
    });
    return Array.from(set).sort();
  }, [employees]);

  const branchOptions = useMemo(() => {
    const names = new Set<string>();
    mapLocations.forEach((l) => {
      if (l.name.trim()) names.add(l.name.trim());
    });
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [mapLocations]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return employees.filter((e) => {
      if (roleFilter !== 'all' && e.role !== roleFilter) return false;
      if (divisionFilter !== 'all' && e.division !== divisionFilter) return false;
      if (branchFilter !== 'all' && (e.branch || '') !== branchFilter) return false;
      if (!q) return true;
      return (
        e.name.toLowerCase().includes(q) ||
        e.nik.toLowerCase().includes(q) ||
        e.email.toLowerCase().includes(q) ||
        e.division.toLowerCase().includes(q) ||
        e.position.toLowerCase().includes(q) ||
        (e.branch || '').toLowerCase().includes(q)
      );
    });
  }, [employees, search, roleFilter, divisionFilter, branchFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const handleOpenNew = () => {
    setFormError(null);
    const nextIdx = employees.length + 1;
    const nextNik = `SKB-${String(nextIdx).padStart(3, '0')}`;
    setEditing({
      nik: nextNik,
      name: '',
      email: '',
      phone: '',
      division: 'Operasional',
      position: 'Staf',
      role: 'karyawan',
      status: 'Aktif',
      shift: `${settings.shiftStart} - ${settings.shiftEnd}`,
      branch: '',
      barcodeActive: true,
      barcodeCode: '',
    });
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !editing.name?.trim() || !editing.nik?.trim() || !editing.email?.trim()) {
      setFormError('NIK, Nama, dan Email Gmail wajib diisi agar data karyawan terdaftar lengkap.');
      return;
    }

    const existing = editing.id ? employees.find((x) => x.id === editing.id) : null;
    if (
      editing.role === 'admin' &&
      (!existing || existing.role !== 'admin') &&
      adminCount >= settings.maxAdmins
    ) {
      setFormError(
        `Kuota Admin penuh (${settings.maxAdmins} orang). Ubah salah satu Admin menjadi Karyawan terlebih dahulu.`
      );
      return;
    }

    const normalizedEmail = editing.email.trim().toLowerCase();
    const duplicateEmail = employees.some(
      (x) => x.id !== editing.id && (x.email || '').trim().toLowerCase() === normalizedEmail
    );
    if (duplicateEmail) {
      setFormError(
        `Email "${normalizedEmail}" sudah terdaftar pada karyawan lain. Setiap karyawan wajib memiliki email unik untuk akses login.`
      );
      return;
    }
    const normalizedNik = editing.nik.trim().toUpperCase();
    const chosenBranch = (editing.branch || '').trim();
    const chosenLoc = chosenBranch
      ? mapLocations.find((l) => l.name.trim().toLowerCase() === chosenBranch.toLowerCase())
      : undefined;
    const rawBarcode = (editing.barcodeCode || '').trim().toUpperCase();
    const barcodeCode = isLocationTaggedCode(rawBarcode)
      ? rawBarcode
      : chosenBranch
      ? buildLocationBarcodeCode(
          normalizedNik,
          normalizeBranchCode(chosenLoc?.branchCode || '', chosenBranch)
        )
      : '';

    onSaveEmployee({
      id: editing.id || `emp-${Date.now()}`,
      nik: normalizedNik,
      name: editing.name.trim(),
      email: normalizedEmail,
      phone: (editing.phone || '').trim(),
      division: (editing.division || 'Operasional').trim(),
      position: (editing.position || 'Staf').trim(),
      role: (editing.role || 'karyawan') as UserRole,
      status: (editing.status || 'Aktif') as EmployeeStatus,
      shift: (editing.shift || `${settings.shiftStart} - ${settings.shiftEnd}`).trim(),
      branch: chosenBranch,
      barcodeActive: editing.barcodeActive ?? true,
      barcodeCode,
      updatedAt: new Date().toISOString(),
      updatedBy: currentUserEmail,
      source: 'app',
    });
    setEditing(null);
    setFormError(null);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#D4AF37]/25 pb-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#F8F6F0]">
            Karyawan &amp; Admin
          </h1>
          <p className="mt-1 text-sm text-[#A9A18E]">
            Skema 2 peran: Admin{' '}
            <strong className="font-mono-tabular text-[#F5D87D]">
              {adminCount}/{settings.maxAdmins}
            </strong>{' '}
            · Karyawan{' '}
            <strong className="font-mono-tabular text-[#F8F6F0]">
              {karyawanCount}/{settings.maxEmployees}
            </strong>
            . Admin menerbitkan Kode Barcode bertag lokasi kantor untuk setiap karyawan (format{' '}
            <span className="font-mono-tabular text-[#F5D87D]">SKB.CABANG.NIK</span>).
          </p>
        </div>

        {effectiveRole === 'admin' ? (
          <div className="flex flex-wrap items-center gap-2.5">
            {employees.length < 10 && (
              <button
                type="button"
                onClick={onLoad100Template}
                className="inline-flex items-center gap-2 rounded-lg border border-[#D4AF37]/40 bg-[#1A160E] px-3.5 py-2 text-xs font-medium text-[#F5D87D] transition-colors hover:bg-[#241E12] whitespace-nowrap shrink-0"
              >
                <Users className="h-3.5 w-3.5" />
                Buat Template 100 Karyawan + 3 Admin
              </button>
            )}
            <button
              type="button"
              onClick={handleOpenNew}
              className="gold-btn inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" />
              Input Karyawan
            </button>
          </div>
        ) : (
          <span className="inline-flex items-center gap-1.5 text-xs text-[#A9A18E]">
            <Lock className="h-3.5 w-3.5 text-[#D4AF37]" />
            Mode Lihat · Hanya Admin yang dapat menginput &amp; mengedit data
          </span>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A9A18E]" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Cari nama, NIK, email, divisi, cabang..."
            className="w-full rounded-lg border border-[#D4AF37]/30 bg-[#11100c] py-2 pl-9 pr-3 text-sm text-[#F8F6F0] placeholder:text-[#787060] focus:border-[#F5D87D] focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-1 rounded-lg border border-[#D4AF37]/25 bg-[#11100c] p-1">
          {[
            { id: 'all', label: 'Semua' },
            { id: 'admin', label: `Admin (${adminCount})` },
            { id: 'karyawan', label: `Karyawan (${karyawanCount})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setRoleFilter(tab.id as 'all' | UserRole);
                setPage(1);
              }}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                roleFilter === tab.id
                  ? 'bg-[#D4AF37] text-[#0A0907]'
                  : 'text-[#CFC8B8] hover:text-[#F8F6F0]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {divisions.length > 0 && (
          <select
            value={divisionFilter}
            onChange={(e) => {
              setDivisionFilter(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-[#D4AF37]/30 bg-[#11100c] px-3 py-2 text-xs text-[#F8F6F0] focus:border-[#F5D87D] focus:outline-none"
          >
            <option value="all">Semua Divisi</option>
            {divisions.map((div) => (
              <option key={div} value={div}>
                {div}
              </option>
            ))}
          </select>
        )}

        {branchOptions.length > 0 && (
          <select
            value={branchFilter}
            onChange={(e) => {
              setBranchFilter(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-[#D4AF37]/30 bg-[#11100c] px-3 py-2 text-xs text-[#F8F6F0] focus:border-[#F5D87D] focus:outline-none"
          >
            <option value="all">Semua Kantor Cabang</option>
            {branchOptions.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Directory Table */}
      <section className="gold-surface overflow-hidden rounded-2xl">
        {pageItems.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <Users className="mx-auto h-9 w-9 text-[#D4AF37]/70" />
            <p className="mt-3 text-sm font-medium text-[#F8F6F0]">
              {employees.length === 0
                ? 'Direktori karyawan masih kosong'
                : 'Tidak ada data yang cocok dengan pencarian'}
            </p>
            <p className="mt-1 text-xs text-[#A9A18E]">
              {employees.length === 0
                ? 'Hubungkan Google Sheets untuk menarik data atau input karyawan baru melalui panel Admin.'
                : 'Coba ubah kata kunci atau filter divisi/cabang.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-left text-xs">
              <thead>
                <tr className="border-b border-[#D4AF37]/25 bg-[#0D0C09] text-[#A9A18E]">
                  <th className="px-5 py-3 font-medium">NIK</th>
                  <th className="px-4 py-3 font-medium">Nama &amp; Email</th>
                  <th className="px-4 py-3 font-medium">Divisi / Jabatan</th>
                  <th className="px-4 py-3 font-medium">Kantor Cabang (Geotag)</th>
                  <th className="px-4 py-3 font-medium">Peran</th>
                  <th className="px-4 py-3 font-medium">Barcode ID</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  {effectiveRole === 'admin' && (
                    <th className="px-5 py-3 text-right font-medium">Aksi</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D4AF37]/12">
                {pageItems.map((emp) => (
                  <tr key={emp.id} className="hover:bg-white/[0.025]">
                    <td className="px-5 py-3 font-mono-tabular font-semibold text-[#F5D87D] whitespace-nowrap">
                      {emp.nik}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-[#F8F6F0]">{emp.name}</p>
                      <p className="text-[11px] text-[#A9A18E]">{emp.email || '-'}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-[#E8E2D4]">{emp.division}</p>
                      <p className="text-[11px] text-[#A9A18E]">{emp.position}</p>
                    </td>
                    <td className="px-4 py-3 text-[#CFC8B8]">
                      {emp.branch || 'Belum diatur'}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`font-semibold ${
                          emp.role === 'admin' ? 'text-[#F5D87D]' : 'text-[#CFC8B8]'
                        }`}
                      >
                        {emp.role === 'admin' ? 'Admin' : 'Karyawan'}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`font-mono-tabular ${
                          emp.barcodeActive !== false ? 'text-emerald-400' : 'text-[#9C9482]'
                        }`}
                      >
                        {emp.barcodeActive !== false ? emp.barcodeCode || emp.nik : 'Nonaktif'}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={
                          emp.status === 'Aktif'
                            ? 'text-emerald-400'
                            : emp.status === 'Cuti'
                            ? 'text-amber-400'
                            : 'text-red-400'
                        }
                      >
                        {emp.status}
                      </span>
                    </td>
                    {effectiveRole === 'admin' && (
                      <td className="px-5 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setFormError(null);
                              setEditing(emp);
                            }}
                            aria-label={`Edit ${emp.name}`}
                            className="rounded p-1.5 text-[#A9A18E] hover:bg-white/5 hover:text-[#F5D87D]"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteEmployee(emp)}
                            aria-label={`Hapus ${emp.name}`}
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

        {/* Pagination */}
        {filtered.length > PAGE_SIZE && (
          <div className="flex items-center justify-between border-t border-[#D4AF37]/20 px-5 py-3 text-xs text-[#A9A18E]">
            <span>
              Menampilkan {(safePage - 1) * PAGE_SIZE + 1}–
              {Math.min(safePage * PAGE_SIZE, filtered.length)} dari {filtered.length} data
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={safePage === 1}
                className="rounded border border-[#D4AF37]/30 p-1.5 text-[#F5D87D] disabled:opacity-35"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <span className="font-mono-tabular">
                {safePage} / {totalPages}
              </span>
              <button
                type="button"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={safePage === totalPages}
                className="rounded border border-[#D4AF37]/30 p-1.5 text-[#F5D87D] disabled:opacity-35"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Admin Add/Edit Modal */}
      {editing && effectiveRole === 'admin' && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSave}
            className="w-full max-w-lg rounded-xl border border-[#D4AF37]/45 bg-[#12100c] p-6 shadow-2xl"
          >
            <h2 className="font-display text-lg font-semibold text-[#F5D87D]">
              {editing.id ? 'Edit Data Karyawan / Admin' : 'Input Karyawan Baru (Admin)'}
            </h2>
            <p className="mt-1 text-xs text-[#A9A18E]">
              Data yang disimpan akan dikirim ke tab Karyawan pada Google Sheets beserta Kartu
              Barcode &amp; QR otomatis.
            </p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 text-sm">
              <div>
                <label className="block text-xs text-[#CFC8B8]">NIK</label>
                <input
                  required
                  value={editing.nik || ''}
                  onChange={(e) => setEditing({ ...editing, nik: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2 font-mono-tabular text-xs text-[#F8F6F0] focus:border-[#F5D87D] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs text-[#CFC8B8]">Nama Lengkap</label>
                <input
                  required
                  value={editing.name || ''}
                  onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2 text-xs text-[#F8F6F0] focus:border-[#F5D87D] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs text-[#CFC8B8]">Email Gmail Karyawan (Wajib)</label>
                <input
                  required
                  type="email"
                  value={editing.email || ''}
                  onChange={(e) => setEditing({ ...editing, email: e.target.value })}
                  placeholder="nama.karyawan@gmail.com"
                  className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2 text-xs text-[#F8F6F0] placeholder:text-[#787060] focus:border-[#F5D87D] focus:outline-none"
                />
                <p className="mt-1 text-[10px] text-[#A9A18E]">
                  Wajib sama dengan akun Google yang dipakai karyawan untuk login.
                </p>
              </div>
              <div>
                <label className="block text-xs text-[#CFC8B8]">Telepon</label>
                <input
                  value={editing.phone || ''}
                  onChange={(e) => setEditing({ ...editing, phone: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2 text-xs text-[#F8F6F0] focus:border-[#F5D87D] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs text-[#CFC8B8]">Divisi</label>
                <input
                  value={editing.division || ''}
                  onChange={(e) => setEditing({ ...editing, division: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2 text-xs text-[#F8F6F0] focus:border-[#F5D87D] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs text-[#CFC8B8]">Jabatan</label>
                <input
                  value={editing.position || ''}
                  onChange={(e) => setEditing({ ...editing, position: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2 text-xs text-[#F8F6F0] focus:border-[#F5D87D] focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs text-[#CFC8B8]">
                  Kantor Cabang Penugasan (Acuan Geotag &amp; Tag Barcode)
                </label>
                <select
                  value={editing.branch || ''}
                  onChange={(e) => {
                    const nextBranch = e.target.value;
                    const loc = mapLocations.find((l) => l.name === nextBranch);
                    const nikVal = (editing.nik || 'SKB-001').trim().toUpperCase();
                    setEditing({
                      ...editing,
                      branch: nextBranch,
                      barcodeCode: nextBranch
                        ? buildLocationBarcodeCode(
                            nikVal,
                            normalizeBranchCode(loc?.branchCode || '', nextBranch)
                          )
                        : '',
                    });
                  }}
                  className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2 text-xs text-[#F8F6F0] focus:border-[#F5D87D] focus:outline-none"
                >
                  <option value="">
                    {mapLocations.length === 0
                      ? '-- Belum ada kantor cabang dari Admin (tambah di Geo Tag Kantor) --'
                      : '-- Pilih kantor cabang penugasan --'}
                  </option>
                  {editing.branch &&
                    !mapLocations.some((l) => l.name === editing.branch) && (
                      <option value={editing.branch}>
                        {editing.branch} (belum terdaftar di Geo Tag Admin)
                      </option>
                    )}
                  {mapLocations.map((loc) => (
                    <option key={loc.id} value={loc.name}>
                      {loc.branchCode ? `[${loc.branchCode}] ` : ''}
                      {loc.name} ({loc.radiusMeters}m)
                    </option>
                  ))}
                </select>
                <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#A9A18E]">
                  <span>
                    {mapLocations.length === 0
                      ? 'Daftar kantor cabang hanya berasal dari input Admin di menu Kantor Cabang / Geo Tag.'
                      : 'Ingin menambah atau mengedit kantor cabang?'}
                  </span>
                  {onGoToBranches && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditing(null);
                        onGoToBranches();
                      }}
                      className="font-medium text-[#F5D87D] hover:underline whitespace-nowrap"
                    >
                      Kelola Kantor Cabang &rarr;
                    </button>
                  )}
                </div>
              </div>
              <div>
                <label className="block text-xs text-[#CFC8B8]">Skema Peran</label>
                <select
                  value={editing.role || 'karyawan'}
                  onChange={(e) => setEditing({ ...editing, role: e.target.value as UserRole })}
                  className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2 text-xs text-[#F8F6F0] focus:border-[#F5D87D] focus:outline-none"
                >
                  <option value="karyawan">Karyawan</option>
                  <option value="admin">Admin (Maks {settings.maxAdmins})</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-[#CFC8B8]">Status</label>
                <select
                  value={editing.status || 'Aktif'}
                  onChange={(e) =>
                    setEditing({ ...editing, status: e.target.value as EmployeeStatus })
                  }
                  className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2 text-xs text-[#F8F6F0] focus:border-[#F5D87D] focus:outline-none"
                >
                  <option value="Aktif">Aktif</option>
                  <option value="Cuti">Cuti</option>
                  <option value="Nonaktif">Nonaktif</option>
                </select>
              </div>
              {shifts.length > 0 && (
                <div className="sm:col-span-2">
                  <label className="block text-xs text-[#CFC8B8]">
                    Jadwal Shift Penugasan (Sinkron tab Jadwal_Shift)
                  </label>
                  <select
                    value={editing.shift || `${settings.shiftStart} - ${settings.shiftEnd}`}
                    onChange={(e) => setEditing({ ...editing, shift: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2 font-mono-tabular text-xs text-[#F8F6F0] focus:border-[#F5D87D] focus:outline-none"
                  >
                    {!shifts.some((s) => `${s.clockIn} - ${s.clockOut}` === editing.shift) &&
                      editing.shift && <option value={editing.shift}>{editing.shift}</option>}
                    {shifts
                      .filter((s) => s.active)
                      .map((sh) => {
                        const val = `${sh.clockIn} - ${sh.clockOut}`;
                        return (
                          <option key={sh.id} value={val}>
                            {sh.name}
                            {sh.branch ? ` · ${sh.branch}` : ''} ({val})
                          </option>
                        );
                      })}
                  </select>
                </div>
              )}
              <div className="sm:col-span-2 grid gap-3 rounded-lg border border-[#D4AF37]/20 bg-[#0A0907] p-3 sm:grid-cols-2">
                <div>
                  <label className="block text-[11px] text-[#CFC8B8]">
                    Kode Barcode Lokasi (SKB.CABANG.NIK)
                  </label>
                  <div className="mt-1 flex gap-1.5">
                    <input
                      value={editing.barcodeCode || ''}
                      onChange={(e) =>
                        setEditing({ ...editing, barcodeCode: e.target.value.toUpperCase() })
                      }
                      placeholder={`SKB.CABANG.${editing.nik || 'SKB-001'}`}
                      className="flex-1 min-w-0 rounded-lg border border-[#D4AF37]/30 bg-[#12100c] px-3 py-1.5 font-mono-tabular text-xs text-[#F5D87D] focus:border-[#F5D87D] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const br = (editing.branch || '').trim();
                        if (!br) {
                          setFormError(
                            'Pilih Kantor Cabang Penugasan dari daftar Admin terlebih dahulu sebelum membuat Kode Barcode otomatis.'
                          );
                          return;
                        }
                        const loc = mapLocations.find((l) => l.name === br);
                        const bCode = normalizeBranchCode(loc?.branchCode || '', br);
                        setFormError(null);
                        setEditing({
                          ...editing,
                          barcodeCode: buildLocationBarcodeCode(editing.nik || 'SKB-001', bCode),
                          barcodeActive: true,
                        });
                      }}
                      className="rounded-lg border border-[#D4AF37]/40 bg-[#1A160E] px-2.5 py-1.5 text-[10px] font-semibold text-[#F5D87D] hover:bg-[#241E12] whitespace-nowrap shrink-0"
                    >
                      Auto
                    </button>
                  </div>
                </div>
                <label className="flex items-center gap-2 self-end pb-1.5 text-xs text-[#CFC8B8]">
                  <input
                    type="checkbox"
                    checked={editing.barcodeActive ?? true}
                    onChange={(e) => setEditing({ ...editing, barcodeActive: e.target.checked })}
                    className="accent-[#D4AF37]"
                  />
                  Kartu Barcode Lokasi Aktif
                </label>
              </div>
            </div>

            {formError && <p className="mt-3 text-xs text-red-400">{formError}</p>}

            <div className="mt-6 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="rounded-lg border border-[#D4AF37]/30 px-4 py-2 text-xs font-medium text-[#E8E2D4] hover:bg-white/5"
              >
                Batal
              </button>
              <button type="submit" className="gold-btn rounded-lg px-4 py-2 text-xs">
                Simpan ke GSheet
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
