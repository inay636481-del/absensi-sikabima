import { FormEvent, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Download,
  Edit3,
  Eye,
  Lock,
  Plus,
  ReceiptText,
  RefreshCw,
  Search,
  Table2,
  Trash2,
  X,
} from 'lucide-react';
import { Employee, Payslip, PayslipStatus, UserRole } from '../types/attendance';
import { formatDateShortID, todayISO } from '../lib/geo';

interface PayslipViewProps {
  currentUserEmail: string;
  currentUserName: string;
  effectiveRole: UserRole;
  companyName: string;
  sheetConnected: boolean;
  sheetTitle: string | null;
  isSyncing?: boolean;
  employees: Employee[];
  payslips: Payslip[];
  onGoToSheets: () => void;
  onRefreshFromSheet?: () => void;
  onCreatePayslip: (payslip: Payslip) => void;
  onUpdatePayslip: (payslip: Payslip) => void;
  onDeletePayslip: (payslip: Payslip) => void;
}

function formatRupiah(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount || 0);
}

function formatPeriodID(period: string): string {
  if (!period || !period.includes('-')) return period || '-';
  const [y, m] = period.split('-');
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
  const idx = Number(m) - 1;
  return `${months[idx] || m} ${y}`;
}

function currentYearMonth(): string {
  return todayISO().slice(0, 7);
}

const RUPIAH_INT_FORMAT = new Intl.NumberFormat('id-ID');

function parseRupiahDigits(raw: string): number {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return 0;
  return Math.min(Number(digits) || 0, 999_999_999_999);
}

function formatQuickChip(amount: number): string {
  if (amount >= 1_000_000) return `+${amount / 1_000_000}jt`;
  if (amount >= 1_000) return `+${amount / 1_000}rb`;
  return `+${amount}`;
}

interface RupiahInputProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
  quickAdds?: number[];
  className?: string;
}

function RupiahInput({ label, value, onChange, quickAdds, className }: RupiahInputProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const displayValue = value > 0 ? RUPIAH_INT_FORMAT.format(value) : '';

  const handleChange = (raw: string, caretPos: number | null) => {
    const digitsBeforeCaret =
      caretPos === null ? null : raw.slice(0, caretPos).replace(/\D/g, '').length;
    const nextNum = parseRupiahDigits(raw);
    onChange(nextNum);

    if (digitsBeforeCaret !== null && nextNum > 0) {
      const formattedNext = RUPIAH_INT_FORMAT.format(nextNum);
      let seen = 0;
      let nextCaret = formattedNext.length;
      if (digitsBeforeCaret === 0) {
        nextCaret = 0;
      } else {
        for (let i = 0; i < formattedNext.length; i++) {
          if (/\d/.test(formattedNext[i])) {
            seen++;
            if (seen === digitsBeforeCaret) {
              nextCaret = i + 1;
              break;
            }
          }
        }
      }
      requestAnimationFrame(() => {
        inputRef.current?.setSelectionRange(nextCaret, nextCaret);
      });
    }
  };

  return (
    <div className={className}>
      <div className="flex min-h-[22px] flex-wrap items-center justify-between gap-2">
        <label className="block text-[#CFC8B8]">{label}</label>
        {quickAdds && quickAdds.length > 0 && (
          <div className="flex items-center gap-1">
            {quickAdds.map((amt) => (
              <button
                key={amt}
                type="button"
                onClick={() => onChange(Math.min((value || 0) + amt, 999_999_999_999))}
                className="rounded border border-[#D4AF37]/25 bg-[#D4AF37]/10 px-1.5 py-0.5 text-[10px] font-medium text-[#F5D87D] transition hover:border-[#F5D87D]/60 hover:bg-[#D4AF37]/20"
              >
                {formatQuickChip(amt)}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="relative mt-1 flex items-center">
        <span className="pointer-events-none absolute left-3 select-none font-mono-tabular text-[11px] font-semibold text-[#A9A18E]">
          Rp
        </span>
        <input
          ref={inputRef}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          placeholder="0"
          value={displayValue}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => handleChange(e.target.value, e.target.selectionStart)}
          className="w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] py-2 pl-9 pr-8 font-mono-tabular text-[#F8F6F0] placeholder:text-[#6E6758] focus:border-[#F5D87D] focus:outline-none"
        />
        {value > 0 && (
          <button
            type="button"
            tabIndex={-1}
            aria-label={`Kosongkan ${label}`}
            onClick={() => {
              onChange(0);
              requestAnimationFrame(() => inputRef.current?.focus());
            }}
            className="absolute right-2 rounded p-0.5 text-[#8A8270] transition hover:bg-white/10 hover:text-[#F5D87D]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}

export function PayslipView({
  currentUserEmail,
  currentUserName,
  effectiveRole,
  companyName,
  sheetConnected,
  sheetTitle,
  isSyncing = false,
  employees,
  payslips,
  onGoToSheets,
  onRefreshFromSheet,
  onCreatePayslip,
  onUpdatePayslip,
  onDeletePayslip,
}: PayslipViewProps) {
  const isAdmin = effectiveRole === 'admin';
  const [search, setSearch] = useState('');
  const [periodFilter, setPeriodFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | PayslipStatus>('all');
  const [viewing, setViewing] = useState<Payslip | null>(null);
  const [editing, setEditing] = useState<Partial<Payslip> | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const ownEmployee = useMemo(() => {
    const emailLower = (currentUserEmail || '').toLowerCase();
    return (
      employees.find((e) => e.email && e.email.toLowerCase() === emailLower) || null
    );
  }, [employees, currentUserEmail]);

  // Role-scoped list: Admin sees all; Karyawan strictly sees ONLY their own published ('Terkirim') slips
  const visibleBase = useMemo(() => {
    if (isAdmin) return payslips;
    const emailLower = (currentUserEmail || '').toLowerCase();
    const ownNik = (ownEmployee?.nik || '').toUpperCase();
    return payslips.filter(
      (p) =>
        p.status === 'Terkirim' &&
        ((p.email && p.email.toLowerCase() === emailLower) ||
          (ownNik && p.nik && p.nik.toUpperCase() === ownNik))
    );
  }, [isAdmin, payslips, currentUserEmail, ownEmployee?.nik]);

  const periods = useMemo(() => {
    const set = new Set<string>();
    visibleBase.forEach((p) => {
      if (p.period) set.add(p.period);
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [visibleBase]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return visibleBase
      .filter((p) => {
        if (periodFilter !== 'all' && p.period !== periodFilter) return false;
        if (isAdmin && statusFilter !== 'all' && p.status !== statusFilter) return false;
        if (!q) return true;
        return (
          p.employeeName.toLowerCase().includes(q) ||
          p.nik.toLowerCase().includes(q) ||
          p.division.toLowerCase().includes(q) ||
          p.period.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => `${b.period} ${b.createdAt}`.localeCompare(`${a.period} ${a.createdAt}`));
  }, [visibleBase, periodFilter, statusFilter, search, isAdmin]);

  const totalSentAmount = useMemo(
    () =>
      filtered
        .filter((p) => p.status === 'Terkirim')
        .reduce((sum, p) => sum + (p.netSalary || 0), 0),
    [filtered]
  );
  const draftCount = useMemo(
    () => payslips.filter((p) => p.status === 'Draft').length,
    [payslips]
  );

  const openNewModal = () => {
    setFormError(null);
    const defaultEmp = employees[0];
    setEditing({
      period: currentYearMonth(),
      paymentDate: todayISO(),
      nik: defaultEmp?.nik || '',
      employeeName: defaultEmp?.name || '',
      email: defaultEmp?.email || '',
      division: defaultEmp?.division || 'Operasional',
      position: defaultEmp?.position || 'Staf',
      branch: defaultEmp?.branch || '',
      basicSalary: 0,
      allowance: 0,
      transportMeal: 0,
      overtimePay: 0,
      bonus: 0,
      bpjsHealth: 0,
      bpjsEmployment: 0,
      taxPph21: 0,
      otherDeduction: 0,
      status: 'Terkirim',
      note: '',
    });
  };

  const handleSelectEmployeeInModal = (empId: string) => {
    const emp = employees.find((e) => e.id === empId);
    if (!emp || !editing) return;
    setEditing({
      ...editing,
      nik: emp.nik,
      employeeName: emp.name,
      email: emp.email,
      division: emp.division,
      position: emp.position,
      branch: emp.branch || '',
    });
  };

  const calcTotals = (p: Partial<Payslip>) => {
    const totalEarnings =
      (Number(p.basicSalary) || 0) +
      (Number(p.allowance) || 0) +
      (Number(p.transportMeal) || 0) +
      (Number(p.overtimePay) || 0) +
      (Number(p.bonus) || 0);
    const totalDeductions =
      (Number(p.bpjsHealth) || 0) +
      (Number(p.bpjsEmployment) || 0) +
      (Number(p.taxPph21) || 0) +
      (Number(p.otherDeduction) || 0);
    return {
      totalEarnings,
      totalDeductions,
      netSalary: totalEarnings - totalDeductions,
    };
  };

  const handleSubmitForm = (e: FormEvent) => {
    e.preventDefault();
    if (!editing || !isAdmin) return;
    if (!editing.employeeName?.trim() || !editing.nik?.trim() || !editing.period?.trim()) {
      setFormError('Periode, NIK, dan Nama Karyawan wajib diisi.');
      return;
    }

    const { totalEarnings, totalDeductions, netSalary } = calcTotals(editing);
    const now = new Date().toISOString();
    const record: Payslip = {
      id: editing.id || `pay-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      period: editing.period.trim(),
      paymentDate: (editing.paymentDate || todayISO()).trim(),
      nik: editing.nik.trim().toUpperCase(),
      employeeName: editing.employeeName.trim(),
      email: (editing.email || '').trim().toLowerCase(),
      division: (editing.division || 'Operasional').trim(),
      position: (editing.position || 'Staf').trim(),
      branch: (editing.branch || '').trim(),
      basicSalary: Number(editing.basicSalary) || 0,
      allowance: Number(editing.allowance) || 0,
      transportMeal: Number(editing.transportMeal) || 0,
      overtimePay: Number(editing.overtimePay) || 0,
      bonus: Number(editing.bonus) || 0,
      totalEarnings,
      bpjsHealth: Number(editing.bpjsHealth) || 0,
      bpjsEmployment: Number(editing.bpjsEmployment) || 0,
      taxPph21: Number(editing.taxPph21) || 0,
      otherDeduction: Number(editing.otherDeduction) || 0,
      totalDeductions,
      netSalary,
      status: (editing.status || 'Terkirim') as PayslipStatus,
      note: (editing.note || '').trim(),
      createdBy: editing.createdBy || currentUserName || currentUserEmail,
      createdAt: editing.createdAt || now,
      updatedAt: now,
      source: 'app',
    };

    if (editing.id) {
      onUpdatePayslip(record);
    } else {
      onCreatePayslip(record);
    }
    setEditing(null);
    setFormError(null);
  };

  const handleDownloadSlipPng = (p: Payslip) => {
    const canvas = document.createElement('canvas');
    canvas.width = 760;
    canvas.height = 880;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Background & gold border
    ctx.fillStyle = '#0A0907';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = '#D4AF37';
    ctx.lineWidth = 6;
    ctx.strokeRect(18, 18, canvas.width - 36, canvas.height - 36);

    // Header
    ctx.fillStyle = '#18140C';
    ctx.fillRect(21, 21, canvas.width - 42, 108);
    ctx.fillStyle = '#F5D87D';
    ctx.font = 'bold 28px sans-serif';
    ctx.fillText('SLIP GAJI KARYAWAN', 44, 66);
    ctx.fillStyle = '#CFC8B8';
    ctx.font = '15px sans-serif';
    ctx.fillText(companyName || 'PT SIGAP KARYA BINTANG MARUNDA', 44, 96);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#F5D87D';
    ctx.font = 'bold 16px monospace';
    ctx.fillText(formatPeriodID(p.period).toUpperCase(), 716, 66);
    ctx.fillStyle = '#A9A18E';
    ctx.font = '13px sans-serif';
    ctx.fillText(`Tgl Bayar: ${formatDateShortID(p.paymentDate)}`, 716, 94);
    ctx.textAlign = 'left';

    // Employee info
    ctx.fillStyle = '#F8F6F0';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText(p.employeeName, 44, 174);
    ctx.fillStyle = '#F5D87D';
    ctx.font = 'bold 15px monospace';
    ctx.fillText(`NIK: ${p.nik}`, 44, 202);
    ctx.fillStyle = '#CFC8B8';
    ctx.font = '14px sans-serif';
    ctx.fillText(`Divisi / Jabatan : ${p.division} — ${p.position}`, 44, 228);
    ctx.fillText(`Kantor Cabang    : ${p.branch || '-'}`, 44, 252);

    // Divider
    ctx.strokeStyle = 'rgba(212,175,55,0.4)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(44, 276);
    ctx.lineTo(716, 276);
    ctx.stroke();

    // Earnings
    const drawRow = (label: string, value: number, y: number, color = '#F8F6F0', bold = false) => {
      ctx.fillStyle = bold ? color : '#CFC8B8';
      ctx.font = `${bold ? 'bold ' : ''}15px sans-serif`;
      ctx.fillText(label, 52, y);
      ctx.textAlign = 'right';
      ctx.fillStyle = color;
      ctx.font = `${bold ? 'bold ' : ''}15px monospace`;
      ctx.fillText(formatRupiah(value), 708, y);
      ctx.textAlign = 'left';
    };

    ctx.fillStyle = '#F5D87D';
    ctx.font = 'bold 16px sans-serif';
    ctx.fillText('PENDAPATAN', 44, 312);
    drawRow('Gaji Pokok', p.basicSalary, 344);
    drawRow('Tunjangan Jabatan / Tetap', p.allowance, 372);
    drawRow('Uang Transport & Makan', p.transportMeal, 400);
    drawRow('Upah Lembur', p.overtimePay, 428);
    drawRow('Bonus / Insentif', p.bonus, 456);
    drawRow('Total Pendapatan', p.totalEarnings, 492, '#34D399', true);

    // Deductions
    ctx.fillStyle = '#F5D87D';
    ctx.font = 'bold 16px sans-serif';
    ctx.fillText('POTONGAN', 44, 540);
    drawRow('BPJS Kesehatan', p.bpjsHealth, 572);
    drawRow('BPJS Ketenagakerjaan', p.bpjsEmployment, 600);
    drawRow('Pajak PPh 21', p.taxPph21, 628);
    drawRow('Potongan Lain / Kasbon', p.otherDeduction, 656);
    drawRow('Total Potongan', p.totalDeductions, 692, '#F87171', true);

    // Take Home Pay Box
    ctx.fillStyle = '#1B160B';
    ctx.fillRect(44, 722, 672, 74);
    ctx.strokeStyle = '#D4AF37';
    ctx.lineWidth = 2;
    ctx.strokeRect(44, 722, 672, 74);
    ctx.fillStyle = '#F5D87D';
    ctx.font = 'bold 17px sans-serif';
    ctx.fillText('GAJI BERSIH (TAKE HOME PAY)', 64, 766);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#F8F6F0';
    ctx.font = 'bold 26px monospace';
    ctx.fillText(formatRupiah(p.netSalary), 696, 768);
    ctx.textAlign = 'left';

    // Footer
    ctx.fillStyle = '#A9A18E';
    ctx.font = '12px sans-serif';
    ctx.fillText(`Catatan: ${p.note || '-'}`, 44, 828);
    ctx.fillText(`Dokumen resmi · Diterbitkan oleh Admin (${p.createdBy || 'HRD SIKABIMA'})`, 44, 848);

    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = `Slip_Gaji_${p.nik}_${p.period}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const modalTotals = editing ? calcTotals(editing) : null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#D4AF37]/25 pb-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#F8F6F0]">Slip Gaji Karyawan</h1>
          <p className="mt-1 text-sm text-[#A9A18E]">
            {isAdmin
              ? 'Input dan kelola slip gaji karyawan yang tersinkron dua arah dengan tab Slip_Gaji di Google Sheets.'
              : 'Lihat dan unduh slip gaji resmi yang telah diterbitkan oleh Admin.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isAdmin && (
            <span className="inline-flex items-center gap-1.5 text-xs text-[#A9A18E]">
              <Lock className="h-3.5 w-3.5 text-[#D4AF37]" />
              Hanya Lihat (Read-Only)
            </span>
          )}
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
          {isAdmin && (
            <button
              type="button"
              onClick={openNewModal}
              className="gold-btn inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" />
              Input Slip Gaji
            </button>
          )}
        </div>
      </div>

      {/* GSheet banner */}
      {isAdmin && !sheetConnected && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
            <span>
              Google Sheets belum terhubung. Slip gaji yang dibuat tersimpan lokal; hubungkan Google
              Sheets agar otomatis masuk ke tab <strong>Slip_Gaji</strong>.
            </span>
          </div>
          <button
            type="button"
            onClick={onGoToSheets}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#D4AF37] px-3 py-1.5 font-semibold text-[#0A0907] hover:brightness-105 whitespace-nowrap shrink-0"
          >
            <Table2 className="h-3.5 w-3.5" />
            Hubungkan Google Sheets
          </button>
        </div>
      )}

      {/* Summary metrics */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="gold-surface rounded-2xl p-4">
          <p className="text-xs text-[#A9A18E]">
            {isAdmin ? 'Total Slip Ditampilkan' : 'Total Slip Tersedia'}
          </p>
          <p className="mt-1 font-mono-tabular text-2xl font-bold text-[#F5D87D]">
            {filtered.length}
          </p>
        </div>
        <div className="gold-surface rounded-2xl p-4">
          <p className="text-xs text-[#A9A18E]">
            {isAdmin ? 'Total Gaji Bersih (Terkirim)' : 'Slip Gaji Terbaru'}
          </p>
          <p className="mt-1 font-mono-tabular text-xl font-bold text-emerald-400">
            {isAdmin
              ? formatRupiah(totalSentAmount)
              : filtered[0]
              ? formatRupiah(filtered[0].netSalary)
              : 'Rp 0'}
          </p>
        </div>
        <div className="gold-surface rounded-2xl p-4">
          <p className="text-xs text-[#A9A18E]">
            {isAdmin ? 'Slip Status Draft' : 'Periode Terbaru'}
          </p>
          <p className="mt-1 font-mono-tabular text-xl font-bold text-[#F8F6F0]">
            {isAdmin
              ? `${draftCount} Draft`
              : filtered[0]
              ? formatPeriodID(filtered[0].period)
              : '-'}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        {isAdmin && (
          <div className="relative flex-1 min-w-[200px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A9A18E]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari NIK, nama karyawan, divisi, atau periode..."
              className="w-full rounded-lg border border-[#D4AF37]/30 bg-[#11100c] py-2 pl-9 pr-3 text-sm text-[#F8F6F0] placeholder:text-[#787060] focus:border-[#F5D87D] focus:outline-none"
            />
          </div>
        )}

        <select
          value={periodFilter}
          onChange={(e) => setPeriodFilter(e.target.value)}
          className="rounded-lg border border-[#D4AF37]/30 bg-[#11100c] px-3 py-2 text-xs text-[#F8F6F0] focus:border-[#F5D87D] focus:outline-none"
        >
          <option value="all">Semua Periode</option>
          {periods.map((pr) => (
            <option key={pr} value={pr}>
              {formatPeriodID(pr)} ({pr})
            </option>
          ))}
        </select>

        {isAdmin && (
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | PayslipStatus)}
            className="rounded-lg border border-[#D4AF37]/30 bg-[#11100c] px-3 py-2 text-xs text-[#F8F6F0] focus:border-[#F5D87D] focus:outline-none"
          >
            <option value="all">Semua Status</option>
            <option value="Terkirim">Terkirim ke Karyawan</option>
            <option value="Draft">Draft (Admin)</option>
          </select>
        )}

        {sheetTitle && isAdmin && (
          <span className="text-xs text-[#A9A18E]">
            Tab <strong className="font-mono-tabular text-[#F5D87D]">Slip_Gaji</strong> · {sheetTitle}
          </span>
        )}
      </div>

      {/* Table */}
      <section className="gold-surface overflow-hidden rounded-2xl">
        {filtered.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <ReceiptText className="mx-auto h-9 w-9 text-[#D4AF37]/70" />
            <p className="mt-3 text-sm font-medium text-[#F8F6F0]">
              {isAdmin ? 'Belum ada data slip gaji' : 'Slip gaji Anda belum tersedia'}
            </p>
            <p className="mt-1 text-xs text-[#A9A18E]">
              {isAdmin
                ? 'Klik "Input Slip Gaji" untuk membuat slip gaji baru atau tarik data dari Google Sheets.'
                : 'Slip gaji akan muncul di sini setelah Admin menginput dan mengirimkannya ke akun Anda.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-xs">
              <thead>
                <tr className="border-b border-[#D4AF37]/25 bg-[#0D0C09] text-[#A9A18E]">
                  <th className="px-5 py-3 font-medium">Periode</th>
                  <th className="px-4 py-3 font-medium">NIK &amp; Karyawan</th>
                  <th className="px-4 py-3 font-medium">Total Pendapatan</th>
                  <th className="px-4 py-3 font-medium">Total Potongan</th>
                  <th className="px-4 py-3 font-medium">Gaji Bersih</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-5 py-3 text-right font-medium">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D4AF37]/12">
                {filtered.map((p) => (
                  <tr key={p.id} className="hover:bg-white/[0.025]">
                    <td className="px-5 py-3 whitespace-nowrap">
                      <p className="font-semibold text-[#F5D87D]">{formatPeriodID(p.period)}</p>
                      <p className="font-mono-tabular text-[10px] text-[#A9A18E]">
                        Bayar: {formatDateShortID(p.paymentDate)}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-[#F8F6F0]">{p.employeeName}</p>
                      <p className="font-mono-tabular text-[11px] text-[#A9A18E]">
                        {p.nik} · {p.division}
                      </p>
                    </td>
                    <td className="px-4 py-3 font-mono-tabular text-emerald-400">
                      {formatRupiah(p.totalEarnings)}
                    </td>
                    <td className="px-4 py-3 font-mono-tabular text-red-400">
                      {formatRupiah(p.totalDeductions)}
                    </td>
                    <td className="px-4 py-3 font-mono-tabular font-bold text-[#F8F6F0]">
                      {formatRupiah(p.netSalary)}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`font-semibold ${
                          p.status === 'Terkirim' ? 'text-emerald-400' : 'text-amber-400'
                        }`}
                      >
                        {p.status}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setViewing(p)}
                          title="Lihat Detail Slip"
                          className="inline-flex items-center gap-1 rounded border border-[#D4AF37]/30 px-2 py-1 text-[11px] text-[#F5D87D] hover:bg-white/5"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          Lihat
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownloadSlipPng(p)}
                          aria-label={`Unduh slip ${p.employeeName}`}
                          className="rounded p-1.5 text-[#A9A18E] hover:bg-white/5 hover:text-[#F5D87D]"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </button>
                        {isAdmin && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setFormError(null);
                                setEditing(p);
                              }}
                              aria-label={`Edit slip ${p.employeeName}`}
                              className="rounded p-1.5 text-[#A9A18E] hover:bg-white/5 hover:text-[#F5D87D]"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeletePayslip(p)}
                              aria-label={`Hapus slip ${p.employeeName}`}
                              className="rounded p-1.5 text-[#A9A18E] hover:bg-red-500/10 hover:text-red-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Detail / Read-Only Payslip Modal */}
      {viewing && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-[#D4AF37]/50 bg-[#0E0C08] p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4 border-b border-[#D4AF37]/25 pb-4">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#E8C352]">
                  {companyName}
                </p>
                <h2 className="mt-1 font-display text-xl font-bold text-[#F8F6F0]">
                  Slip Gaji · {formatPeriodID(viewing.period)}
                </h2>
                <p className="mt-0.5 text-xs text-[#A9A18E]">
                  Tanggal Pembayaran: {formatDateShortID(viewing.paymentDate)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewing(null)}
                aria-label="Tutup detail slip gaji"
                className="rounded-lg border border-[#D4AF37]/30 p-1.5 text-[#A9A18E] hover:text-[#F8F6F0]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 grid gap-2 rounded-xl border border-[#D4AF37]/20 bg-[#0A0907] p-4 text-xs sm:grid-cols-2">
              <div>
                <p className="text-[#9C9482]">Nama Karyawan</p>
                <p className="font-semibold text-[#F8F6F0]">{viewing.employeeName}</p>
              </div>
              <div>
                <p className="text-[#9C9482]">NIK</p>
                <p className="font-mono-tabular font-semibold text-[#F5D87D]">{viewing.nik}</p>
              </div>
              <div>
                <p className="text-[#9C9482]">Divisi / Jabatan</p>
                <p className="text-[#E8E2D4]">
                  {viewing.division} · {viewing.position}
                </p>
              </div>
              <div>
                <p className="text-[#9C9482]">Kantor Cabang</p>
                <p className="text-[#E8E2D4]">{viewing.branch || '-'}</p>
              </div>
            </div>

            <div className="mt-5 grid gap-5 sm:grid-cols-2 text-xs">
              <div className="space-y-2">
                <p className="font-semibold text-[#F5D87D] uppercase tracking-wider">Pendapatan</p>
                <div className="flex justify-between">
                  <span className="text-[#CFC8B8]">Gaji Pokok</span>
                  <span className="font-mono-tabular text-[#F8F6F0]">
                    {formatRupiah(viewing.basicSalary)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#CFC8B8]">Tunjangan</span>
                  <span className="font-mono-tabular text-[#F8F6F0]">
                    {formatRupiah(viewing.allowance)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#CFC8B8]">Transport &amp; Makan</span>
                  <span className="font-mono-tabular text-[#F8F6F0]">
                    {formatRupiah(viewing.transportMeal)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#CFC8B8]">Upah Lembur</span>
                  <span className="font-mono-tabular text-[#F8F6F0]">
                    {formatRupiah(viewing.overtimePay)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#CFC8B8]">Bonus / Insentif</span>
                  <span className="font-mono-tabular text-[#F8F6F0]">
                    {formatRupiah(viewing.bonus)}
                  </span>
                </div>
                <div className="flex justify-between border-t border-[#D4AF37]/20 pt-2 font-bold text-emerald-400">
                  <span>Total Pendapatan</span>
                  <span className="font-mono-tabular">{formatRupiah(viewing.totalEarnings)}</span>
                </div>
              </div>

              <div className="space-y-2">
                <p className="font-semibold text-[#F5D87D] uppercase tracking-wider">Potongan</p>
                <div className="flex justify-between">
                  <span className="text-[#CFC8B8]">BPJS Kesehatan</span>
                  <span className="font-mono-tabular text-[#F8F6F0]">
                    {formatRupiah(viewing.bpjsHealth)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#CFC8B8]">BPJS Ketenagakerjaan</span>
                  <span className="font-mono-tabular text-[#F8F6F0]">
                    {formatRupiah(viewing.bpjsEmployment)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#CFC8B8]">Pajak PPh 21</span>
                  <span className="font-mono-tabular text-[#F8F6F0]">
                    {formatRupiah(viewing.taxPph21)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#CFC8B8]">Potongan Lain</span>
                  <span className="font-mono-tabular text-[#F8F6F0]">
                    {formatRupiah(viewing.otherDeduction)}
                  </span>
                </div>
                <div className="flex justify-between border-t border-[#D4AF37]/20 pt-2 font-bold text-red-400">
                  <span>Total Potongan</span>
                  <span className="font-mono-tabular">{formatRupiah(viewing.totalDeductions)}</span>
                </div>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#D4AF37]/50 bg-[#1B160B] px-4 py-3.5">
              <span className="text-xs font-bold uppercase tracking-wider text-[#F5D87D]">
                Gaji Bersih (Take Home Pay)
              </span>
              <span className="font-mono-tabular text-2xl font-bold text-[#F8F6F0]">
                {formatRupiah(viewing.netSalary)}
              </span>
            </div>

            {viewing.note && (
              <p className="mt-3 text-xs text-[#A9A18E]">Catatan: {viewing.note}</p>
            )}

            <div className="mt-6 flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] text-[#8F8776]">
                {isAdmin
                  ? `Status: ${viewing.status} · Sumber: ${viewing.source === 'gsheet' ? 'Google Sheets' : 'Web App'}`
                  : 'Dokumen resmi · Hanya dapat dilihat & diunduh'}
              </span>
              <button
                type="button"
                onClick={() => handleDownloadSlipPng(viewing)}
                className="gold-btn inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                Unduh Slip PNG
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Admin Add / Edit Payslip Modal */}
      {editing && isAdmin && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSubmitForm}
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#D4AF37]/45 bg-[#12100c] p-6 shadow-2xl"
          >
            <h2 className="font-display text-lg font-semibold text-[#F5D87D]">
              {editing.id ? 'Edit Slip Gaji Karyawan' : 'Input Slip Gaji Baru (Admin)'}
            </h2>
            <p className="mt-1 text-xs text-[#A9A18E]">
              Data akan dikirim otomatis ke tab <strong>Slip_Gaji</strong> di Google Sheets. Hanya
              slip berstatus <strong>Terkirim</strong> yang terlihat di menu Karyawan.
            </p>

            <div className="mt-4 grid gap-3 sm:grid-cols-2 text-xs">
              {employees.length > 0 && !editing.id && (
                <div className="sm:col-span-2">
                  <label className="block text-[#CFC8B8]">Pilih Karyawan Terdaftar</label>
                  <select
                    onChange={(e) => handleSelectEmployeeInModal(e.target.value)}
                    defaultValue={employees[0]?.id || ''}
                    className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2 text-[#F8F6F0] focus:border-[#F5D87D] focus:outline-none"
                  >
                    {employees.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.nik} — {e.name} ({e.division})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-[#CFC8B8]">NIK</label>
                <input
                  required
                  value={editing.nik || ''}
                  onChange={(e) => setEditing({ ...editing, nik: e.target.value.toUpperCase() })}
                  className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2 font-mono-tabular text-[#F5D87D] focus:border-[#F5D87D] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[#CFC8B8]">Nama Karyawan</label>
                <input
                  required
                  value={editing.employeeName || ''}
                  onChange={(e) => setEditing({ ...editing, employeeName: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2 text-[#F8F6F0] focus:border-[#F5D87D] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[#CFC8B8]">Periode Gaji (YYYY-MM)</label>
                <input
                  required
                  type="month"
                  value={editing.period || currentYearMonth()}
                  onChange={(e) => setEditing({ ...editing, period: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2 font-mono-tabular text-[#F8F6F0] focus:border-[#F5D87D] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[#CFC8B8]">Tanggal Pembayaran</label>
                <input
                  required
                  type="date"
                  value={editing.paymentDate || todayISO()}
                  onChange={(e) => setEditing({ ...editing, paymentDate: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2 font-mono-tabular text-[#F8F6F0] focus:border-[#F5D87D] focus:outline-none"
                />
              </div>

              {/* Earnings */}
              <div className="sm:col-span-2 mt-2 border-t border-[#D4AF37]/20 pt-3">
                <p className="font-semibold uppercase tracking-wider text-emerald-400">
                  Pendapatan (Rp)
                </p>
              </div>
              <RupiahInput
                label="Gaji Pokok"
                value={editing.basicSalary ?? 0}
                onChange={(val) => setEditing((prev) => (prev ? { ...prev, basicSalary: val } : prev))}
                quickAdds={[100_000, 500_000, 1_000_000]}
              />
              <RupiahInput
                label="Tunjangan Jabatan / Tetap"
                value={editing.allowance ?? 0}
                onChange={(val) => setEditing((prev) => (prev ? { ...prev, allowance: val } : prev))}
              />
              <RupiahInput
                label="Uang Transport & Makan"
                value={editing.transportMeal ?? 0}
                onChange={(val) =>
                  setEditing((prev) => (prev ? { ...prev, transportMeal: val } : prev))
                }
              />
              <RupiahInput
                label="Upah Lembur"
                value={editing.overtimePay ?? 0}
                onChange={(val) => setEditing((prev) => (prev ? { ...prev, overtimePay: val } : prev))}
              />
              <RupiahInput
                label="Bonus / Insentif"
                value={editing.bonus ?? 0}
                onChange={(val) => setEditing((prev) => (prev ? { ...prev, bonus: val } : prev))}
                className="sm:col-span-2"
              />

              {/* Deductions */}
              <div className="sm:col-span-2 mt-2 border-t border-[#D4AF37]/20 pt-3">
                <p className="font-semibold uppercase tracking-wider text-red-400">
                  Potongan (Rp)
                </p>
              </div>
              <RupiahInput
                label="BPJS Kesehatan"
                value={editing.bpjsHealth ?? 0}
                onChange={(val) => setEditing((prev) => (prev ? { ...prev, bpjsHealth: val } : prev))}
              />
              <RupiahInput
                label="BPJS Ketenagakerjaan"
                value={editing.bpjsEmployment ?? 0}
                onChange={(val) =>
                  setEditing((prev) => (prev ? { ...prev, bpjsEmployment: val } : prev))
                }
              />
              <RupiahInput
                label="Pajak PPh 21"
                value={editing.taxPph21 ?? 0}
                onChange={(val) => setEditing((prev) => (prev ? { ...prev, taxPph21: val } : prev))}
              />
              <RupiahInput
                label="Potongan Lain / Kasbon"
                value={editing.otherDeduction ?? 0}
                onChange={(val) =>
                  setEditing((prev) => (prev ? { ...prev, otherDeduction: val } : prev))
                }
              />

              {/* Live Totals */}
              {modalTotals && (
                <div className="sm:col-span-2 grid gap-2 rounded-xl border border-[#D4AF37]/35 bg-[#19150B] p-3.5 sm:grid-cols-3">
                  <div>
                    <p className="text-[10px] text-[#A9A18E]">Total Pendapatan</p>
                    <p className="font-mono-tabular font-semibold text-emerald-400">
                      {formatRupiah(modalTotals.totalEarnings)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] text-[#A9A18E]">Total Potongan</p>
                    <p className="font-mono-tabular font-semibold text-red-400">
                      {formatRupiah(modalTotals.totalDeductions)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] text-[#F5D87D]">Gaji Bersih (THP)</p>
                    <p className="font-mono-tabular text-sm font-bold text-[#F8F6F0]">
                      {formatRupiah(modalTotals.netSalary)}
                    </p>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-[#CFC8B8]">Status Slip</label>
                <select
                  value={editing.status || 'Terkirim'}
                  onChange={(e) =>
                    setEditing({ ...editing, status: e.target.value as PayslipStatus })
                  }
                  className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2 text-[#F8F6F0] focus:border-[#F5D87D] focus:outline-none"
                >
                  <option value="Terkirim">Terkirim (Tampil di Menu Karyawan)</option>
                  <option value="Draft">Draft (Hanya Admin)</option>
                </select>
              </div>
              <div>
                <label className="block text-[#CFC8B8]">Catatan (opsional)</label>
                <input
                  value={editing.note || ''}
                  onChange={(e) => setEditing({ ...editing, note: e.target.value })}
                  placeholder="Contoh: Transfer BCA tanggal 25"
                  className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2 text-[#F8F6F0] focus:border-[#F5D87D] focus:outline-none"
                />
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
