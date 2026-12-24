import { FormEvent, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  Clock,
  Edit3,
  MapPin,
  Plus,
  RefreshCw,
  Search,
  Table2,
  Trash2,
} from 'lucide-react';
import {
  AttendanceRecord,
  AttendanceStatus,
  Employee,
  MapLocation,
  ShiftSchedule,
  UserRole,
} from '../types/attendance';
import { todayISO } from '../lib/geo';

interface ShiftScheduleViewProps {
  effectiveRole: UserRole;
  currentUserEmail: string;
  sheetConnected: boolean;
  sheetTitle: string | null;
  isSyncing?: boolean;
  shifts: ShiftSchedule[];
  employees: Employee[];
  attendance: AttendanceRecord[];
  mapLocations?: MapLocation[];
  onGoToSheets: () => void;
  onGoToBranches?: () => void;
  onRefreshFromSheet?: () => void;
  onSaveShift: (shift: ShiftSchedule) => void;
  onDeleteShift: (shift: ShiftSchedule) => void;
  onUpdateEmployeeShift: (employee: Employee, nextShiftLabel: string) => void;
  onSaveAttendance: (rec: AttendanceRecord) => void;
  onCreateAttendance: (rec: AttendanceRecord) => void;
}

function formatShiftOption(sh: ShiftSchedule): string {
  return `${sh.clockIn} - ${sh.clockOut}`;
}

export function ShiftScheduleView({
  effectiveRole,
  currentUserEmail,
  sheetConnected,
  sheetTitle,
  isSyncing = false,
  shifts,
  employees,
  attendance,
  mapLocations = [],
  onGoToSheets,
  onGoToBranches,
  onRefreshFromSheet,
  onSaveShift,
  onDeleteShift,
  onUpdateEmployeeShift,
  onSaveAttendance,
  onCreateAttendance,
}: ShiftScheduleViewProps) {
  const isAdmin = effectiveRole === 'admin';
  const [activeTab, setActiveTab] = useState<'master' | 'employees'>('master');
  const [editingShift, setEditingShift] = useState<Partial<ShiftSchedule> | null>(null);
  const [shiftError, setShiftError] = useState<string | null>(null);
  const [branchFilter, setBranchFilter] = useState<string>('all');

  // Employee Shift & Jam In/Out tab state
  const [selectedDate, setSelectedDate] = useState<string>(() => todayISO());
  const [search, setSearch] = useState('');
  const [editingAtt, setEditingAtt] = useState<{
    isNew: boolean;
    record: AttendanceRecord;
  } | null>(null);

  const branchOptions = useMemo(() => {
    const set = new Set<string>();
    mapLocations.forEach((l) => {
      if (l.name.trim()) set.add(l.name.trim());
    });
    shifts.forEach((s) => {
      if (s.branch?.trim()) set.add(s.branch.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [mapLocations, shifts]);

  const activeShifts = useMemo(() => shifts.filter((s) => s.active), [shifts]);

  const filteredShifts = useMemo(() => {
    if (branchFilter === 'all') return shifts;
    if (branchFilter === '__semua__') return shifts.filter((s) => !s.branch?.trim());
    return shifts.filter((s) => (s.branch || '').trim().toLowerCase() === branchFilter.toLowerCase());
  }, [shifts, branchFilter]);

  const employeeRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return employees
      .filter((e) => {
        if (
          branchFilter !== 'all' &&
          branchFilter !== '__semua__' &&
          (e.branch || '').trim().toLowerCase() !== branchFilter.toLowerCase()
        ) {
          return false;
        }
        if (!q) return true;
        return (
          e.name.toLowerCase().includes(q) ||
          e.nik.toLowerCase().includes(q) ||
          e.division.toLowerCase().includes(q) ||
          (e.branch || '').toLowerCase().includes(q) ||
          (e.shift || '').toLowerCase().includes(q)
        );
      })
      .map((emp) => {
        const rec =
          attendance.find(
            (a) =>
              a.date === selectedDate &&
              ((a.nik && a.nik === emp.nik) ||
                (a.email && emp.email && a.email.toLowerCase() === emp.email.toLowerCase()))
          ) || null;
        return { emp, rec };
      });
  }, [employees, attendance, selectedDate, search, branchFilter]);

  const handleOpenNewShift = () => {
    setShiftError(null);
    const nextIdx = shifts.length + 1;
    setEditingShift({
      code: `SH-${String(nextIdx).padStart(2, '0')}`,
      name: '',
      branch: branchFilter !== 'all' && branchFilter !== '__semua__' ? branchFilter : '',
      clockIn: '08:00',
      clockOut: '17:00',
      lateToleranceMinutes: 15,
      active: true,
      note: '',
    });
  };

  const handleSubmitShift = (e: FormEvent) => {
    e.preventDefault();
    if (!editingShift) return;
    if (!editingShift.name?.trim() || !editingShift.clockIn || !editingShift.clockOut) {
      setShiftError('Nama Shift, Jam Masuk, dan Jam Pulang wajib diisi.');
      return;
    }
    const next: ShiftSchedule = {
      id: editingShift.id || `sh-${Date.now()}`,
      code: (editingShift.code || `SH-${Date.now().toString().slice(-3)}`).trim().toUpperCase(),
      name: editingShift.name.trim(),
      branch: (editingShift.branch || '').trim(),
      clockIn: editingShift.clockIn.trim().slice(0, 5),
      clockOut: editingShift.clockOut.trim().slice(0, 5),
      lateToleranceMinutes: Math.max(0, Number(editingShift.lateToleranceMinutes) || 0),
      active: editingShift.active ?? true,
      note: (editingShift.note || '').trim(),
      updatedAt: new Date().toISOString(),
      source: 'app',
    };
    onSaveShift(next);
    setEditingShift(null);
    setShiftError(null);
  };

  const openEditAttendance = (emp: Employee, rec: AttendanceRecord | null) => {
    const matchedShift = shifts.find(
      (s) =>
        emp.shift === formatShiftOption(s) ||
        emp.shift.toLowerCase() === s.name.toLowerCase() ||
        emp.shift.startsWith(s.clockIn)
    );
    const defaultIn = matchedShift ? `${matchedShift.clockIn}:00` : '08:00:00';
    const defaultOut = matchedShift ? `${matchedShift.clockOut}:00` : '';

    if (rec) {
      setEditingAtt({ isNew: false, record: { ...rec } });
    } else {
      setEditingAtt({
        isNew: true,
        record: {
          id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          nik: emp.nik,
          employeeName: emp.name,
          email: emp.email,
          division: emp.division,
          date: selectedDate,
          clockIn: defaultIn,
          clockOut: defaultOut,
          method: 'absen',
          status: 'Hadir',
          locationLabel: emp.branch || '',
          lat: null,
          lng: null,
          distanceMeters: null,
          inGeofence: true,
          barcodeVerified: false,
          note: `Input manual Admin (${currentUserEmail})`,
          updatedAt: new Date().toISOString(),
          source: 'app',
        },
      });
    }
  };

  const handleSubmitAttendance = (e: FormEvent) => {
    e.preventDefault();
    if (!editingAtt) return;
    const rec: AttendanceRecord = {
      ...editingAtt.record,
      updatedAt: new Date().toISOString(),
      source: 'app',
    };
    if (editingAtt.isNew) {
      onCreateAttendance(rec);
    } else {
      onSaveAttendance(rec);
    }
    setEditingAtt(null);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#D4AF37]/25 pb-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#F8F6F0]">
            Jadwal Shift &amp; Jam In / Out
          </h1>
          <p className="mt-1 text-sm text-[#A9A18E]">
            Kelola jadwal shift kerja, jam masuk/pulang karyawan, dan sinkronisasi 2 arah ke tab{' '}
            <strong className="text-[#F5D87D]">Jadwal_Shift</strong>,{' '}
            <strong className="text-[#F5D87D]">Karyawan</strong> &amp;{' '}
            <strong className="text-[#F5D87D]">Absensi</strong> di Google Sheets.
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
          {isAdmin && activeTab === 'master' && (
            <button
              type="button"
              onClick={handleOpenNewShift}
              className="gold-btn inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" />
              Tambah Jadwal Shift
            </button>
          )}
        </div>
      </div>

      {/* Banner if GSheet not connected */}
      {!sheetConnected && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
            <span>
              Google Sheets belum terhubung. Perubahan shift &amp; jam In/Out tersimpan lokal;
              hubungkan Google Sheets agar bisa diedit langsung dari spreadsheet.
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

      {/* Sub-tabs */}
      <div className="flex flex-wrap gap-2 rounded-2xl border border-[#D4AF37]/30 bg-[#0F0D09] p-1.5">
        <button
          type="button"
          onClick={() => setActiveTab('master')}
          className={`flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold transition-all whitespace-nowrap sm:text-sm ${
            activeTab === 'master'
              ? 'gold-btn text-[#0A0907]'
              : 'text-[#E5DEC9] hover:bg-[#1A160E] hover:text-[#F5D87D]'
          }`}
        >
          <CalendarClock className="h-4 w-4 shrink-0" />
          <span>Master Jadwal Shift ({shifts.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('employees')}
          className={`flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold transition-all whitespace-nowrap sm:text-sm ${
            activeTab === 'employees'
              ? 'gold-btn text-[#0A0907]'
              : 'text-[#E5DEC9] hover:bg-[#1A160E] hover:text-[#F5D87D]'
          }`}
        >
          <Clock className="h-4 w-4 shrink-0" />
          <span>Edit Shift &amp; Jam In/Out Karyawan</span>
        </button>
      </div>

      {/* TAB 1: Master Jadwal Shift */}
      {activeTab === 'master' && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            {sheetTitle ? (
              <p className="text-xs text-[#A9A18E]">
                Terhubung ke tab <strong className="font-mono-tabular text-[#F5D87D]">Jadwal_Shift</strong> pada{' '}
                <strong className="text-[#F8F6F0]">{sheetTitle}</strong> — Admin dapat mengedit dari
                sini atau langsung dari Google Sheets.
              </p>
            ) : (
              <p className="text-xs text-[#A9A18E]">
                Filter atau tentukan kantor cabang pada masing-masing jadwal shift.
              </p>
            )}
            <div className="flex items-center gap-2">
              <label htmlFor="shift-branch-filter" className="text-xs text-[#CFC8B8] whitespace-nowrap">
                Kantor Cabang:
              </label>
              <select
                id="shift-branch-filter"
                value={branchFilter}
                onChange={(e) => setBranchFilter(e.target.value)}
                className="rounded-lg border border-[#D4AF37]/30 bg-[#11100c] px-3 py-1.5 text-xs text-[#F8F6F0] focus:border-[#F5D87D] focus:outline-none"
              >
                <option value="all">Semua Cabang ({shifts.length})</option>
                {branchOptions.length > 0 && (
                  <option value="__semua__">Tanpa Cabang (Umum)</option>
                )}
                {branchOptions.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {filteredShifts.length === 0 ? (
            <div className="gold-surface rounded-2xl px-6 py-12 text-center">
              <CalendarClock className="mx-auto h-9 w-9 text-[#D4AF37]/70" />
              <p className="mt-3 text-sm font-medium text-[#F8F6F0]">
                {shifts.length === 0
                  ? 'Belum ada jadwal shift'
                  : 'Tidak ada jadwal shift untuk cabang ini'}
              </p>
              <p className="mt-1 text-xs text-[#A9A18E]">
                Klik &ldquo;Tambah Jadwal Shift&rdquo; untuk membuat jadwal shift sesuai kantor cabang.
              </p>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filteredShifts.map((sh) => (
                <article
                  key={sh.id}
                  className="gold-surface-strong flex flex-col justify-between rounded-2xl p-5"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-mono-tabular text-[11px] font-semibold text-[#E8C352]">
                          {sh.code}
                        </p>
                        <h2 className="mt-0.5 font-display text-lg font-bold text-[#F8F6F0]">
                          {sh.name}
                        </h2>
                      </div>
                      <span
                        className={`text-xs font-semibold ${
                          sh.active ? 'text-emerald-400' : 'text-[#9C9482]'
                        }`}
                      >
                        {sh.active ? 'Aktif' : 'Nonaktif'}
                      </span>
                    </div>

                    <div className="mt-4 grid grid-cols-2 gap-2 rounded-xl border border-[#D4AF37]/25 bg-[#0A0907] p-3 text-center">
                      <div>
                        <p className="text-[10px] uppercase tracking-wider text-[#A9A18E]">
                          Jam Masuk (IN)
                        </p>
                        <p className="mt-1 font-mono-tabular text-xl font-bold text-[#F5D87D]">
                          {sh.clockIn}
                        </p>
                      </div>
                      <div className="border-l border-[#D4AF37]/20">
                        <p className="text-[10px] uppercase tracking-wider text-[#A9A18E]">
                          Jam Pulang (OUT)
                        </p>
                        <p className="mt-1 font-mono-tabular text-xl font-bold text-[#F8F6F0]">
                          {sh.clockOut}
                        </p>
                      </div>
                    </div>

                    <p className="mt-3 flex items-center gap-1.5 text-xs text-[#E8C352]">
                      <MapPin className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate font-medium">
                        {sh.branch?.trim() ? sh.branch : 'Semua Cabang'}
                      </span>
                    </p>
                    <p className="mt-1.5 text-xs text-[#CFC8B8]">
                      Toleransi terlambat:{' '}
                      <strong className="font-mono-tabular text-[#F5D87D]">
                        {sh.lateToleranceMinutes} menit
                      </strong>
                    </p>
                    {sh.note && <p className="mt-1 text-xs text-[#9C9482]">{sh.note}</p>}
                  </div>

                  {isAdmin && (
                    <div className="mt-4 flex items-center justify-between gap-2 border-t border-[#D4AF37]/15 pt-3">
                      <span className="text-[10px] text-[#8F8776]">
                        Sumber: {sh.source === 'gsheet' ? 'Google Sheets' : 'Aplikasi'}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setShiftError(null);
                            setEditingShift(sh);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#D4AF37]/35 px-2.5 py-1.5 text-xs font-medium text-[#F5D87D] hover:bg-white/5"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteShift(sh)}
                          aria-label={`Hapus ${sh.name}`}
                          className="rounded-lg border border-red-500/30 p-1.5 text-red-400 hover:bg-red-500/10"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {/* TAB 2: Edit Shift & Jam In/Out Karyawan */}
      {activeTab === 'employees' && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A9A18E]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari NIK, nama karyawan, divisi, atau shift..."
                className="w-full rounded-lg border border-[#D4AF37]/30 bg-[#11100c] py-2 pl-9 pr-3 text-sm text-[#F8F6F0] placeholder:text-[#787060] focus:border-[#F5D87D] focus:outline-none"
              />
            </div>
            <div className="flex items-center gap-2">
              <label htmlFor="shift-emp-branch" className="text-xs text-[#CFC8B8] whitespace-nowrap">
                Cabang:
              </label>
              <select
                id="shift-emp-branch"
                value={branchFilter}
                onChange={(e) => setBranchFilter(e.target.value)}
                className="rounded-lg border border-[#D4AF37]/30 bg-[#11100c] px-3 py-2 text-xs text-[#F8F6F0] focus:border-[#F5D87D] focus:outline-none"
              >
                <option value="all">Semua Cabang</option>
                {branchOptions.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-center gap-2">
              <label htmlFor="shift-date-filter" className="text-xs text-[#CFC8B8] whitespace-nowrap">
                Tanggal Absensi:
              </label>
              <input
                id="shift-date-filter"
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="rounded-lg border border-[#D4AF37]/30 bg-[#11100c] px-3 py-2 font-mono-tabular text-xs text-[#F8F6F0] focus:border-[#F5D87D] focus:outline-none"
              />
            </div>
          </div>

          <div className="gold-surface overflow-hidden rounded-2xl">
            {employeeRows.length === 0 ? (
              <div className="px-6 py-12 text-center">
                <Clock className="mx-auto h-9 w-9 text-[#D4AF37]/70" />
                <p className="mt-3 text-sm font-medium text-[#F8F6F0]">
                  {employees.length === 0
                    ? 'Data karyawan masih kosong'
                    : 'Tidak ada karyawan sesuai pencarian'}
                </p>
                <p className="mt-1 text-xs text-[#A9A18E]">
                  Tambahkan karyawan di menu Karyawan atau tarik dari Google Sheets terlebih dahulu.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[880px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#D4AF37]/25 bg-[#0D0C09] text-[#A9A18E]">
                      <th className="px-5 py-3 font-medium">NIK &amp; Karyawan</th>
                      <th className="px-4 py-3 font-medium">Jadwal Shift (Tab Karyawan)</th>
                      <th className="px-4 py-3 font-medium">Jam Masuk ({selectedDate})</th>
                      <th className="px-4 py-3 font-medium">Jam Pulang</th>
                      <th className="px-4 py-3 font-medium">Status</th>
                      <th className="px-5 py-3 text-right font-medium">Ubah Jam In/Out</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#D4AF37]/12">
                    {employeeRows.map(({ emp, rec }) => {
                      const shiftOptions = activeShifts.map((s) => formatShiftOption(s));
                      const hasCustomShift = emp.shift && !shiftOptions.includes(emp.shift);
                      return (
                        <tr key={emp.id} className="hover:bg-white/[0.025]">
                          <td className="px-5 py-3">
                            <p className="font-mono-tabular font-semibold text-[#F5D87D]">
                              {emp.nik}
                            </p>
                            <p className="font-medium text-[#F8F6F0]">{emp.name}</p>
                            <p className="text-[11px] text-[#A9A18E]">
                              {emp.division}
                              {emp.branch ? ` · ${emp.branch}` : ''}
                            </p>
                          </td>
                          <td className="px-4 py-3">
                            <select
                              value={emp.shift}
                              onChange={(e) => onUpdateEmployeeShift(emp, e.target.value)}
                              className="w-full max-w-[210px] rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-2.5 py-1.5 font-mono-tabular text-xs text-[#F8F6F0] focus:border-[#F5D87D] focus:outline-none"
                            >
                              {hasCustomShift && <option value={emp.shift}>{emp.shift}</option>}
                              {activeShifts.map((sh) => {
                                const val = formatShiftOption(sh);
                                return (
                                  <option key={sh.id} value={val}>
                                    {sh.name}
                                    {sh.branch ? ` · ${sh.branch}` : ''} ({val})
                                  </option>
                                );
                              })}
                            </select>
                          </td>
                          <td className="px-4 py-3 font-mono-tabular text-[#F5D87D]">
                            {rec?.clockIn || '--:--'}
                          </td>
                          <td className="px-4 py-3 font-mono-tabular text-[#E8E2D4]">
                            {rec?.clockOut || '--:--'}
                          </td>
                          <td className="px-4 py-3">
                            {rec ? (
                              <span
                                className={
                                  rec.status === 'Hadir'
                                    ? 'font-medium text-emerald-400'
                                    : rec.status === 'Terlambat'
                                    ? 'font-medium text-amber-400'
                                    : 'text-[#CFC8B8]'
                                }
                              >
                                {rec.status}
                              </span>
                            ) : (
                              <span className="text-[#787060]">Belum absen</span>
                            )}
                          </td>
                          <td className="px-5 py-3 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => openEditAttendance(emp, rec)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4AF37]/35 bg-[#19150C] px-3 py-1.5 text-xs font-medium text-[#F5D87D] hover:bg-[#241E12]"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                              {rec ? 'Edit Jam' : 'Input Jam'}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Modal: Add / Edit Master Shift */}
      {editingShift && isAdmin && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSubmitShift}
            className="w-full max-w-md rounded-xl border border-[#D4AF37]/45 bg-[#12100c] p-6 shadow-2xl"
          >
            <h2 className="font-display text-lg font-semibold text-[#F5D87D]">
              {editingShift.id ? 'Edit Jadwal Shift' : 'Tambah Jadwal Shift Baru'}
            </h2>
            <p className="mt-1 text-xs text-[#A9A18E]">
              Perubahan akan disinkronkan ke tab <strong>Jadwal_Shift</strong> pada Google Sheets.
            </p>

            <div className="mt-4 space-y-3 text-sm">
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs text-[#CFC8B8]">Kode</label>
                  <input
                    required
                    value={editingShift.code || ''}
                    onChange={(e) =>
                      setEditingShift({ ...editingShift, code: e.target.value.toUpperCase() })
                    }
                    placeholder="SH-PAGI"
                    className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2 font-mono-tabular text-xs text-[#F5D87D] focus:border-[#F5D87D] focus:outline-none"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block text-xs text-[#CFC8B8]">Nama Shift</label>
                  <input
                    required
                    value={editingShift.name || ''}
                    onChange={(e) => setEditingShift({ ...editingShift, name: e.target.value })}
                    placeholder="Contoh: Shift Pagi"
                    className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2 text-xs text-[#F8F6F0] focus:border-[#F5D87D] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-[#CFC8B8]">
                  Kantor Cabang <span className="text-[#8F8776]">(sesuai input / kosong = Semua Cabang)</span>
                </label>
                <input
                  list="shift-branch-options"
                  value={editingShift.branch || ''}
                  onChange={(e) => setEditingShift({ ...editingShift, branch: e.target.value })}
                  placeholder="Pilih atau ketik nama kantor cabang..."
                  className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2 text-xs text-[#F8F6F0] placeholder:text-[#787060] focus:border-[#F5D87D] focus:outline-none"
                />
                <datalist id="shift-branch-options">
                  {branchOptions.map((b) => (
                    <option key={b} value={b} />
                  ))}
                </datalist>
                <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#A9A18E]">
                  <span>
                    {mapLocations.length === 0 && branchOptions.length === 0
                      ? 'Pilihan cabang masih kosong. Tambahkan dari menu Kantor Cabang Admin atau ketik langsung.'
                      : 'Pilihan berasal dari menu Kantor Cabang Admin.'}
                  </span>
                  {onGoToBranches && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingShift(null);
                        onGoToBranches();
                      }}
                      className="font-medium text-[#F5D87D] hover:underline whitespace-nowrap"
                    >
                      Kelola Kantor Cabang &rarr;
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-[#CFC8B8]">Jam Masuk (WIB)</label>
                  <input
                    required
                    type="time"
                    value={editingShift.clockIn || '08:00'}
                    onChange={(e) => setEditingShift({ ...editingShift, clockIn: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2 font-mono-tabular text-xs text-[#F8F6F0] focus:border-[#F5D87D] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#CFC8B8]">Jam Pulang (WIB)</label>
                  <input
                    required
                    type="time"
                    value={editingShift.clockOut || '17:00'}
                    onChange={(e) => setEditingShift({ ...editingShift, clockOut: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2 font-mono-tabular text-xs text-[#F8F6F0] focus:border-[#F5D87D] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-[#CFC8B8]">Toleransi (Menit)</label>
                  <input
                    type="number"
                    min={0}
                    max={180}
                    value={editingShift.lateToleranceMinutes ?? 15}
                    onChange={(e) =>
                      setEditingShift({
                        ...editingShift,
                        lateToleranceMinutes: Number(e.target.value),
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2 font-mono-tabular text-xs text-[#F8F6F0] focus:border-[#F5D87D] focus:outline-none"
                  />
                </div>
                <label className="flex items-center gap-2 self-end pb-2 text-xs text-[#CFC8B8]">
                  <input
                    type="checkbox"
                    checked={editingShift.active ?? true}
                    onChange={(e) => setEditingShift({ ...editingShift, active: e.target.checked })}
                    className="accent-[#D4AF37]"
                  />
                  Shift Aktif
                </label>
              </div>

              <div>
                <label className="block text-xs text-[#CFC8B8]">Keterangan (opsional)</label>
                <input
                  value={editingShift.note || ''}
                  onChange={(e) => setEditingShift({ ...editingShift, note: e.target.value })}
                  placeholder="Catatan operasional shift..."
                  className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2 text-xs text-[#F8F6F0] focus:border-[#F5D87D] focus:outline-none"
                />
              </div>
            </div>

            {shiftError && <p className="mt-3 text-xs text-red-400">{shiftError}</p>}

            <div className="mt-6 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setEditingShift(null)}
                className="rounded-lg border border-[#D4AF37]/30 px-4 py-2 text-xs font-medium text-[#E8E2D4] hover:bg-white/5"
              >
                Batal
              </button>
              <button type="submit" className="gold-btn rounded-lg px-4 py-2 text-xs">
                Simpan &amp; Sinkron GSheet
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Edit / Input Jam In & Out Karyawan */}
      {editingAtt && isAdmin && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSubmitAttendance}
            className="w-full max-w-md rounded-xl border border-[#D4AF37]/45 bg-[#12100c] p-6 shadow-2xl"
          >
            <h2 className="font-display text-lg font-semibold text-[#F5D87D]">
              {editingAtt.isNew ? 'Input Jam In / Out Manual' : 'Edit Jam In / Out'}
            </h2>
            <p className="mt-1 text-xs text-[#A9A18E]">
              {editingAtt.record.employeeName} ({editingAtt.record.nik}) · {editingAtt.record.date}{' '}
              — dikirim ke tab <strong>Absensi</strong> Google Sheets.
            </p>

            <div className="mt-4 space-y-3 text-sm">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-[#CFC8B8]">Jam Masuk (IN)</label>
                  <input
                    required
                    value={editingAtt.record.clockIn}
                    onChange={(e) =>
                      setEditingAtt({
                        ...editingAtt,
                        record: { ...editingAtt.record, clockIn: e.target.value },
                      })
                    }
                    placeholder="08:00:00"
                    className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2 font-mono-tabular text-xs text-[#F5D87D] focus:border-[#F5D87D] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#CFC8B8]">Jam Pulang (OUT)</label>
                  <input
                    value={editingAtt.record.clockOut}
                    onChange={(e) =>
                      setEditingAtt({
                        ...editingAtt,
                        record: { ...editingAtt.record, clockOut: e.target.value },
                      })
                    }
                    placeholder="17:00:00"
                    className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2 font-mono-tabular text-xs text-[#F8F6F0] focus:border-[#F5D87D] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-[#CFC8B8]">Status Kehadiran</label>
                <select
                  value={editingAtt.record.status}
                  onChange={(e) =>
                    setEditingAtt({
                      ...editingAtt,
                      record: {
                        ...editingAtt.record,
                        status: e.target.value as AttendanceStatus,
                      },
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2 text-xs text-[#F8F6F0] focus:border-[#F5D87D] focus:outline-none"
                >
                  <option value="Hadir">Hadir</option>
                  <option value="Terlambat">Terlambat</option>
                  <option value="Izin">Izin</option>
                  <option value="Sakit">Sakit</option>
                  <option value="Alpa">Alpa</option>
                </select>
              </div>

              <div>
                <label className="block text-xs text-[#CFC8B8]">Catatan Perubahan</label>
                <input
                  value={editingAtt.record.note}
                  onChange={(e) =>
                    setEditingAtt({
                      ...editingAtt,
                      record: { ...editingAtt.record, note: e.target.value },
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2 text-xs text-[#F8F6F0] focus:border-[#F5D87D] focus:outline-none"
                />
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setEditingAtt(null)}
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
