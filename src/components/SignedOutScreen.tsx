import { Clock, MapPin, ScanBarcode, ShieldCheck, Table2, UserCheck } from 'lucide-react';
import { UserRole } from '../types/attendance';
import { SikabimaLogo } from './SikabimaLogo';

interface SignedOutScreenProps {
  selectedPortal: UserRole;
  onSelectPortal: (portal: UserRole) => void;
  onSignIn: () => void;
  isSigningIn: boolean;
  notice: string | null;
}

export function SignedOutScreen({
  selectedPortal,
  onSelectPortal,
  onSignIn,
  isSigningIn,
  notice,
}: SignedOutScreenProps) {
  return (
    <div className="relative min-h-screen w-full overflow-hidden bg-[#060605] text-[#F8F6F0]">
      {/* Architectural backdrop */}
      <div className="pointer-events-none absolute inset-0">
        <img
          src="/src/assets/images/executive_office_lobby_1798089110977.jpg"
          alt="Lobi PT Sigap Karya Bintang Marunda"
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover opacity-30"
        />
        <div className="absolute inset-0 bg-gradient-to-br from-[#060605]/95 via-[#060605]/82 to-[#060605]/96" />
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 65% 55% at 15% 15%, rgba(212,175,55,0.16), transparent 60%), radial-gradient(ellipse 55% 45% at 90% 90%, rgba(184,140,30,0.18), transparent 60%)',
          }}
        />
      </div>

      {/* Content */}
      <div className="relative z-10 mx-auto flex min-h-screen max-w-6xl flex-col justify-between px-6 py-8 md:px-10">
        <header className="flex items-center justify-between gap-6 border-b border-[#D4AF37]/25 pb-5">
          <div className="flex items-center gap-3.5">
            <SikabimaLogo size={42} showText={false} />
            <div>
              <p className="font-display text-lg font-bold tracking-[0.14em] gold-text-gradient leading-none">
                SIKABIMA
              </p>
              <p className="mt-1 text-xs text-[#C6BFA8]">PT Sigap Karya Bintang Marunda</p>
            </div>
          </div>
          <span className="text-xs font-mono-tabular text-[#D4AF37]">Portal Absensi Real-Time Cloud</span>
        </header>

        <main className="my-12 grid items-center gap-12 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <p className="text-xs font-medium tracking-[0.16em] text-[#E8C352] uppercase">
              Sistem Kehadiran Terpadu
            </p>
            <h1 className="mt-3 font-display text-3xl font-bold leading-tight text-[#F8F6F0] sm:text-4xl lg:text-5xl [text-wrap:balance]">
              Absensi Presisi dengan{' '}
              <span className="gold-text-gradient">Sinkronisasi Real-Time Lintas Perangkat</span>
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-[#CBC3B0]">
              Kelola kehadiran 100 karyawan dan 3 admin secara real-time di semua HP maupun laptop
              melalui absen masuk/pulang, map tagging GPS dengan batas geofence, serta scan barcode
              / QR Code. Backup ke Google Sheets tetap tersedia kapan saja.
            </p>

            <div className="mt-8 grid gap-4 sm:grid-cols-2">
              <div className="flex items-start gap-3 border-t border-[#D4AF37]/25 pt-4">
                <Clock className="mt-0.5 h-5 w-5 shrink-0 text-[#F2CA52]" />
                <div>
                  <h2 className="text-sm font-semibold text-[#F8F6F0]">Absen In &amp; Out WIB</h2>
                  <p className="mt-1 text-xs leading-relaxed text-[#A9A18E]">
                    Pencatatan masuk/pulang otomatis dengan deteksi status hadir dan keterlambatan.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3 border-t border-[#D4AF37]/25 pt-4">
                <MapPin className="mt-0.5 h-5 w-5 shrink-0 text-[#F2CA52]" />
                <div>
                  <h2 className="text-sm font-semibold text-[#F8F6F0]">Map Tagging GPS</h2>
                  <p className="mt-1 text-xs leading-relaxed text-[#A9A18E]">
                    Peta interaktif titik lokasi kerja, radius geofence, dan verifikasi jarak otomatis.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3 border-t border-[#D4AF37]/25 pt-4">
                <ScanBarcode className="mt-0.5 h-5 w-5 shrink-0 text-[#F2CA52]" />
                <div>
                  <h2 className="text-sm font-semibold text-[#F8F6F0]">Absen Barcode &amp; QR</h2>
                  <p className="mt-1 text-xs leading-relaxed text-[#A9A18E]">
                    Kartu ID Barcode otomatis per karyawan dengan scanner kamera &amp; USB.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3 border-t border-[#D4AF37]/25 pt-4">
                <Table2 className="mt-0.5 h-5 w-5 shrink-0 text-[#F2CA52]" />
                <div>
                  <h2 className="text-sm font-semibold text-[#F8F6F0]">Cloud Real-Time &amp; Backup</h2>
                  <p className="mt-1 text-xs leading-relaxed text-[#A9A18E]">
                    Perubahan langsung tampil di semua perangkat via Firestore, plus ekspor/backup Google Sheets.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="rounded-2xl border border-[#D4AF37]/45 bg-[#110F0B]/92 p-7 shadow-2xl backdrop-blur-md sm:p-8">
              <div className="flex justify-center">
                <SikabimaLogo size={76} showText />
              </div>

              <div className="mt-5 text-center">
                <h2 className="font-display text-xl font-semibold text-[#F8F6F0]">
                  Pilih Menu &amp; Masuk
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed text-[#B8B09C]">
                  Pilih menu akses sesuai peran akun Google Anda.
                </p>
              </div>

              <div className="mt-5 grid grid-cols-2 gap-2.5" role="group" aria-label="Pilih menu akses">
                <button
                  type="button"
                  onClick={() => onSelectPortal('admin')}
                  className={`flex flex-col items-start rounded-xl border p-3 text-left transition-all ${
                    selectedPortal === 'admin'
                      ? 'border-[#F2CA52] bg-[#D4AF37]/15 shadow-[0_0_20px_rgba(212,175,55,0.18)]'
                      : 'border-[#D4AF37]/25 bg-[#0A0907]/70 hover:border-[#D4AF37]/50 hover:bg-[#1A160E]'
                  }`}
                >
                  <div className="flex w-full items-center justify-between">
                    <ShieldCheck
                      className={`h-4 w-4 ${
                        selectedPortal === 'admin' ? 'text-[#F5D87D]' : 'text-[#A9A18E]'
                      }`}
                    />
                    <span
                      className={`h-2 w-2 rounded-full ${
                        selectedPortal === 'admin' ? 'bg-[#F5D87D]' : 'bg-[#3B3527]'
                      }`}
                    />
                  </div>
                  <p
                    className={`mt-2 text-sm font-bold leading-tight ${
                      selectedPortal === 'admin' ? 'text-[#F8F6F0]' : 'text-[#CBC3B0]'
                    }`}
                  >
                    Menu Admin
                  </p>
                  <p className="mt-1 text-[11px] leading-snug text-[#9C9482]">
                    Kelola karyawan, geotag, cuti, &amp; laporan
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => onSelectPortal('karyawan')}
                  className={`flex flex-col items-start rounded-xl border p-3 text-left transition-all ${
                    selectedPortal === 'karyawan'
                      ? 'border-[#F2CA52] bg-[#D4AF37]/15 shadow-[0_0_20px_rgba(212,175,55,0.18)]'
                      : 'border-[#D4AF37]/25 bg-[#0A0907]/70 hover:border-[#D4AF37]/50 hover:bg-[#1A160E]'
                  }`}
                >
                  <div className="flex w-full items-center justify-between">
                    <UserCheck
                      className={`h-4 w-4 ${
                        selectedPortal === 'karyawan' ? 'text-[#F5D87D]' : 'text-[#A9A18E]'
                      }`}
                    />
                    <span
                      className={`h-2 w-2 rounded-full ${
                        selectedPortal === 'karyawan' ? 'bg-[#F5D87D]' : 'bg-[#3B3527]'
                      }`}
                    />
                  </div>
                  <p
                    className={`mt-2 text-sm font-bold leading-tight ${
                      selectedPortal === 'karyawan' ? 'text-[#F8F6F0]' : 'text-[#CBC3B0]'
                    }`}
                  >
                    Menu Karyawan
                  </p>
                  <p className="mt-1 text-[11px] leading-snug text-[#9C9482]">
                    Absen, Cuti &amp; lihat Slip Gaji
                  </p>
                </button>
              </div>

              <div className="mt-5 flex flex-col items-center gap-3">
                <button
                  type="button"
                  onClick={onSignIn}
                  disabled={isSigningIn}
                  className="gsi-material-button w-full max-w-xs"
                >
                  <div className="gsi-material-button-icon">
                    <svg
                      version="1.1"
                      xmlns="http://www.w3.org/2000/svg"
                      viewBox="0 0 48 48"
                      style={{ display: 'block' }}
                    >
                      <path
                        fill="#EA4335"
                        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                      />
                      <path
                        fill="#4285F4"
                        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                      />
                      <path
                        fill="#34A853"
                        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                      />
                    </svg>
                  </div>
                  <span>{isSigningIn ? 'Menghubungkan...' : 'Sign in with Google'}</span>
                </button>

                {notice && (
                  <p className="mt-2 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-center text-xs leading-relaxed text-red-200">
                    {notice}
                  </p>
                )}
              </div>

              <div className="mt-6 flex items-center justify-center gap-2 border-t border-[#D4AF37]/20 pt-4 text-center text-[11px] text-[#A9A18E]">
                <ShieldCheck className="h-4 w-4 shrink-0 text-[#D4AF37]" />
                <span>
                  Karyawan baru wajib diinput email Google-nya oleh Admin sebelum dapat login.
                </span>
              </div>
            </div>
          </div>
        </main>

        <footer className="flex flex-wrap items-center justify-between gap-4 border-t border-[#D4AF37]/20 pt-4 text-xs text-[#8F8776]">
          <span>© 2026 PT Sigap Karya Bintang Marunda</span>
          <span>Data tersinkron real-time melalui cloud database aman dengan backup Google Sheets opsional</span>
        </footer>
      </div>
    </div>
  );
}
