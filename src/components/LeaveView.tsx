import { FormEvent, useMemo, useState } from 'react';
import {
  CalendarDays,
  CheckCircle2,
  Clock,
  Download,
  HeartHandshake,
  Pencil,
  Repeat,
  Search,
  Send,
  Stethoscope,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import {
  Employee,
  LeaveRequest,
  LeaveStatus,
  LeaveType,
  UserRole,
} from '../types/attendance';
import { downloadCSV, formatDateShortID, todayISO } from '../lib/geo';

interface LeaveViewProps {
  currentUserEmail: string;
  currentUserName: string;
  effectiveRole: UserRole;
  employees: Employee[];
  leaves: LeaveRequest[];
  sheetConnected: boolean;
  onCreateLeave: (leave: LeaveRequest) => void;
  onUpdateLeave: (leave: LeaveRequest) => void;
  onDeleteLeave: (leave: LeaveRequest) => void;
}

const LEAVE_CATEGORIES: {
  id: LeaveType;
  label: string;
  desc: string;
  icon: typeof Stethoscope;
}[] = [
  {
    id: 'Sakit',
    label: 'Sakit',
    desc: 'Izin istirahat karena sakit atau perawatan medis.',
    icon: Stethoscope,
  },
  {
    id: 'Keperluan Keluarga',
    label: 'Keperluan Keluarga',
    desc: 'Izin urusan keluarga mendesak atau acara penting.',
    icon: HeartHandshake,
  },
  {
    id: 'Tukar Jaga',
    label: 'Tukar Jaga',
    desc: 'Pengajuan tukar shift dengan rekan jaga / vendor.',
    icon: Repeat,
  },
  {
    id: 'Lembur',
    label: 'Lembur',
    desc: 'Pengajuan kerja lembur di luar jam shift reguler.',
    icon: Clock,
  },
];

const SHIFT_OPTIONS = [
  'Pagi (07:00 - 16:00)',
  'Reguler (08:00 - 17:00)',
  'Sore (14:00 - 22:00)',
  'Malam (22:00 - 07:00)',
];

function computeOvertimeHours(startTime: string, endTime: string): number {
  if (!startTime || !endTime) return 0;
  const [sh, sm] = startTime.split(':').map(Number);
  const [eh, em] = endTime.split(':').map(Number);
  if ([sh, sm, eh, em].some((v) => Number.isNaN(v))) return 0;
  let diffMin = eh * 60 + em - (sh * 60 + sm);
  if (diffMin <= 0) diffMin += 24 * 60; // overnight shift wrap
  return Number((diffMin / 60).toFixed(2));
}

function statusBadgeClass(status: LeaveStatus): string {
  if (status === 'Disetujui') return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35';
  if (status === 'Ditolak') return 'bg-red-500/15 text-red-300 border-red-500/35';
  return 'bg-amber-500/15 text-amber-200 border-amber-500/35';
}

export function LeaveView({
  currentUserEmail,
  currentUserName,
  effectiveRole,
  employees,
  leaves,
  sheetConnected,
  onCreateLeave,
  onUpdateLeave,
  onDeleteLeave,
}: LeaveViewProps) {
  const isAdmin = effectiveRole === 'admin';
  const today = todayISO();

  // Matched employee profile for logged-in user
  const selfEmployee = useMemo(
    () => employees.find((e) => e.email.toLowerCase() === currentUserEmail.toLowerCase()) || null,
    [employees, currentUserEmail]
  );

  // Active leave category for submission form
  const [selectedType, setSelectedType] = useState<LeaveType>('Sakit');

  // Form fields
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>('');
  const [startDate, setStartDate] = useState<string>(today);
  const [endDate, setEndDate] = useState<string>(today);
  const [startTime, setStartTime] = useState<string>('17:00');
  const [endTime, setEndTime] = useState<string>('20:00');
  const [swapName, setSwapName] = useState<string>('');
  const [swapShift, setSwapShift] = useState<string>(SHIFT_OPTIONS[0]);
  const [swapVendor, setSwapVendor] = useState<string>('');
  const [reason, setReason] = useState<string>('');
  const [formError, setFormError] = useState<string | null>(null);

  // List filters
  const [filterType, setFilterType] = useState<'Semua' | LeaveType>('Semua');
  const [filterStatus, setFilterStatus] = useState<'Semua' | LeaveStatus>('Semua');
  const [search, setSearch] = useState<string>('');

  // Admin Edit modal
  const [editing, setEditing] = useState<LeaveRequest | null>(null);
  const [editForm, setEditForm] = useState<LeaveRequest | null>(null);

  const computedHours = useMemo(
    () => (selectedType === 'Lembur' ? computeOvertimeHours(startTime, endTime) : 0),
    [selectedType, startTime, endTime]
  );

  const editComputedHours = useMemo(
    () =>
      editForm && editForm.type === 'Lembur'
        ? computeOvertimeHours(editForm.startTime, editForm.endTime)
        : 0,
    [editForm]
  );

  // Visible rows based on role
  const roleScopedLeaves = useMemo(() => {
    if (isAdmin) return leaves;
    return leaves.filter((l) => l.email.toLowerCase() === currentUserEmail.toLowerCase());
  }, [isAdmin, leaves, currentUserEmail]);

  const filteredLeaves = useMemo(() => {
    const q = search.trim().toLowerCase();
    return roleScopedLeaves.filter((l) => {
      if (filterType !== 'Semua' && l.type !== filterType) return false;
      if (filterStatus !== 'Semua' && l.status !== filterStatus) return false;
      if (q) {
        const hay = `${l.nik} ${l.employeeName} ${l.type} ${l.swapName} ${l.swapShift} ${l.swapVendor} ${l.reason} ${l.division}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [roleScopedLeaves, filterType, filterStatus, search]);

  // Summary metrics
  const stats = useMemo(() => {
    const pending = roleScopedLeaves.filter((l) => l.status === 'Menunggu').length;
    const approved = roleScopedLeaves.filter((l) => l.status === 'Disetujui').length;
    const rejected = roleScopedLeaves.filter((l) => l.status === 'Ditolak').length;
    const overtimeHours = roleScopedLeaves
      .filter((l) => l.type === 'Lembur' && l.status !== 'Ditolak')
      .reduce((acc, cur) => acc + (Number(cur.totalHours) || 0), 0);
    return { pending, approved, rejected, overtimeHours: Number(overtimeHours.toFixed(1)) };
  }, [roleScopedLeaves]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!startDate) {
      setFormError('Tanggal wajib diisi.');
      return;
    }

    if ((selectedType === 'Sakit' || selectedType === 'Keperluan Keluarga') && endDate < startDate) {
      setFormError('Tanggal selesai tidak boleh lebih awal dari tanggal mulai.');
      return;
    }

    if (selectedType === 'Tukar Jaga') {
      if (!swapName.trim() || !swapShift.trim() || !swapVendor.trim()) {
        setFormError('Untuk Tukar Jaga, kolom Nama, Shift, dan Vendor wajib diisi.');
        return;
      }
    }

    if (selectedType === 'Lembur') {
      if (!startTime || !endTime || computedHours <= 0) {
        setFormError('Jam mulai dan jam selesai lembur harus valid.');
        return;
      }
    }

    if (!reason.trim()) {
      setFormError('Alasan / keterangan pengajuan wajib diisi.');
      return;
    }

    const pickedEmp =
      isAdmin && selectedEmployeeId
        ? employees.find((emp) => emp.id === selectedEmployeeId) || selfEmployee
        : selfEmployee;

    const nowIso = new Date().toISOString();
    const newLeave: LeaveRequest = {
      id: `lv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      nik: pickedEmp?.nik || (isAdmin ? 'SKB-ADM' : 'SKB-USER'),
      employeeName: pickedEmp?.name || currentUserName,
      email: (pickedEmp?.email || currentUserEmail).toLowerCase(),
      division: pickedEmp?.division || 'Operasional',
      branch: pickedEmp?.branch || '',
      type: selectedType,
      startDate,
      endDate: selectedType === 'Tukar Jaga' || selectedType === 'Lembur' ? startDate : endDate || startDate,
      startTime: selectedType === 'Lembur' ? startTime : '',
      endTime: selectedType === 'Lembur' ? endTime : '',
      totalHours: selectedType === 'Lembur' ? computedHours : 0,
      swapName: selectedType === 'Tukar Jaga' ? swapName.trim() : '',
      swapShift: selectedType === 'Tukar Jaga' ? swapShift.trim() : '',
      swapVendor: selectedType === 'Tukar Jaga' ? swapVendor.trim() : '',
      reason: reason.trim(),
      status: 'Menunggu',
      approvedBy: '',
      adminNote: '',
      createdAt: nowIso,
      updatedAt: nowIso,
      source: 'app',
    };

    onCreateLeave(newLeave);
    setReason('');
    setSwapName('');
    setSwapVendor('');
    setFormError(null);
  };

  const handleQuickDecision = (leave: LeaveRequest, status: LeaveStatus) => {
    onUpdateLeave({
      ...leave,
      status,
      approvedBy: currentUserEmail,
      updatedAt: new Date().toISOString(),
      source: 'app',
    });
  };

  const openEditModal = (leave: LeaveRequest) => {
    setEditing(leave);
    setEditForm({ ...leave });
  };

  const handleSaveEdit = (e: FormEvent) => {
    e.preventDefault();
    if (!editForm) return;
    onUpdateLeave({
      ...editForm,
      totalHours: editForm.type === 'Lembur' ? editComputedHours : 0,
      approvedBy: editForm.status !== 'Menunggu' ? editForm.approvedBy || currentUserEmail : '',
      updatedAt: new Date().toISOString(),
      source: 'app',
    });
    setEditing(null);
    setEditForm(null);
  };

  const handleExportCSV = () => {
    downloadCSV(
      `SIKABIMA_Cuti_Izin_${today}.csv`,
      [
        'ID',
        'NIK',
        'Nama',
        'Email',
        'Divisi',
        'Jenis',
        'Tanggal Mulai',
        'Tanggal Selesai',
        'Jam Mulai',
        'Jam Selesai',
        'Total Jam',
        'Nama Pengganti',
        'Shift Tukar',
        'Vendor',
        'Keterangan',
        'Status',
        'Diproses Oleh',
        'Catatan Admin',
      ],
      filteredLeaves.map((l) => [
        l.id,
        l.nik,
        l.employeeName,
        l.email,
        l.division,
        l.type,
        l.startDate,
        l.endDate,
        l.startTime,
        l.endTime,
        l.totalHours,
        l.swapName,
        l.swapShift,
        l.swapVendor,
        l.reason,
        l.status,
        l.approvedBy,
        l.adminNote,
      ])
    );
  };

  const activeCategoryMeta =
    LEAVE_CATEGORIES.find((c) => c.id === selectedType) || LEAVE_CATEGORIES[0];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#D4AF37]/25 pb-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#F8F6F0]">
            {isAdmin ? 'Manajemen Cuti, Izin & Lembur' : 'Pengajuan Cuti & Izin'}
          </h1>
          <p className="mt-1 text-sm text-[#A9A18E]">
            {isAdmin
              ? 'Kelola pengajuan Sakit, Keperluan Keluarga, Tukar Jaga, dan Lembur seluruh karyawan.'
              : 'Ajukan Sakit, Keperluan Keluarga, Tukar Jaga, atau Lembur dan pantau status persetujuan.'}
          </p>
        </div>
        {sheetConnected && (
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 py-1.5 text-xs text-emerald-300 whitespace-nowrap shrink-0">
            <CalendarDays className="h-3.5 w-3.5" />
            Tersinkron Tab Cuti_Izin
          </span>
        )}
      </div>

      {/* KPI Counters */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="gold-surface rounded-2xl p-4">
          <p className="text-xs text-[#A9A18E]">Menunggu Persetujuan</p>
          <p className="mt-1 font-display text-2xl font-bold font-mono-tabular text-amber-300">
            {stats.pending}
          </p>
        </div>
        <div className="gold-surface rounded-2xl p-4">
          <p className="text-xs text-[#A9A18E]">Disetujui</p>
          <p className="mt-1 font-display text-2xl font-bold font-mono-tabular text-emerald-300">
            {stats.approved}
          </p>
        </div>
        <div className="gold-surface rounded-2xl p-4">
          <p className="text-xs text-[#A9A18E]">Ditolak</p>
          <p className="mt-1 font-display text-2xl font-bold font-mono-tabular text-red-300">
            {stats.rejected}
          </p>
        </div>
        <div className="gold-surface rounded-2xl p-4">
          <p className="text-xs text-[#A9A18E]">Total Jam Lembur</p>
          <p className="mt-1 font-display text-2xl font-bold font-mono-tabular text-[#F5D87D]">
            {stats.overtimeHours} <span className="text-sm font-medium text-[#A9A18E]">jam</span>
          </p>
        </div>
      </div>

      {/* Form Section */}
      <section className="gold-surface-strong rounded-2xl p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#F8F6F0]">
              Formulir Pengajuan Baru
            </h2>
            <p className="mt-0.5 text-xs text-[#A9A18E]">{activeCategoryMeta.desc}</p>
          </div>
        </div>

        {/* 4 Category Selector */}
        <div className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {LEAVE_CATEGORIES.map((cat) => {
            const Icon = cat.icon;
            const active = selectedType === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  setSelectedType(cat.id);
                  setFormError(null);
                }}
                className={`flex items-center gap-3 rounded-xl border px-4 py-3 text-left transition-all whitespace-nowrap ${
                  active
                    ? 'gold-btn border-transparent text-[#0A0907]'
                    : 'border-[#D4AF37]/30 bg-[#0A0907] text-[#E5DEC9] hover:border-[#D4AF37]/60 hover:bg-[#1A160E] hover:text-[#F5D87D]'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="text-xs font-semibold sm:text-sm">{cat.label}</span>
              </button>
            );
          })}
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {/* Optional employee selector for Admin */}
          {isAdmin && employees.length > 0 && (
            <div>
              <label htmlFor="leave-employee" className="block text-xs text-[#CFC8B8]">
                Atas Nama Karyawan (Opsional — kosongkan untuk akun Anda sendiri)
              </label>
              <select
                id="leave-employee"
                value={selectedEmployeeId}
                onChange={(e) => setSelectedEmployeeId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2.5 text-sm text-[#F8F6F0] focus:border-[#F5D87D] focus:outline-none"
              >
                <option value="">
                  {selfEmployee ? `${selfEmployee.nik} — ${selfEmployee.name} (Anda)` : `${currentUserName} (Anda)`}
                </option>
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.nik} — {emp.name} ({emp.division})
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Conditional inputs per category */}
          {(selectedType === 'Sakit' || selectedType === 'Keperluan Keluarga') && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="leave-start" className="block text-xs text-[#CFC8B8]">
                  Tanggal Mulai
                </label>
                <input
                  id="leave-start"
                  type="date"
                  value={startDate}
                  onChange={(e) => {
                    setStartDate(e.target.value);
                    if (endDate < e.target.value) setEndDate(e.target.value);
                  }}
                  required
                  className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2.5 text-sm text-[#F8F6F0] focus:border-[#F5D87D] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="leave-end" className="block text-xs text-[#CFC8B8]">
                  Tanggal Selesai
                </label>
                <input
                  id="leave-end"
                  type="date"
                  min={startDate}
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  required
                  className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2.5 text-sm text-[#F8F6F0] focus:border-[#F5D87D] focus:outline-none"
                />
              </div>
            </div>
          )}

          {selectedType === 'Tukar Jaga' && (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label htmlFor="swap-date" className="block text-xs text-[#CFC8B8]">
                  Tanggal Tukar Jaga
                </label>
                <input
                  id="swap-date"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  required
                  className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2.5 text-sm text-[#F8F6F0] focus:border-[#F5D87D] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="swap-name" className="block text-xs text-[#CFC8B8]">
                  Nama (Rekan Pengganti) *
                </label>
                <input
                  id="swap-name"
                  type="text"
                  value={swapName}
                  onChange={(e) => setSwapName(e.target.value)}
                  placeholder="Contoh: Budi Santoso"
                  required
                  className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2.5 text-sm text-[#F8F6F0] placeholder:text-[#787060] focus:border-[#F5D87D] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="swap-shift" className="block text-xs text-[#CFC8B8]">
                  Shift *
                </label>
                <select
                  id="swap-shift"
                  value={swapShift}
                  onChange={(e) => setSwapShift(e.target.value)}
                  required
                  className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2.5 text-sm text-[#F8F6F0] focus:border-[#F5D87D] focus:outline-none"
                >
                  {SHIFT_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="swap-vendor" className="block text-xs text-[#CFC8B8]">
                  Vendor *
                </label>
                <input
                  id="swap-vendor"
                  type="text"
                  value={swapVendor}
                  onChange={(e) => setSwapVendor(e.target.value)}
                  placeholder="Contoh: PT Sigap Karya"
                  required
                  className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2.5 text-sm text-[#F8F6F0] placeholder:text-[#787060] focus:border-[#F5D87D] focus:outline-none"
                />
              </div>
            </div>
          )}

          {selectedType === 'Lembur' && (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label htmlFor="ot-date" className="block text-xs text-[#CFC8B8]">
                  Tanggal Lembur
                </label>
                <input
                  id="ot-date"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  required
                  className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2.5 text-sm text-[#F8F6F0] focus:border-[#F5D87D] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="ot-start" className="block text-xs text-[#CFC8B8]">
                  Jam Mulai
                </label>
                <input
                  id="ot-start"
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  required
                  className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2.5 font-mono-tabular text-sm text-[#F8F6F0] focus:border-[#F5D87D] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="ot-end" className="block text-xs text-[#CFC8B8]">
                  Jam Selesai
                </label>
                <input
                  id="ot-end"
                  type="time"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  required
                  className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2.5 font-mono-tabular text-sm text-[#F8F6F0] focus:border-[#F5D87D] focus:outline-none"
                />
              </div>
              <div>
                <span className="block text-xs text-[#CFC8B8]">Durasi Lembur</span>
                <div className="mt-1 flex h-[42px] items-center rounded-lg border border-[#D4AF37]/30 bg-[#18140C] px-3 font-mono-tabular text-sm font-semibold text-[#F5D87D]">
                  {computedHours} jam
                </div>
              </div>
            </div>
          )}

          <div>
            <label htmlFor="leave-reason" className="block text-xs text-[#CFC8B8]">
              {selectedType === 'Sakit'
                ? 'Keluhan / Keterangan Medis *'
                : selectedType === 'Keperluan Keluarga'
                ? 'Detail Keperluan Keluarga *'
                : selectedType === 'Tukar Jaga'
                ? 'Alasan Tukar Jaga *'
                : 'Uraian Pekerjaan Lembur *'}
            </label>
            <textarea
              id="leave-reason"
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={
                selectedType === 'Tukar Jaga'
                  ? 'Tuliskan lokasi pos atau alasan tukar jaga...'
                  : selectedType === 'Lembur'
                  ? 'Tuliskan tugas atau proyek yang dikerjakan saat lembur...'
                  : 'Tuliskan keterangan lengkap pengajuan...'
              }
              required
              className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2.5 text-sm text-[#F8F6F0] placeholder:text-[#787060] focus:border-[#F5D87D] focus:outline-none"
            />
          </div>

          {formError && (
            <p className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300">
              {formError}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <p className="text-xs text-[#A9A18E]">
              Pengaju: <span className="font-medium text-[#F8F6F0]">{currentUserName}</span> (
              {currentUserEmail})
            </p>
            <button
              type="submit"
              className="gold-btn inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm whitespace-nowrap shrink-0"
            >
              <Send className="h-4 w-4" />
              Kirim Pengajuan {selectedType}
            </button>
          </div>
        </form>
      </section>

      {/* Requests Table */}
      <section className="gold-surface rounded-2xl p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-base font-semibold text-[#F8F6F0]">
            {isAdmin ? 'Daftar Semua Pengajuan' : 'Riwayat Pengajuan Saya'} ({filteredLeaves.length})
          </h2>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#A9A18E]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari nama, vendor..."
                className="w-44 rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] py-1.5 pl-8 pr-3 text-xs text-[#F8F6F0] placeholder:text-[#787060] focus:border-[#F5D87D] focus:outline-none sm:w-52"
              />
            </div>

            <select
              value={filterType}
              onChange={(e) => setFilterType(e.target.value as 'Semua' | LeaveType)}
              className="rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-2.5 py-1.5 text-xs text-[#F8F6F0] focus:border-[#F5D87D] focus:outline-none"
            >
              <option value="Semua">Semua Jenis</option>
              {LEAVE_CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>

            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value as 'Semua' | LeaveStatus)}
              className="rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-2.5 py-1.5 text-xs text-[#F8F6F0] focus:border-[#F5D87D] focus:outline-none"
            >
              <option value="Semua">Semua Status</option>
              <option value="Menunggu">Menunggu</option>
              <option value="Disetujui">Disetujui</option>
              <option value="Ditolak">Ditolak</option>
            </select>

            <button
              type="button"
              onClick={handleExportCSV}
              disabled={filteredLeaves.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4AF37]/40 bg-[#1B170E] px-3 py-1.5 text-xs font-medium text-[#F5D87D] hover:bg-[#262013] whitespace-nowrap shrink-0 disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5" />
              CSV
            </button>
          </div>
        </div>

        {filteredLeaves.length === 0 ? (
          <div className="mt-6 rounded-xl border border-dashed border-[#D4AF37]/25 bg-[#0A0907]/60 px-4 py-10 text-center">
            <CalendarDays className="mx-auto h-8 w-8 text-[#D4AF37]/60" />
            <p className="mt-2 text-sm font-medium text-[#F0E9D4]">Belum ada pengajuan</p>
            <p className="mt-1 text-xs text-[#A9A18E]">
              Pilih salah satu kategori di atas untuk mengajukan Sakit, Keperluan Keluarga, Tukar
              Jaga, atau Lembur.
            </p>
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-xs">
              <thead>
                <tr className="border-b border-[#D4AF37]/25 text-[#A9A18E]">
                  <th className="py-2.5 pr-3 font-medium">Karyawan</th>
                  <th className="py-2.5 pr-3 font-medium">Jenis</th>
                  <th className="py-2.5 pr-3 font-medium">Jadwal</th>
                  <th className="py-2.5 pr-3 font-medium">Detail Khusus</th>
                  <th className="py-2.5 pr-3 font-medium">Keterangan</th>
                  <th className="py-2.5 pr-3 font-medium">Status</th>
                  {isAdmin && <th className="py-2.5 text-right font-medium">Aksi Admin</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D4AF37]/12">
                {filteredLeaves.map((item) => (
                  <tr key={item.id} className="align-top hover:bg-white/[0.02]">
                    <td className="py-3 pr-3">
                      <p className="font-semibold text-[#F8F6F0]">{item.employeeName}</p>
                      <p className="font-mono-tabular text-[11px] text-[#A9A18E]">
                        {item.nik} · {item.division}
                      </p>
                    </td>
                    <td className="py-3 pr-3 whitespace-nowrap">
                      <span className="font-medium text-[#F5D87D]">{item.type}</span>
                    </td>
                    <td className="py-3 pr-3 font-mono-tabular text-[#E8E2D4] whitespace-nowrap">
                      {formatDateShortID(item.startDate)}
                      {item.endDate && item.endDate !== item.startDate
                        ? ` – ${formatDateShortID(item.endDate)}`
                        : ''}
                    </td>
                    <td className="py-3 pr-3 text-[#CFC8B8]">
                      {item.type === 'Tukar Jaga' ? (
                        <div className="space-y-0.5">
                          <p>
                            <span className="text-[#A9A18E]">Nama:</span> {item.swapName}
                          </p>
                          <p>
                            <span className="text-[#A9A18E]">Shift:</span> {item.swapShift}
                          </p>
                          <p>
                            <span className="text-[#A9A18E]">Vendor:</span> {item.swapVendor}
                          </p>
                        </div>
                      ) : item.type === 'Lembur' ? (
                        <span className="font-mono-tabular text-[#F5D87D]">
                          {item.startTime}–{item.endTime} ({item.totalHours} jam)
                        </span>
                      ) : (
                        <span className="text-[#787060]">-</span>
                      )}
                    </td>
                    <td className="py-3 pr-3 max-w-[220px] text-[#CFC8B8]">
                      <p>{item.reason}</p>
                      {item.adminNote && (
                        <p className="mt-1 text-[11px] text-[#E8C352]">
                          Catatan: {item.adminNote}
                        </p>
                      )}
                    </td>
                    <td className="py-3 pr-3 whitespace-nowrap">
                      <span
                        className={`inline-block rounded-md border px-2 py-0.5 text-[11px] font-medium ${statusBadgeClass(
                          item.status
                        )}`}
                      >
                        {item.status}
                      </span>
                    </td>
                    {isAdmin && (
                      <td className="py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {item.status !== 'Disetujui' && (
                            <button
                              type="button"
                              onClick={() => handleQuickDecision(item, 'Disetujui')}
                              title="Setujui"
                              className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 p-1.5 text-emerald-300 hover:bg-emerald-500/20"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {item.status !== 'Ditolak' && (
                            <button
                              type="button"
                              onClick={() => handleQuickDecision(item, 'Ditolak')}
                              title="Tolak"
                              className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-1.5 text-amber-300 hover:bg-amber-500/20"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openEditModal(item)}
                            title="Edit pengajuan"
                            className="rounded-lg border border-[#D4AF37]/35 bg-[#1B170E] p-1.5 text-[#F5D87D] hover:bg-[#2A2315]"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteLeave(item)}
                            title="Hapus pengajuan"
                            className="rounded-lg border border-red-500/35 bg-red-500/10 p-1.5 text-red-300 hover:bg-red-500/20"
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

      {/* Admin Edit Modal */}
      {isAdmin && editing && editForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="gold-surface-strong w-full max-w-lg rounded-2xl p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#D4AF37]/25 pb-3">
              <h3 className="font-display text-lg font-semibold text-[#F8F6F0]">
                Edit Pengajuan {editing.employeeName}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setEditing(null);
                  setEditForm(null);
                }}
                className="text-[#A9A18E] hover:text-[#F8F6F0]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="mt-4 space-y-3.5 text-xs">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-[#CFC8B8]">Jenis</label>
                  <select
                    value={editForm.type}
                    onChange={(e) =>
                      setEditForm({ ...editForm, type: e.target.value as LeaveType })
                    }
                    className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2 text-[#F8F6F0]"
                  >
                    {LEAVE_CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[#CFC8B8]">Status</label>
                  <select
                    value={editForm.status}
                    onChange={(e) =>
                      setEditForm({ ...editForm, status: e.target.value as LeaveStatus })
                    }
                    className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2 text-[#F8F6F0]"
                  >
                    <option value="Menunggu">Menunggu</option>
                    <option value="Disetujui">Disetujui</option>
                    <option value="Ditolak">Ditolak</option>
                  </select>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-[#CFC8B8]">Tanggal Mulai</label>
                  <input
                    type="date"
                    value={editForm.startDate}
                    onChange={(e) => setEditForm({ ...editForm, startDate: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2 text-[#F8F6F0]"
                  />
                </div>
                <div>
                  <label className="block text-[#CFC8B8]">Tanggal Selesai</label>
                  <input
                    type="date"
                    value={editForm.endDate}
                    onChange={(e) => setEditForm({ ...editForm, endDate: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2 text-[#F8F6F0]"
                  />
                </div>
              </div>

              {editForm.type === 'Tukar Jaga' && (
                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label className="block text-[#CFC8B8]">Nama</label>
                    <input
                      type="text"
                      value={editForm.swapName}
                      onChange={(e) => setEditForm({ ...editForm, swapName: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2 text-[#F8F6F0]"
                    />
                  </div>
                  <div>
                    <label className="block text-[#CFC8B8]">Shift</label>
                    <input
                      type="text"
                      value={editForm.swapShift}
                      onChange={(e) => setEditForm({ ...editForm, swapShift: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2 text-[#F8F6F0]"
                    />
                  </div>
                  <div>
                    <label className="block text-[#CFC8B8]">Vendor</label>
                    <input
                      type="text"
                      value={editForm.swapVendor}
                      onChange={(e) => setEditForm({ ...editForm, swapVendor: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2 text-[#F8F6F0]"
                    />
                  </div>
                </div>
              )}

              {editForm.type === 'Lembur' && (
                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label className="block text-[#CFC8B8]">Jam Mulai</label>
                    <input
                      type="time"
                      value={editForm.startTime}
                      onChange={(e) => setEditForm({ ...editForm, startTime: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2 font-mono-tabular text-[#F8F6F0]"
                    />
                  </div>
                  <div>
                    <label className="block text-[#CFC8B8]">Jam Selesai</label>
                    <input
                      type="time"
                      value={editForm.endTime}
                      onChange={(e) => setEditForm({ ...editForm, endTime: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2 font-mono-tabular text-[#F8F6F0]"
                    />
                  </div>
                  <div>
                    <span className="block text-[#CFC8B8]">Total Jam</span>
                    <div className="mt-1 rounded-lg border border-[#D4AF37]/30 bg-[#18140C] px-3 py-2 font-mono-tabular text-[#F5D87D]">
                      {editComputedHours} jam
                    </div>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-[#CFC8B8]">Keterangan Pengajuan</label>
                <textarea
                  rows={2}
                  value={editForm.reason}
                  onChange={(e) => setEditForm({ ...editForm, reason: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2 text-[#F8F6F0]"
                />
              </div>

              <div>
                <label className="block text-[#CFC8B8]">Catatan Admin</label>
                <input
                  type="text"
                  value={editForm.adminNote}
                  onChange={(e) => setEditForm({ ...editForm, adminNote: e.target.value })}
                  placeholder="Contoh: Disetujui oleh HRD"
                  className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2 text-[#F8F6F0]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditing(null);
                    setEditForm(null);
                  }}
                  className="rounded-lg border border-[#D4AF37]/30 px-4 py-2 text-[#CFC8B8] hover:bg-white/5"
                >
                  Batal
                </button>
                <button type="submit" className="gold-btn rounded-lg px-4 py-2">
                  Simpan Perubahan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
