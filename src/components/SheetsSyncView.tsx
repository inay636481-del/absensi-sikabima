import { useState } from 'react';
import {
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowUpFromLine,
  Check,
  Copy,
  ExternalLink,
  Link2,
  Lock,
  Plus,
  RefreshCw,
  Table2,
  Unlink,
} from 'lucide-react';
import {
  SheetConnection,
  SyncDiffSummary,
  SyncLogEntry,
  UserRole,
} from '../types/attendance';
import { formatDateTimeID } from '../lib/geo';

interface SheetsSyncViewProps {
  effectiveRole: UserRole;
  sheetConnection: SheetConnection | null;
  syncLogs: SyncLogEntry[];
  pendingDiff: SyncDiffSummary | null;
  isSyncing: boolean;
  onCreateNewSheet: (title: string) => void;
  onConnectExistingSheet: (urlOrId: string) => void;
  onDisconnectSheet: () => void;
  onPullFromSheet: () => void;
  onPushToSheet: () => void;
  onTwoWayMerge: () => void;
  onPreviewDiff: () => void;
  onToggleAutoSync: (enabled: boolean) => void;
}

export function SheetsSyncView({
  effectiveRole,
  sheetConnection,
  syncLogs,
  pendingDiff,
  isSyncing,
  onCreateNewSheet,
  onConnectExistingSheet,
  onDisconnectSheet,
  onPullFromSheet,
  onPushToSheet,
  onTwoWayMerge,
  onPreviewDiff,
  onToggleAutoSync,
}: SheetsSyncViewProps) {
  const [newTitle, setNewTitle] = useState('SIKABIMA Absensi Master');
  const [existingUrl, setExistingUrl] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);

  const shareUrl = sheetConnection
    ? `${window.location.origin}${window.location.pathname}?sheet=${encodeURIComponent(
        sheetConnection.spreadsheetId
      )}`
    : '';

  const handleCopyShareLink = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      window.prompt('Salin tautan absensi karyawan ini:', shareUrl);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#D4AF37]/25 pb-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#F8F6F0]">
            Sinkronisasi Google Sheets (2 Arah)
          </h1>
          <p className="mt-1 text-sm text-[#A9A18E]">
            Edit absensi dan data 100 karyawan langsung dari aplikasi atau langsung di Google Sheets
            — keduanya saling menyinkronkan.
          </p>
        </div>
        {sheetConnection && (
          <a
            href={sheetConnection.url}
            target="_blank"
            rel="noopener noreferrer"
            className="gold-btn inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs whitespace-nowrap shrink-0"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Buka di Google Sheets
          </a>
        )}
      </div>

      {!sheetConnection ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <section className="gold-surface-strong rounded-2xl p-6">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#D4AF37]/40 bg-[#1B170E] text-[#F5D87D]">
                <Plus className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-display text-base font-semibold text-[#F8F6F0]">
                  Buat Spreadsheet SIKABIMA Baru
                </h2>
                <p className="text-xs text-[#A9A18E]">
                  Otomatis membuat 8 tab terformat hitam-emas
                </p>
              </div>
            </div>
            <p className="mt-4 text-xs leading-relaxed text-[#CFC8B8]">
              Aplikasi akan membuat Google Spreadsheet baru di akun Google Anda dengan tab:{' '}
              <span className="text-[#F5D87D]">
                Absensi, Karyawan, Lokasi_Map, Log_Barcode, Cuti_Izin, Jadwal_Shift, Slip_Gaji, Pengaturan
              </span>
              .
            </p>
            <div className="mt-4">
              <label htmlFor="new-sheet-title" className="block text-xs text-[#CFC8B8]">
                Nama Spreadsheet
              </label>
              <input
                id="new-sheet-title"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2.5 text-sm text-[#F8F6F0] focus:border-[#F5D87D] focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={() => onCreateNewSheet(newTitle.trim() || 'SIKABIMA Absensi Master')}
              disabled={isSyncing || effectiveRole !== 'admin'}
              className="gold-btn mt-4 inline-flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm whitespace-nowrap"
            >
              <Table2 className="h-4 w-4" />
              {isSyncing ? 'Membuat Spreadsheet...' : 'Buat Google Sheet Otomatis'}
            </button>
            {effectiveRole !== 'admin' && (
              <p className="mt-2 inline-flex items-center gap-1 text-xs text-[#A9A18E]">
                <Lock className="h-3 w-3" /> Hanya Admin yang dapat membuat spreadsheet master.
              </p>
            )}
          </section>

          <section className="gold-surface rounded-2xl p-6">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] text-[#F5D87D]">
                <Link2 className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-display text-base font-semibold text-[#F8F6F0]">
                  Hubungkan Spreadsheet yang Sudah Ada
                </h2>
                <p className="text-xs text-[#A9A18E]">
                  Tempel URL atau Spreadsheet ID Google Sheets
                </p>
              </div>
            </div>
            <p className="mt-4 text-xs leading-relaxed text-[#CFC8B8]">
              Jika tab absensi belum ada pada file tersebut, aplikasi akan menambahkannya otomatis
              tanpa menghapus tab lain yang sudah ada.
            </p>
            <div className="mt-4">
              <label htmlFor="existing-sheet-url" className="block text-xs text-[#CFC8B8]">
                URL / ID Spreadsheet
              </label>
              <input
                id="existing-sheet-url"
                value={existingUrl}
                onChange={(e) => setExistingUrl(e.target.value)}
                placeholder="https://docs.google.com/spreadsheets/d/..."
                className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3 py-2.5 font-mono-tabular text-xs text-[#F8F6F0] placeholder:text-[#787060] focus:border-[#F5D87D] focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={() => onConnectExistingSheet(existingUrl)}
              disabled={isSyncing || !existingUrl.trim()}
              className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[#D4AF37]/45 bg-[#1B170E] px-4 py-2.5 text-sm font-semibold text-[#F5D87D] transition-colors hover:bg-[#262013] whitespace-nowrap disabled:opacity-40"
            >
              <Link2 className="h-4 w-4" />
              {isSyncing ? 'Menghubungkan...' : 'Hubungkan & Tarik Data'}
            </button>
          </section>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Connected Sheet Overview */}
          <section className="gold-surface-strong rounded-2xl p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-xs text-[#E8C352]">Spreadsheet Terhubung</p>
                <h2 className="mt-1 font-display text-xl font-bold text-[#F8F6F0]">
                  {sheetConnection.title}
                </h2>
                <p className="mt-1 font-mono-tabular text-xs text-[#A9A18E]">
                  ID: {sheetConnection.spreadsheetId} · Sinkron terakhir:{' '}
                  {formatDateTimeID(sheetConnection.lastSyncedAt)}
                  {sheetConnection.lastSyncDirection
                    ? ` (${
                        sheetConnection.lastSyncDirection === 'two-way'
                          ? '2 Arah'
                          : sheetConnection.lastSyncDirection === 'pull'
                          ? 'Tarik GSheet'
                          : 'Kirim ke GSheet'
                      })`
                    : ''}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[#CFC8B8]">
                  <input
                    type="checkbox"
                    checked={sheetConnection.autoSyncEnabled}
                    onChange={(e) => onToggleAutoSync(e.target.checked)}
                    className="accent-[#D4AF37]"
                  />
                  Auto-tarik (15 dtk)
                </label>
                <button
                  type="button"
                  onClick={handleCopyShareLink}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4AF37]/45 bg-[#1B170E] px-3 py-1.5 text-xs font-medium text-[#F5D87D] hover:bg-[#262013] whitespace-nowrap shrink-0"
                >
                  {copiedLink ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedLink ? 'Tautan Tersalin' : 'Salin Link Karyawan'}
                </button>
                {effectiveRole === 'admin' && (
                  <button
                    type="button"
                    onClick={onDisconnectSheet}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/35 px-3 py-1.5 text-xs text-red-400 hover:bg-red-500/10 whitespace-nowrap shrink-0"
                  >
                    <Unlink className="h-3.5 w-3.5" />
                    Putuskan
                  </button>
                )}
              </div>
            </div>
            <div className="mt-4 rounded-xl border border-[#D4AF37]/20 bg-[#0A0907] px-3.5 py-2.5 text-xs text-[#CFC8B8]">
              <span className="text-[#A9A18E]">Bagikan link ini ke karyawan agar otomatis terhubung ke Google Sheets ini: </span>
              <span className="break-all font-mono-tabular text-[#F5D87D]">{shareUrl}</span>
            </div>

            {/* 2-Way Actions */}
            <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <button
                type="button"
                onClick={onTwoWayMerge}
                disabled={isSyncing}
                className="gold-btn flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-xs whitespace-nowrap"
              >
                <ArrowLeftRight className={`h-4 w-4 ${isSyncing ? 'animate-pulse' : ''}`} />
                Sinkron 2 Arah
              </button>
              <button
                type="button"
                onClick={onPullFromSheet}
                disabled={isSyncing}
                className="flex items-center justify-center gap-2 rounded-xl border border-[#D4AF37]/40 bg-[#1B170E] px-4 py-3 text-xs font-semibold text-[#F5D87D] hover:bg-[#262013] whitespace-nowrap disabled:opacity-45"
              >
                <ArrowDownToLine className="h-4 w-4" />
                Tarik dari GSheet
              </button>
              <button
                type="button"
                onClick={onPushToSheet}
                disabled={isSyncing || effectiveRole !== 'admin'}
                className="flex items-center justify-center gap-2 rounded-xl border border-[#D4AF37]/40 bg-[#14120E] px-4 py-3 text-xs font-semibold text-[#E8E2D4] hover:bg-white/5 whitespace-nowrap disabled:opacity-45"
              >
                <ArrowUpFromLine className="h-4 w-4" />
                Timpa GSheet dari App
              </button>
              <button
                type="button"
                onClick={onPreviewDiff}
                disabled={isSyncing}
                className="flex items-center justify-center gap-2 rounded-xl border border-[#D4AF37]/30 bg-[#0A0907] px-4 py-3 text-xs font-medium text-[#CFC8B8] hover:bg-white/5 whitespace-nowrap disabled:opacity-45"
              >
                <RefreshCw className={`h-4 w-4 ${isSyncing ? 'animate-spin' : ''}`} />
                Cek Perbedaan
              </button>
            </div>

            {/* Active Sheet Tabs */}
            <div className="mt-6 flex flex-wrap gap-x-4 gap-y-2 border-t border-[#D4AF37]/20 pt-4 text-xs text-[#CFC8B8]">
              <span className="text-[#A9A18E]">Tab terdeteksi:</span>
              {sheetConnection.tabs.map((tab) => (
                <span key={tab.sheetId} className="font-mono-tabular text-[#F5D87D]">
                  {tab.title}
                </span>
              ))}
            </div>
          </section>

          {/* Diff Preview if checked */}
          {pendingDiff && (
            <section className="gold-surface rounded-2xl p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-base font-semibold text-[#F5D87D]">
                  Pratinjau Perbedaan (App vs Google Sheets)
                </h2>
                <span className="text-xs text-[#A9A18E]">
                  Karyawan: +{pendingDiff.employeesOnlyInApp} App / +
                  {pendingDiff.employeesOnlyInSheet} GSheet / {pendingDiff.employeesModified} diedit ·
                  Absensi: +{pendingDiff.attendanceOnlyInApp} App / +
                  {pendingDiff.attendanceOnlyInSheet} GSheet / {pendingDiff.attendanceModified} diedit ·
                  Cuti: +{pendingDiff.leavesOnlyInApp} App / +
                  {pendingDiff.leavesOnlyInSheet} GSheet / {pendingDiff.leavesModified} diedit ·
                  Shift: +{pendingDiff.shiftsOnlyInApp} App / +
                  {pendingDiff.shiftsOnlyInSheet} GSheet / {pendingDiff.shiftsModified} diedit ·
                  Slip Gaji: +{pendingDiff.payslipsOnlyInApp} App / +
                  {pendingDiff.payslipsOnlyInSheet} GSheet / {pendingDiff.payslipsModified} diedit
                </span>
              </div>

              {pendingDiff.previewItems.length === 0 ? (
                <p className="mt-4 text-sm text-emerald-400">
                  Data di aplikasi dan di Google Sheets saat ini sudah identik (tidak ada selisih).
                </p>
              ) : (
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full min-w-[540px] text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#D4AF37]/25 text-[#A9A18E]">
                        <th className="py-2 pr-4 font-medium">Tab</th>
                        <th className="py-2 pr-4 font-medium">Data</th>
                        <th className="py-2 pr-4 font-medium">Jenis Selisih</th>
                        <th className="py-2 text-right font-medium">Versi Terbaru</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#D4AF37]/12">
                      {pendingDiff.previewItems.map((item, i) => (
                        <tr key={`${item.key}-${i}`}>
                          <td className="py-2 pr-4 text-[#F5D87D]">{item.entity}</td>
                          <td className="py-2 pr-4 text-[#F8F6F0]">{item.label}</td>
                          <td className="py-2 pr-4 text-[#CFC8B8]">{item.change}</td>
                          <td className="py-2 text-right font-medium text-emerald-400">
                            {item.winner}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {/* Editing guide + Sync Audit */}
          <div className="grid gap-6 lg:grid-cols-12">
            <section className="gold-surface rounded-2xl p-6 lg:col-span-5">
              <h2 className="font-display text-base font-semibold text-[#F8F6F0]">
                Panduan Edit 2 Arah
              </h2>
              <ol className="mt-3 space-y-2.5 text-xs leading-relaxed text-[#CFC8B8] list-decimal list-inside">
                <li>
                  Buka spreadsheet melalui tombol <strong className="text-[#F5D87D]">Buka di Google Sheets</strong>.
                </li>
                <li>
                  Edit langsung baris di tab <strong className="text-[#F5D87D]">Karyawan</strong>,{' '}
                  <strong className="text-[#F5D87D]">Absensi</strong>,{' '}
                  <strong className="text-[#F5D87D]">Jadwal_Shift</strong>,{' '}
                  <strong className="text-[#F5D87D]">Slip_Gaji</strong>,{' '}
                  <strong className="text-[#F5D87D]">Cuti_Izin</strong>, atau{' '}
                  <strong className="text-[#F5D87D]">Lokasi_Map</strong> (jangan ubah baris header pertama).
                </li>
                <li>
                  Kembali ke aplikasi lalu klik <strong className="text-[#F5D87D]">Tarik dari GSheet</strong>{' '}
                  atau aktifkan <strong className="text-[#F5D87D]">Auto-tarik (15 dtk)</strong>.
                </li>
                <li>
                  Saat Admin mengubah data di aplikasi, gunakan <strong className="text-[#F5D87D]">Sinkron 2 Arah</strong>{' '}
                  untuk menggabungkan kedua sisi tanpa kehilangan editan terbaru.
                </li>
              </ol>
            </section>

            <section className="gold-surface rounded-2xl p-6 lg:col-span-7">
              <h2 className="font-display text-base font-semibold text-[#F8F6F0]">
                Riwayat Sinkronisasi ({syncLogs.length})
              </h2>
              {syncLogs.length === 0 ? (
                <p className="mt-3 text-xs text-[#9C9482]">Belum ada aktivitas sinkronisasi.</p>
              ) : (
                <div className="mt-3 max-h-60 divide-y divide-[#D4AF37]/12 overflow-y-auto">
                  {syncLogs.map((log) => (
                    <div key={log.id} className="flex items-start justify-between gap-3 py-2.5 text-xs">
                      <div>
                        <p className="font-medium text-[#F8F6F0]">{log.summary}</p>
                        <p className="mt-0.5 text-[#A9A18E]">
                          {log.actor} · {log.rowsAffected} baris
                        </p>
                      </div>
                      <span className="font-mono-tabular text-[11px] text-[#E8C352] shrink-0">
                        {formatDateTimeID(log.timestamp)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
