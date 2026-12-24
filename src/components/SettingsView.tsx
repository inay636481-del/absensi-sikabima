import { useEffect, useState } from 'react';
import { Lock, Save, ShieldCheck } from 'lucide-react';
import { OfficeSettings, UserRole } from '../types/attendance';

interface SettingsViewProps {
  effectiveRole: UserRole;
  settings: OfficeSettings;
  onSaveSettings: (next: OfficeSettings) => void;
}

export function SettingsView({ effectiveRole, settings, onSaveSettings }: SettingsViewProps) {
  const [draft, setDraft] = useState<OfficeSettings>(settings);
  const [adminInput, setAdminInput] = useState(settings.adminEmails.join('\n'));

  useEffect(() => {
    setDraft(settings);
    setAdminInput(settings.adminEmails.join('\n'));
  }, [settings]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedAdmins = adminInput
      .split(/[\n,;]+/)
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
      .slice(0, 3);

    onSaveSettings({
      ...draft,
      adminEmails: parsedAdmins.length > 0 ? parsedAdmins : settings.adminEmails,
      updatedAt: new Date().toISOString(),
    });
  };

  const readOnly = effectiveRole !== 'admin';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#D4AF37]/25 pb-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#F8F6F0]">
            Pengaturan Sistem
          </h1>
          <p className="mt-1 text-sm text-[#A9A18E]">
            Konfigurasi jam shift, toleransi keterlambatan, geofence, dan daftar 3 email Admin utama.
          </p>
        </div>
        {readOnly && (
          <span className="inline-flex items-center gap-1.5 text-xs text-[#A9A18E]">
            <Lock className="h-3.5 w-3.5 text-[#D4AF37]" />
            Terkunci · Hanya Admin yang dapat mengubah
          </span>
        )}
      </div>

      <form onSubmit={handleSubmit} className="grid gap-6 lg:grid-cols-12">
        <section className="gold-surface rounded-2xl p-6 space-y-4 lg:col-span-7">
          <h2 className="font-display text-base font-semibold text-[#F5D87D]">
            Identitas &amp; Jam Kerja
          </h2>

          <div>
            <label className="block text-xs text-[#CFC8B8]">Nama Perusahaan</label>
            <input
              disabled={readOnly}
              value={draft.companyName}
              onChange={(e) => setDraft({ ...draft, companyName: e.target.value })}
              className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3.5 py-2.5 text-sm text-[#F8F6F0] disabled:opacity-60"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs text-[#CFC8B8]">Jam Masuk (WIB)</label>
              <input
                type="time"
                disabled={readOnly}
                value={draft.shiftStart}
                onChange={(e) => setDraft({ ...draft, shiftStart: e.target.value })}
                className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3.5 py-2.5 font-mono-tabular text-sm text-[#F8F6F0] disabled:opacity-60"
              />
            </div>
            <div>
              <label className="block text-xs text-[#CFC8B8]">Jam Pulang (WIB)</label>
              <input
                type="time"
                disabled={readOnly}
                value={draft.shiftEnd}
                onChange={(e) => setDraft({ ...draft, shiftEnd: e.target.value })}
                className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3.5 py-2.5 font-mono-tabular text-sm text-[#F8F6F0] disabled:opacity-60"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs text-[#CFC8B8]">Toleransi Keterlambatan (Menit)</label>
              <input
                type="number"
                min={0}
                max={120}
                disabled={readOnly}
                value={draft.lateToleranceMinutes}
                onChange={(e) =>
                  setDraft({ ...draft, lateToleranceMinutes: Number(e.target.value) || 0 })
                }
                className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3.5 py-2.5 font-mono-tabular text-sm text-[#F8F6F0] disabled:opacity-60"
              />
            </div>
            <div>
              <label className="block text-xs text-[#CFC8B8]">Radius Geofence Default (Meter)</label>
              <input
                type="number"
                min={25}
                max={5000}
                disabled={readOnly}
                value={draft.defaultRadiusMeters}
                onChange={(e) =>
                  setDraft({ ...draft, defaultRadiusMeters: Number(e.target.value) || 200 })
                }
                className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3.5 py-2.5 font-mono-tabular text-sm text-[#F8F6F0] disabled:opacity-60"
              />
            </div>
          </div>
        </section>

        <section className="gold-surface rounded-2xl p-6 space-y-4 lg:col-span-5">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-[#F2CA52]" />
            <h2 className="font-display text-base font-semibold text-[#F5D87D]">
              Daftar 3 Admin Utama
            </h2>
          </div>
          <p className="text-xs leading-relaxed text-[#A9A18E]">
            Akun Google dengan email di bawah ini otomatis memiliki hak akses <strong className="text-[#F8F6F0]">Admin</strong> (maksimal 3 orang) untuk mengedit karyawan, absensi, map lokasi, dan pengaturan.
          </p>
          <textarea
            rows={4}
            disabled={readOnly}
            value={adminInput}
            onChange={(e) => setAdminInput(e.target.value)}
            placeholder="satu email per baris"
            className="w-full rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3.5 py-2.5 font-mono-tabular text-xs text-[#F8F6F0] disabled:opacity-60"
          />

          <div className="grid grid-cols-2 gap-3 text-xs text-[#A9A18E]">
            <div>
              <span className="block">Kuota Admin</span>
              <span className="font-mono-tabular text-base font-bold text-[#F5D87D]">
                {draft.maxAdmins} Orang
              </span>
            </div>
            <div>
              <span className="block">Kapasitas Karyawan</span>
              <span className="font-mono-tabular text-base font-bold text-[#F8F6F0]">
                {draft.maxEmployees} Orang
              </span>
            </div>
          </div>

          {!readOnly && (
            <button
              type="submit"
              className="gold-btn inline-flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm whitespace-nowrap"
            >
              <Save className="h-4 w-4" />
              Simpan Pengaturan
            </button>
          )}
        </section>
      </form>
    </div>
  );
}
