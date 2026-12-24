import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  Bell,
  Building2,
  CalendarClock,
  CalendarDays,
  ChevronDown,
  ChevronUp,
  Clock,
  Eye,
  FileBarChart2,
  Home,
  Lock,
  LogOut,
  MapPin,
  Menu,
  ReceiptText,
  RefreshCw,
  ScanBarcode,
  Search,
  Settings,
  ShieldCheck,
  Table2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {
  AppDataSnapshot,
  AttendanceMethod,
  AttendanceRecord,
  BarcodeLog,
  ConfirmDialogState,
  Employee,
  LeaveRequest,
  MapLocation,
  NavSection,
  OfficeSettings,
  Payslip,
  SheetConnection,
  ShiftSchedule,
  SyncDiffSummary,
  SyncLogEntry,
  UserRole,
} from './types/attendance';
import { clearAccessToken, getAccessToken, googleSignIn, initAuth, logout } from './lib/auth';
import { computeLateStatus, formatTimeWIB, todayISO } from './lib/geo';
import {
  appendAttendanceRowToSheet,
  appendBarcodeRowToSheet,
  appendLeaveRowToSheet,
  appendPayslipRowToSheet,
  computeSyncDiff,
  createSikabimaSpreadsheet,
  DEFAULT_SETTINGS,
  DEFAULT_SHIFTS,
  extractSpreadsheetId,
  generate100EmployeeTemplate,
  getSpreadsheetMeta,
  mergeTwoWayData,
  pullAllDataFromSheet,
  pushAllDataToSheet,
  SheetsApiError,
  updateAttendanceRowInSheet,
} from './lib/sheets';
import { SikabimaLogo } from './components/SikabimaLogo';
import { SignedOutScreen } from './components/SignedOutScreen';
import { ConfirmModal } from './components/ConfirmModal';

const DashboardHome = lazy(() =>
  import('./components/DashboardHome').then((m) => ({ default: m.DashboardHome }))
);
const AbsenView = lazy(() =>
  import('./components/AbsenView').then((m) => ({ default: m.AbsenView }))
);
const MapTaggingView = lazy(() =>
  import('./components/MapTaggingView').then((m) => ({ default: m.MapTaggingView }))
);
const BarcodeView = lazy(() =>
  import('./components/BarcodeView').then((m) => ({ default: m.BarcodeView }))
);
const LeaveView = lazy(() =>
  import('./components/LeaveView').then((m) => ({ default: m.LeaveView }))
);
const BranchesView = lazy(() =>
  import('./components/BranchesView').then((m) => ({ default: m.BranchesView }))
);
const PayslipView = lazy(() =>
  import('./components/PayslipView').then((m) => ({ default: m.PayslipView }))
);
const ShiftScheduleView = lazy(() =>
  import('./components/ShiftScheduleView').then((m) => ({ default: m.ShiftScheduleView }))
);
const EmployeesView = lazy(() =>
  import('./components/EmployeesView').then((m) => ({ default: m.EmployeesView }))
);
const ReportsView = lazy(() =>
  import('./components/ReportsView').then((m) => ({ default: m.ReportsView }))
);
const SheetsSyncView = lazy(() =>
  import('./components/SheetsSyncView').then((m) => ({ default: m.SheetsSyncView }))
);
const SettingsView = lazy(() =>
  import('./components/SettingsView').then((m) => ({ default: m.SettingsView }))
);

const SHEET_ID_STORAGE_KEY = 'sikabima_connected_sheet_id';
const PRIMARY_OWNER_EMAIL = 'inay636481@gmail.com';

const ADMIN_NAV_ITEMS: { id: NavSection; label: string; icon: typeof Home }[] = [
  { id: 'beranda', label: 'Beranda', icon: Home },
  { id: 'absen', label: 'Absen In / Out', icon: Clock },
  { id: 'map', label: 'Map Tagging', icon: MapPin },
  { id: 'cabang', label: 'Kantor Cabang', icon: Building2 },
  { id: 'barcode', label: 'Barcode', icon: ScanBarcode },
  { id: 'cuti', label: 'Cuti & Izin', icon: CalendarDays },
  { id: 'slip', label: 'Slip Gaji', icon: ReceiptText },
  { id: 'shift', label: 'Jadwal Shift', icon: CalendarClock },
  { id: 'karyawan', label: 'Karyawan', icon: Users },
  { id: 'laporan', label: 'Laporan', icon: FileBarChart2 },
  { id: 'gsheet', label: 'Google Sheets', icon: Table2 },
  { id: 'pengaturan', label: 'Pengaturan', icon: Settings },
];

const KARYAWAN_NAV_ITEMS: { id: NavSection; label: string; icon: typeof Home }[] = [
  { id: 'absen', label: 'Absen', icon: Clock },
  { id: 'cuti', label: 'Cuti', icon: CalendarDays },
  { id: 'slip', label: 'Slip Gaji', icon: ReceiptText },
];

const EMPTY_CONFIRM: ConfirmDialogState = {
  open: false,
  title: '',
  description: '',
  confirmLabel: 'Konfirmasi',
  onConfirm: () => {},
};

export default function App() {
  // Auth state
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  // Navigation & UI state
  const [activeNav, setActiveNav] = useState<NavSection>('beranda');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [quickSearchOpen, setQuickSearchOpen] = useState(false);
  const [quickSearch, setQuickSearch] = useState('');
  const [selectedPortal, setSelectedPortal] = useState<UserRole>('admin');
  const [previewAsKaryawan, setPreviewAsKaryawan] = useState(false);
  const [toast, setToast] = useState<{ type: 'ok' | 'err' | 'info'; text: string } | null>(null);
  const [confirmState, setConfirmState] = useState<ConfirmDialogState>(EMPTY_CONFIRM);
  const [confirmLoading, setConfirmLoading] = useState(false);

  // Application data state (sourced from live Google Sheets & active session actions)
  const [employeeAbsenTab, setEmployeeAbsenTab] = useState<'absen' | 'map' | 'barcode'>('absen');
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [mapLocations, setMapLocations] = useState<MapLocation[]>([]);
  const [barcodeLogs, setBarcodeLogs] = useState<BarcodeLog[]>([]);
  const [leaves, setLeaves] = useState<LeaveRequest[]>([]);
  const [shifts, setShifts] = useState<ShiftSchedule[]>(DEFAULT_SHIFTS);
  const [payslips, setPayslips] = useState<Payslip[]>([]);
  const [settings, setSettings] = useState<OfficeSettings>(() =>
    DEFAULT_SETTINGS(PRIMARY_OWNER_EMAIL)
  );
  const [sheetConnection, setSheetConnection] = useState<SheetConnection | null>(null);
  const [syncLogs, setSyncLogs] = useState<SyncLogEntry[]>([]);
  const [pendingDiff, setPendingDiff] = useState<SyncDiffSummary | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);

  const toastTimerRef = useRef<number | null>(null);
  const isHandlingLoginRef = useRef(false);
  const isWritingRef = useRef(false);
  const isAutoPullingRef = useRef(false);
  const lastLocalWriteAtRef = useRef(0);
  const navScrollRef = useRef<HTMLElement | null>(null);
  const [navCanScrollDown, setNavCanScrollDown] = useState(false);
  const [navCanScrollUp, setNavCanScrollUp] = useState(false);

  const updateNavScrollIndicators = useCallback(() => {
    const el = navScrollRef.current;
    if (!el) {
      setNavCanScrollDown(false);
      setNavCanScrollUp(false);
      return;
    }
    setNavCanScrollUp(el.scrollTop > 8);
    setNavCanScrollDown(el.scrollTop + el.clientHeight < el.scrollHeight - 8);
  }, []);

  const showToast = useCallback((type: 'ok' | 'err' | 'info', text: string) => {
    setToast({ type, text });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 4500);
  }, []);

  const currentSnapshot = useCallback(
    (): AppDataSnapshot => ({
      employees,
      attendance,
      mapLocations,
      barcodeLogs,
      leaves,
      shifts,
      payslips,
      settings,
    }),
    [employees, attendance, mapLocations, barcodeLogs, leaves, shifts, payslips, settings]
  );

  const addSyncLog = useCallback(
    (direction: SyncLogEntry['direction'], summary: string, rowsAffected: number) => {
      setSyncLogs((prev) => [
        {
          id: `sync-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          timestamp: new Date().toISOString(),
          direction,
          summary,
          rowsAffected,
          actor: user?.displayName || user?.email || 'Pengguna',
        },
        ...prev.slice(0, 29),
      ]);
    },
    [user]
  );

  const handleApiError = useCallback(
    (err: unknown, fallbackMessage: string) => {
      if (err instanceof SheetsApiError && err.status === 401) {
        clearAccessToken();
        setToken(null);
        setNeedsAuth(true);
        setAuthNotice('Sesi Google berakhir. Silakan masuk kembali untuk melanjutkan sinkronisasi.');
        return;
      }
      showToast('err', err instanceof Error ? err.message : fallbackMessage);
    },
    [showToast]
  );

  // Determine real role (bootstrapped owner email + settings.adminEmails + employee.role === 'admin')
  const userEmail = (user?.email || '').trim().toLowerCase();
  const realRole: UserRole = useMemo(() => {
    if (!userEmail) return 'karyawan';
    if (userEmail === PRIMARY_OWNER_EMAIL.toLowerCase()) return 'admin';
    if (settings.adminEmails.map((e) => e.toLowerCase()).includes(userEmail)) return 'admin';
    const empMatch = employees.find((e) => e.email.toLowerCase() === userEmail);
    if (empMatch?.role === 'admin') return 'admin';
    return 'karyawan';
  }, [userEmail, settings.adminEmails, employees]);

  const effectiveRole: UserRole =
    realRole === 'admin' && previewAsKaryawan ? 'karyawan' : realRole;

  const visibleNavItems = useMemo(
    () => (effectiveRole === 'admin' ? ADMIN_NAV_ITEMS : KARYAWAN_NAV_ITEMS),
    [effectiveRole]
  );

  // Enforce Karyawan strictly stays inside Absen, Cuti, or Slip Gaji (read-only)
  useEffect(() => {
    if (
      effectiveRole === 'karyawan' &&
      activeNav !== 'absen' &&
      activeNav !== 'cuti' &&
      activeNav !== 'slip'
    ) {
      setActiveNav('absen');
    }
  }, [effectiveRole, activeNav]);

  useEffect(() => {
    const timer = window.setTimeout(updateNavScrollIndicators, 80);
    window.addEventListener('resize', updateNavScrollIndicators);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('resize', updateNavScrollIndicators);
    };
  }, [mobileMenuOpen, effectiveRole, visibleNavItems.length, updateNavScrollIndicators]);

  const userDisplayName = user?.displayName || user?.email?.split('@')[0] || 'Pengguna';

  const evaluateLoginAccess = useCallback(
    (
      emailInput: string,
      adminEmailsList: string[],
      employeeList: Employee[]
    ): { allowed: boolean; role: UserRole; matchedEmployee?: Employee; reason?: string } => {
      const email = (emailInput || '').trim().toLowerCase();
      if (!email) {
        return {
          allowed: false,
          role: 'karyawan',
          reason: 'Akun Google tidak memiliki alamat email yang valid.',
        };
      }
      if (email === PRIMARY_OWNER_EMAIL.toLowerCase()) {
        return { allowed: true, role: 'admin' };
      }
      const adminSet = new Set(
        adminEmailsList.map((e) => e.trim().toLowerCase()).filter(Boolean)
      );
      const matchedEmp = employeeList.find(
        (e) => (e.email || '').trim().toLowerCase() === email
      );

      if (matchedEmp && matchedEmp.status === 'Nonaktif') {
        return {
          allowed: false,
          role: matchedEmp.role,
          matchedEmployee: matchedEmp,
          reason: `Akun ${matchedEmp.name} (${email}) berstatus Nonaktif. Hubungi Admin untuk mengaktifkan kembali akses login.`,
        };
      }

      if (adminSet.has(email) || matchedEmp?.role === 'admin') {
        return { allowed: true, role: 'admin', matchedEmployee: matchedEmp };
      }

      if (matchedEmp) {
        return { allowed: true, role: 'karyawan', matchedEmployee: matchedEmp };
      }

      return {
        allowed: false,
        role: 'karyawan',
        reason: `Akses ditolak: email ${email} belum diinput oleh Admin. Karyawan baru wajib didaftarkan Admin terlebih dahulu di Data Karyawan (tab Karyawan Google Sheets) menggunakan email Google masing-masing.`,
      };
    },
    []
  );

  // Init Firebase Auth listener
  useEffect(() => {
    const unsubscribe = initAuth(
      (signedInUser, accessToken) => {
        if (isHandlingLoginRef.current) return;
        const signedEmail = (signedInUser.email || '').trim().toLowerCase();
        const isOwnerOrKnown =
          signedEmail === PRIMARY_OWNER_EMAIL.toLowerCase() ||
          settings.adminEmails.map((e) => e.toLowerCase()).includes(signedEmail) ||
          employees.some(
            (e) => e.email.toLowerCase() === signedEmail && e.status !== 'Nonaktif'
          );

        if (!isOwnerOrKnown) {
          // Force fresh Google Sign-In so we can verify email against Google Sheets Karyawan tab
          logout().finally(() => {
            setUser(null);
            setToken(null);
            setNeedsAuth(true);
            setIsCheckingAuth(false);
          });
          return;
        }

        setUser(signedInUser);
        setToken(accessToken);
        setNeedsAuth(false);
        setIsCheckingAuth(false);
      },
      () => {
        if (isHandlingLoginRef.current) return;
        setUser(null);
        setToken(null);
        setNeedsAuth(true);
        setIsCheckingAuth(false);
      }
    );
    return unsubscribe;
    // Run once on mount to attach auth listener
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Reconnect saved Sheet ID after sign-in (non-secret ID only)
  const reconnectSavedSheet = useCallback(
    async (accessToken: string, emailForFallback: string): Promise<AppDataSnapshot | null> => {
      const urlSheetParam = new URLSearchParams(window.location.search).get('sheet');
      const extractedUrlId = urlSheetParam ? extractSpreadsheetId(urlSheetParam) : null;
      const savedId = extractedUrlId || window.localStorage.getItem(SHEET_ID_STORAGE_KEY);
      if (extractedUrlId) {
        window.localStorage.setItem(SHEET_ID_STORAGE_KEY, extractedUrlId);
      }
      if (!savedId) return null;
      setIsSyncing(true);
      try {
        const meta = await getSpreadsheetMeta(accessToken, savedId);
        const pulled = await pullAllDataFromSheet(
          accessToken,
          savedId,
          DEFAULT_SETTINGS(emailForFallback || PRIMARY_OWNER_EMAIL)
        );
        setEmployees(pulled.employees);
        setAttendance(pulled.attendance);
        setMapLocations(pulled.mapLocations);
        setBarcodeLogs(pulled.barcodeLogs);
        setLeaves(pulled.leaves);
        if (pulled.shifts.length > 0) setShifts(pulled.shifts);
        setPayslips(pulled.payslips);
        setSettings(pulled.settings);
        setSheetConnection({
          spreadsheetId: savedId,
          title: meta.title,
          url: meta.url,
          tabs: meta.tabs,
          lastSyncedAt: new Date().toISOString(),
          lastSyncDirection: 'pull',
          autoSyncEnabled: true,
        });
        addSyncLog(
          'pull',
          `Terhubung ulang & menarik data dari "${meta.title}"`,
          pulled.employees.length + pulled.attendance.length
        );
        showToast('ok', `Data ditarik dari Google Sheets "${meta.title}".`);
        return pulled;
      } catch (err) {
        if (err instanceof SheetsApiError && err.status === 404) {
          window.localStorage.removeItem(SHEET_ID_STORAGE_KEY);
        }
        handleApiError(err, 'Gagal menghubungkan ulang ke Google Sheets.');
        return null;
      } finally {
        setIsSyncing(false);
      }
    },
    [addSyncLog, handleApiError, showToast]
  );

  // Fast Auto-Pull every 15s + instant pull on tab resume/focus/online, guarded against overwriting local edits
  useEffect(() => {
    if (!sheetConnection?.autoSyncEnabled || !token || needsAuth) return;

    const runAutoPull = async () => {
      if (document.visibilityState !== 'visible') return;
      if (isAutoPullingRef.current || isWritingRef.current || isSyncing) return;
      if (Date.now() - lastLocalWriteAtRef.current < 5000) return;
      const activeToken = getAccessToken();
      if (!activeToken) return;
      isAutoPullingRef.current = true;
      const startedAt = Date.now();
      try {
        const pulled = await pullAllDataFromSheet(
          activeToken,
          sheetConnection.spreadsheetId,
          settings,
          { skipEnsureTabs: true }
        );
        // Abort applying stale pull if a local write started while fetching
        if (isWritingRef.current || lastLocalWriteAtRef.current >= startedAt) return;
        setEmployees(pulled.employees);
        setAttendance(pulled.attendance);
        setMapLocations(pulled.mapLocations);
        setBarcodeLogs(pulled.barcodeLogs);
        setLeaves(pulled.leaves);
        if (pulled.shifts.length > 0) setShifts(pulled.shifts);
        setPayslips(pulled.payslips);
        setSettings(pulled.settings);
        setSheetConnection((prev) =>
          prev
            ? { ...prev, lastSyncedAt: new Date().toISOString(), lastSyncDirection: 'pull' }
            : null
        );
      } catch (err) {
        if (err instanceof SheetsApiError && err.status === 401) {
          handleApiError(err, 'Sesi berakhir');
        }
      } finally {
        isAutoPullingRef.current = false;
      }
    };

    const id = window.setInterval(runAutoPull, 15000);
    const onResume = () => {
      if (document.visibilityState === 'visible') {
        void runAutoPull();
      }
    };
    window.addEventListener('visibilitychange', onResume);
    window.addEventListener('focus', onResume);
    window.addEventListener('online', onResume);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('visibilitychange', onResume);
      window.removeEventListener('focus', onResume);
      window.removeEventListener('online', onResume);
    };
  }, [sheetConnection?.autoSyncEnabled, sheetConnection?.spreadsheetId, token, needsAuth, isSyncing, settings, handleApiError]);

  const handleLogin = async () => {
    setIsLoggingIn(true);
    setAuthNotice(null);
    isHandlingLoginRef.current = true;
    try {
      const result = await googleSignIn();
      if (result) {
        const signedEmail = (result.user.email || '').trim().toLowerCase();
        const pulled = await reconnectSavedSheet(
          result.accessToken,
          signedEmail || PRIMARY_OWNER_EMAIL
        );
        const checkAdminEmails = pulled ? pulled.settings.adminEmails : settings.adminEmails;
        const checkEmployees = pulled ? pulled.employees : employees;

        const access = evaluateLoginAccess(signedEmail, checkAdminEmails, checkEmployees);
        if (!access.allowed) {
          await logout();
          setUser(null);
          setToken(null);
          setNeedsAuth(true);
          setPreviewAsKaryawan(false);
          setEmployees([]);
          setAttendance([]);
          setMapLocations([]);
          setBarcodeLogs([]);
          setLeaves([]);
          setPayslips([]);
          setSheetConnection(null);
          const hasSavedSheet = Boolean(
            window.localStorage.getItem(SHEET_ID_STORAGE_KEY) ||
              new URLSearchParams(window.location.search).get('sheet')
          );
          if (!pulled && !hasSavedSheet && signedEmail !== PRIMARY_OWNER_EMAIL.toLowerCase()) {
            setAuthNotice(
              `Akses ditolak: perangkat ini belum terhubung ke Google Sheets perusahaan untuk memverifikasi email ${signedEmail}. Minta Admin membagikan tautan aplikasi lengkap dengan parameter ?sheet=ID_SPREADSHEET.`
            );
          } else if (!pulled && hasSavedSheet && signedEmail !== PRIMARY_OWNER_EMAIL.toLowerCase()) {
            setAuthNotice(
              `Gagal memverifikasi email ${signedEmail} pada Google Sheets perusahaan. Pastikan Admin telah membagikan akses spreadsheet ke email Google Anda.`
            );
          } else {
            setAuthNotice(
              access.reason ||
                'Akses ditolak: email belum terdaftar oleh Admin di Data Karyawan.'
            );
          }
          return;
        }

        setUser(result.user);
        setToken(result.accessToken);
        setNeedsAuth(false);

        if (access.role === 'karyawan') {
          setPreviewAsKaryawan(false);
          setSelectedPortal('karyawan');
          setActiveNav('absen');
          if (selectedPortal === 'admin') {
            showToast('info', 'Akun Anda terdaftar sebagai Karyawan. Diarahkan ke Menu Karyawan.');
          }
        } else if (selectedPortal === 'karyawan') {
          setPreviewAsKaryawan(true);
          setActiveNav('absen');
        } else {
          setPreviewAsKaryawan(false);
          setActiveNav('beranda');
        }
      }
    } catch (err) {
      console.error('Login failed:', err);
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      const rawMsg = err instanceof Error ? err.message : '';
      const host = window.location.hostname;
      if (code === 'auth/unauthorized-domain') {
        setAuthNotice(
          `Domain "${host}" belum diizinkan di Firebase Authentication. Tambahkan "${host}" di Firebase Console → Authentication → Settings → Authorized domains, lalu coba masuk lagi.`
        );
      } else if (code === 'auth/invalid-api-key') {
        setAuthNotice(
          'Konfigurasi apiKey Firebase tidak valid. Gunakan nilai apiKey dari proyek gen-lang-client-0970469638 pada file firebase-applet-config.json.'
        );
      } else if (code === 'auth/operation-not-allowed') {
        setAuthNotice(
          'Provider Login Google belum aktif di Firebase Console → Authentication → Sign-in method.'
        );
      } else if (code === 'auth/popup-blocked') {
        setAuthNotice('Pop-up login diblokir browser. Izinkan pop-up untuk situs ini lalu coba lagi.');
      } else if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setAuthNotice('Jendela login Google ditutup sebelum selesai. Silakan coba masuk kembali.');
      } else if (code === 'auth/network-request-failed') {
        setAuthNotice('Koneksi jaringan bermasalah saat menghubungi Google. Periksa internet lalu coba lagi.');
      } else if (rawMsg) {
        setAuthNotice(`Gagal masuk Google: ${rawMsg}`);
      } else {
        setAuthNotice('Proses masuk dibatalkan atau pop-up diblokir. Izinkan pop-up lalu coba lagi.');
      }
    } finally {
      isHandlingLoginRef.current = false;
      setIsLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    setUser(null);
    setToken(null);
    setNeedsAuth(true);
    setPreviewAsKaryawan(false);
    setSelectedPortal('admin');
    setProfileMenuOpen(false);
  };

  const handleSelectPortalLogin = (portal: UserRole) => {
    setSelectedPortal(portal);
    setPreviewAsKaryawan(portal === 'karyawan');
  };

  const handleSwitchPortal = (portal: UserRole) => {
    if (portal === 'admin') {
      if (realRole !== 'admin') {
        showToast('info', 'Menu Admin hanya tersedia untuk akun Admin terdaftar.');
        return;
      }
      setSelectedPortal('admin');
      setPreviewAsKaryawan(false);
      setActiveNav('beranda');
      setMobileMenuOpen(false);
      return;
    }
    setSelectedPortal('karyawan');
    setPreviewAsKaryawan(true);
    setActiveNav('absen');
    setMobileMenuOpen(false);
  };

  const openConfirm = (cfg: Omit<ConfirmDialogState, 'open'>) => {
    setConfirmState({ ...cfg, open: true });
  };

  const runConfirmed = async (fn: () => Promise<void> | void) => {
    setConfirmLoading(true);
    try {
      await fn();
      setConfirmState(EMPTY_CONFIRM);
    } finally {
      setConfirmLoading(false);
    }
  };

  // Helper to push current snapshot to Google Sheet when connected
  const pushSnapshotIfConnected = async (
    nextSnapshot: AppDataSnapshot,
    reason: string
  ): Promise<boolean> => {
    const activeToken = getAccessToken();
    if (!sheetConnection || !activeToken) return false;
    isWritingRef.current = true;
    lastLocalWriteAtRef.current = Date.now();
    try {
      const rows = await pushAllDataToSheet(activeToken, sheetConnection.spreadsheetId, nextSnapshot);
      lastLocalWriteAtRef.current = Date.now();
      setSheetConnection((prev) =>
        prev ? { ...prev, lastSyncedAt: new Date().toISOString(), lastSyncDirection: 'push' } : null
      );
      addSyncLog('push', reason, rows);
      return true;
    } finally {
      isWritingRef.current = false;
    }
  };

  // === Google Sheets Actions ===
  const handleCreateNewSheet = (title: string) => {
    if (realRole !== 'admin' || effectiveRole !== 'admin') {
      showToast('err', 'Akses ditolak: hanya Admin yang dapat membuat spreadsheet baru.');
      return;
    }
    const activeToken = getAccessToken();
    if (!activeToken) {
      showToast(
        'err',
        'Sesi izin Google Sheets tidak aktif. Silakan keluar lalu masuk Google kembali dan centang izin Google Sheets.'
      );
      return;
    }
    openConfirm({
      title: 'Buat Spreadsheet Google Baru?',
      description: `Aplikasi akan membuat spreadsheet "${title}" di akun Google Anda lengkap dengan 8 tab (Absensi, Karyawan, Lokasi_Map, Log_Barcode, Cuti_Izin, Jadwal_Shift, Slip_Gaji, Pengaturan).`,
      confirmLabel: 'Buat Spreadsheet',
      onConfirm: () =>
        runConfirmed(async () => {
          setIsSyncing(true);
          try {
            const conn = await createSikabimaSpreadsheet(activeToken, title, currentSnapshot());
            window.localStorage.setItem(SHEET_ID_STORAGE_KEY, conn.spreadsheetId);
            setSheetConnection(conn);
            addSyncLog('create', `Membuat spreadsheet baru "${conn.title}"`, 8);
            showToast('ok', `Spreadsheet "${conn.title}" berhasil dibuat dan terhubung.`);
          } catch (err) {
            handleApiError(err, 'Gagal membuat Google Spreadsheet.');
          } finally {
            setIsSyncing(false);
          }
        }),
    });
  };

  const handleConnectExistingSheet = async (urlOrId: string) => {
    if (realRole !== 'admin' || effectiveRole !== 'admin') {
      showToast('err', 'Akses ditolak: hanya Admin yang dapat menghubungkan spreadsheet.');
      return;
    }
    const activeToken = getAccessToken();
    if (!activeToken) {
      showToast(
        'err',
        'Sesi izin Google Sheets tidak aktif. Silakan keluar lalu masuk Google kembali dan centang izin Google Sheets.'
      );
      return;
    }
    const id = extractSpreadsheetId(urlOrId);
    if (!id) {
      showToast('err', 'URL atau Spreadsheet ID Google Sheets tidak valid.');
      return;
    }
    setIsSyncing(true);
    try {
      const meta = await getSpreadsheetMeta(activeToken, id);
      const pulled = await pullAllDataFromSheet(activeToken, id, settings);
      window.localStorage.setItem(SHEET_ID_STORAGE_KEY, id);
      setEmployees(pulled.employees);
      setAttendance(pulled.attendance);
      setMapLocations(pulled.mapLocations);
      setBarcodeLogs(pulled.barcodeLogs);
      setLeaves(pulled.leaves);
      if (pulled.shifts.length > 0) setShifts(pulled.shifts);
      setPayslips(pulled.payslips);
      setSettings(pulled.settings);
      setPendingDiff(null);
      setSheetConnection({
        spreadsheetId: id,
        title: meta.title,
        url: meta.url,
        tabs: meta.tabs,
        lastSyncedAt: new Date().toISOString(),
        lastSyncDirection: 'pull',
        autoSyncEnabled: true,
      });
      addSyncLog(
        'pull',
        `Terhubung & tarik data dari "${meta.title}"`,
        pulled.employees.length + pulled.attendance.length
      );
      showToast('ok', `Berhasil terhubung ke "${meta.title}".`);
    } catch (err) {
      handleApiError(err, 'Tidak dapat mengakses spreadsheet tersebut. Pastikan izin akun sesuai.');
    } finally {
      setIsSyncing(false);
    }
  };

  const handleDisconnectSheet = () => {
    if (realRole !== 'admin' || effectiveRole !== 'admin') {
      showToast('err', 'Akses ditolak: hanya Admin yang dapat memutuskan koneksi spreadsheet.');
      return;
    }
    openConfirm({
      title: 'Putuskan Koneksi Google Sheets?',
      description:
        'Spreadsheet di Google Drive Anda tidak akan dihapus, namun aplikasi akan berhenti menyinkronkan ke file tersebut.',
      confirmLabel: 'Putuskan Koneksi',
      destructive: true,
      onConfirm: () =>
        runConfirmed(() => {
          window.localStorage.removeItem(SHEET_ID_STORAGE_KEY);
          setSheetConnection(null);
          setPendingDiff(null);
          showToast('info', 'Koneksi Google Sheets diputuskan.');
        }),
    });
  };

  const handlePullFromSheet = () => {
    const activeToken = getAccessToken();
    if (!activeToken || !sheetConnection) return;
    openConfirm({
      title: 'Tarik Perubahan dari Google Sheets?',
      description: `Data di aplikasi akan diperbarui dengan isi terbaru dari "${sheetConnection.title}" (termasuk semua baris yang Anda edit langsung di Google Sheets).`,
      confirmLabel: 'Tarik Data',
      onConfirm: () =>
        runConfirmed(async () => {
          setIsSyncing(true);
          try {
            const pulled = await pullAllDataFromSheet(
              activeToken,
              sheetConnection.spreadsheetId,
              settings
            );
            const meta = await getSpreadsheetMeta(activeToken, sheetConnection.spreadsheetId);
            setEmployees(pulled.employees);
            setAttendance(pulled.attendance);
            setMapLocations(pulled.mapLocations);
            setBarcodeLogs(pulled.barcodeLogs);
            setLeaves(pulled.leaves);
            if (pulled.shifts.length > 0) setShifts(pulled.shifts);
            setPayslips(pulled.payslips);
            setSettings(pulled.settings);
            setPendingDiff(null);
            setSheetConnection((prev) =>
              prev
                ? {
                    ...prev,
                    title: meta.title,
                    tabs: meta.tabs,
                    lastSyncedAt: new Date().toISOString(),
                    lastSyncDirection: 'pull',
                  }
                : null
            );
            addSyncLog(
              'pull',
              `Menarik perubahan terbaru dari "${meta.title}"`,
              pulled.employees.length + pulled.attendance.length
            );
            showToast('ok', 'Data terbaru dari Google Sheets berhasil dimuat.');
          } catch (err) {
            handleApiError(err, 'Gagal menarik data dari Google Sheets.');
          } finally {
            setIsSyncing(false);
          }
        }),
    });
  };

  // Global one-click Refresh button to reload ALL data from Google Sheets (or refresh view)
  const handleGlobalRefresh = async () => {
    const activeToken = getAccessToken();
    if (sheetConnection && activeToken) {
      setIsSyncing(true);
      try {
        const pulled = await pullAllDataFromSheet(
          activeToken,
          sheetConnection.spreadsheetId,
          settings
        );
        const meta = await getSpreadsheetMeta(activeToken, sheetConnection.spreadsheetId);
        setEmployees(pulled.employees);
        setAttendance(pulled.attendance);
        setMapLocations(pulled.mapLocations);
        setBarcodeLogs(pulled.barcodeLogs);
        setLeaves(pulled.leaves);
        if (pulled.shifts.length > 0) setShifts(pulled.shifts);
        setPayslips(pulled.payslips);
        setSettings(pulled.settings);
        setPendingDiff(null);
        setRefreshTick((v) => v + 1);
        setSheetConnection((prev) =>
          prev
            ? {
                ...prev,
                title: meta.title,
                tabs: meta.tabs,
                lastSyncedAt: new Date().toISOString(),
                lastSyncDirection: 'pull',
              }
            : null
        );
        addSyncLog(
          'pull',
          `Refresh semua data dari "${meta.title}"`,
          pulled.employees.length + pulled.attendance.length + pulled.payslips.length
        );
        showToast('ok', 'Semua data berhasil dimuat ulang dari Google Sheets.');
      } catch (err) {
        handleApiError(err, 'Gagal memuat ulang data dari Google Sheets.');
      } finally {
        setIsSyncing(false);
      }
      return;
    }
    setRefreshTick((v) => v + 1);
    showToast('info', 'Tampilan data dimuat ulang. Hubungkan Google Sheets untuk menarik data terbaru.');
  };

  const handlePushToSheet = () => {
    const activeToken = getAccessToken();
    if (!activeToken || !sheetConnection) return;
    const snap = currentSnapshot();
    openConfirm({
      title: 'Timpa Google Sheets dengan Data Aplikasi?',
      description: `Tindakan ini akan memperbarui seluruh isi 8 tab di "${sheetConnection.title}" agar persis mengikuti data di aplikasi.`,
      details: [
        `Tab Karyawan: ${snap.employees.length} baris`,
        `Tab Absensi: ${snap.attendance.length} baris`,
        `Tab Lokasi_Map: ${snap.mapLocations.length} baris`,
        `Tab Log_Barcode: ${snap.barcodeLogs.length} baris`,
        `Tab Cuti_Izin: ${snap.leaves.length} baris`,
        `Tab Jadwal_Shift: ${snap.shifts.length} baris`,
        `Tab Slip_Gaji: ${snap.payslips.length} baris`,
      ],
      confirmLabel: 'Perbarui Google Sheet',
      destructive: true,
      onConfirm: () =>
        runConfirmed(async () => {
          setIsSyncing(true);
          try {
            await pushSnapshotIfConnected(snap, `Memperbarui seluruh tab "${sheetConnection.title}"`);
            setPendingDiff(null);
            showToast('ok', 'Google Sheets berhasil diperbarui dari aplikasi.');
          } catch (err) {
            handleApiError(err, 'Gagal memperbarui Google Sheets.');
          } finally {
            setIsSyncing(false);
          }
        }),
    });
  };

  const handlePreviewDiff = async () => {
    const activeToken = getAccessToken();
    if (!activeToken || !sheetConnection) return;
    setIsSyncing(true);
    try {
      const remote = await pullAllDataFromSheet(
        activeToken,
        sheetConnection.spreadsheetId,
        settings
      );
      const diff = computeSyncDiff(currentSnapshot(), remote);
      setPendingDiff(diff);
      showToast('info', 'Perbandingan App vs Google Sheets selesai.');
    } catch (err) {
      handleApiError(err, 'Gagal membaca selisih Google Sheets.');
    } finally {
      setIsSyncing(false);
    }
  };

  const handleTwoWayMerge = () => {
    const activeToken = getAccessToken();
    if (!activeToken || !sheetConnection) {
      setActiveNav('gsheet');
      return;
    }
    openConfirm({
      title: 'Jalankan Sinkronisasi 2 Arah?',
      description: `Aplikasi akan membaca perubahan dari "${sheetConnection.title}", menggabungkannya dengan data lokal berdasarkan waktu edit terbaru, lalu mengirim hasil gabungan kembali ke Google Sheets.`,
      confirmLabel: 'Sinkron 2 Arah',
      onConfirm: () =>
        runConfirmed(async () => {
          setIsSyncing(true);
          try {
            const remote = await pullAllDataFromSheet(
              activeToken,
              sheetConnection.spreadsheetId,
              settings
            );
            const merged = mergeTwoWayData(currentSnapshot(), remote, true);
            const totalRows = await pushAllDataToSheet(
              activeToken,
              sheetConnection.spreadsheetId,
              merged
            );
            setEmployees(merged.employees);
            setAttendance(merged.attendance);
            setMapLocations(merged.mapLocations);
            setBarcodeLogs(merged.barcodeLogs);
            setLeaves(merged.leaves);
            setShifts(merged.shifts);
            setPayslips(merged.payslips);
            setSettings(merged.settings);
            setPendingDiff(null);
            setSheetConnection((prev) =>
              prev
                ? {
                    ...prev,
                    lastSyncedAt: new Date().toISOString(),
                    lastSyncDirection: 'two-way',
                  }
                : null
            );
            addSyncLog(
              'two-way',
              `Sinkron 2 arah selesai dengan "${sheetConnection.title}"`,
              totalRows
            );
            showToast('ok', 'Sinkronisasi 2 arah berhasil! App dan Google Sheets kini sama.');
          } catch (err) {
            handleApiError(err, 'Gagal menjalankan sinkronisasi 2 arah.');
          } finally {
            setIsSyncing(false);
          }
        }),
    });
  };

  // === Attendance Actions ===
  const handleClockIn = async (payload: {
    employee: { nik: string; name: string; email: string; division: string };
    method: AttendanceMethod;
    locationLabel: string;
    lat: number | null;
    lng: number | null;
    distanceMeters: number | null;
    inGeofence: boolean;
    barcodeVerified: boolean;
    note: string;
  }) => {
    if (
      effectiveRole !== 'admin' &&
      payload.employee.email.trim().toLowerCase() !== userEmail
    ) {
      showToast('err', 'Akses ditolak: Karyawan hanya dapat melakukan absen untuk akun sendiri.');
      return;
    }
    const now = new Date();
    const date = todayISO(now);
    const clockIn = formatTimeWIB(now);
    const empMatch = employees.find(
      (e) =>
        (e.nik && e.nik === payload.employee.nik) ||
        (e.email && payload.employee.email && e.email.toLowerCase() === payload.employee.email.toLowerCase())
    );
    const empShiftLabel = (empMatch?.shift || '').trim().toLowerCase();
    const matchedShift = shifts.find(
      (s) =>
        `${s.clockIn} - ${s.clockOut}`.toLowerCase() === empShiftLabel ||
        s.name.toLowerCase() === empShiftLabel ||
        s.code.toLowerCase() === empShiftLabel ||
        (empShiftLabel && empShiftLabel.startsWith(s.clockIn))
    );
    const status = computeLateStatus(
      clockIn,
      matchedShift?.clockIn || settings.shiftStart,
      matchedShift?.lateToleranceMinutes ?? settings.lateToleranceMinutes
    );
    const record: AttendanceRecord = {
      id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      nik: payload.employee.nik,
      employeeName: payload.employee.name,
      email: payload.employee.email,
      division: payload.employee.division,
      date,
      clockIn,
      clockOut: '',
      method: payload.method,
      status,
      locationLabel: payload.locationLabel,
      lat: payload.lat,
      lng: payload.lng,
      distanceMeters: payload.distanceMeters,
      inGeofence: payload.inGeofence,
      barcodeVerified: payload.barcodeVerified,
      note: payload.note,
      updatedAt: now.toISOString(),
      source: 'app',
    };

    setAttendance((prev) => [record, ...prev]);

    const activeToken = getAccessToken();
    if (!sheetConnection) {
      showToast(
        'err',
        `Absen masuk ${record.employeeName} hanya tersimpan lokal — belum terhubung ke Google Sheets. Hubungkan spreadsheet di menu Google Sheets.`
      );
      return;
    }
    if (!activeToken) {
      showToast(
        'err',
        'Sesi Google berakhir. Absen masuk belum masuk ke Google Sheets — silakan keluar lalu masuk Google lagi.'
      );
      return;
    }
    isWritingRef.current = true;
    lastLocalWriteAtRef.current = Date.now();
    try {
      await appendAttendanceRowToSheet(activeToken, sheetConnection.spreadsheetId, record);
      lastLocalWriteAtRef.current = Date.now();
      setSheetConnection((prev) =>
        prev
          ? { ...prev, lastSyncedAt: new Date().toISOString(), lastSyncDirection: 'push' }
          : null
      );
      addSyncLog('push', `Absen masuk ${record.employeeName} ditambahkan ke GSheet`, 1);
      showToast(
        'ok',
        `Absen masuk ${record.employeeName} berhasil (${status}) & tersimpan di Google Sheets.`
      );
    } catch (err) {
      handleApiError(err, 'Absen tersimpan lokal, tetapi gagal mengirim ke Google Sheets.');
    } finally {
      isWritingRef.current = false;
    }
  };

  const handleClockOut = async (recordId: string, note: string) => {
    const targetRecord = attendance.find((r) => r.id === recordId);
    if (!targetRecord) return;
    if (
      effectiveRole !== 'admin' &&
      (targetRecord.email || '').trim().toLowerCase() !== userEmail
    ) {
      showToast('err', 'Akses ditolak: Karyawan hanya dapat absen pulang untuk akun sendiri.');
      return;
    }
    const now = new Date();
    const clockOut = formatTimeWIB(now);
    const updatedRecord: AttendanceRecord = {
      ...targetRecord,
      clockOut,
      note: note ? (targetRecord.note ? `${targetRecord.note} | ${note}` : note) : targetRecord.note,
      updatedAt: now.toISOString(),
      source: 'app',
    };
    const updatedList = attendance.map((r) => (r.id === recordId ? updatedRecord : r));
    setAttendance(updatedList);

    const activeToken = getAccessToken();
    if (!sheetConnection) {
      showToast(
        'err',
        `Absen pulang ${clockOut} WIB hanya tersimpan lokal — belum terhubung ke Google Sheets. Hubungkan spreadsheet di menu Google Sheets.`
      );
      return;
    }
    if (!activeToken) {
      showToast(
        'err',
        'Sesi Google berakhir. Absen pulang belum masuk ke Google Sheets — silakan keluar lalu masuk Google lagi.'
      );
      return;
    }
    isWritingRef.current = true;
    lastLocalWriteAtRef.current = Date.now();
    try {
      await updateAttendanceRowInSheet(activeToken, sheetConnection.spreadsheetId, updatedRecord);
      lastLocalWriteAtRef.current = Date.now();
      setSheetConnection((prev) =>
        prev
          ? { ...prev, lastSyncedAt: new Date().toISOString(), lastSyncDirection: 'push' }
          : null
      );
      addSyncLog('push', `Jam pulang ${updatedRecord.employeeName} diperbarui di GSheet`, 1);
      showToast('ok', `Absen pulang tercatat pukul ${clockOut} WIB & tersimpan di Google Sheets.`);
    } catch (err) {
      handleApiError(err, 'Absen pulang tersimpan lokal, tetapi gagal sinkron ke Google Sheets.');
    } finally {
      isWritingRef.current = false;
    }
  };

  // === Barcode Actions ===
  const handleLogBarcodeEvent = (log: BarcodeLog) => {
    setBarcodeLogs((prev) => [log, ...prev]);
    const activeToken = getAccessToken();
    if (sheetConnection && activeToken) {
      appendBarcodeRowToSheet(activeToken, sheetConnection.spreadsheetId, log).catch(() => {});
    }
  };

  const handleBarcodeClockAction = async (payload: {
    employee: Employee;
    barcodeCode: string;
    scannerLabel: string;
    branchName: string;
    branchCode: string;
    lat: number;
    lng: number;
    distanceMeters: number;
    radiusMeters: number;
    inGeofence: boolean;
    direction: 'in' | 'out';
    gpsAccuracy?: number;
    securitySummary?: string;
  }) => {
    const emp = payload.employee;
    const now = new Date();
    const today = todayISO(now);
    const log: BarcodeLog = {
      id: `bc-${Date.now()}`,
      nik: emp.nik,
      employeeName: emp.name,
      email: emp.email,
      action: payload.direction === 'in' ? 'Scan Masuk' : 'Scan Pulang',
      scannerLabel: `${payload.scannerLabel} · ${payload.branchName}`,
      barcodeCode: payload.barcodeCode,
      status: 'Terverifikasi',
      timestamp: now.toISOString(),
    };
    setBarcodeLogs((prev) => [log, ...prev]);

    const activeToken = getAccessToken();
    if (sheetConnection && activeToken) {
      appendBarcodeRowToSheet(activeToken, sheetConnection.spreadsheetId, log).catch((err) => {
        console.error('Gagal kirim log barcode ke Google Sheets:', err);
        addSyncLog('push', `Gagal mengirim log barcode ${emp.name} ke GSheet`, 0);
      });
    }

    const auditSuffix = payload.securitySummary
      ? ` · ${payload.securitySummary}`
      : payload.gpsAccuracy
      ? ` · GPS ±${Math.round(payload.gpsAccuracy)}m`
      : '';

    if (payload.direction === 'in') {
      await handleClockIn({
        employee: {
          nik: emp.nik,
          name: emp.name,
          email: emp.email,
          division: emp.division,
        },
        method: 'barcode',
        locationLabel: payload.branchName || 'Scanner Barcode',
        lat: payload.lat,
        lng: payload.lng,
        distanceMeters: payload.distanceMeters,
        inGeofence: payload.inGeofence,
        barcodeVerified: true,
        note: `Barcode [${payload.branchCode}] ${payload.barcodeCode} · ${payload.distanceMeters}m/${payload.radiusMeters}m${auditSuffix}`,
      });
    } else {
      const existingToday = attendance.find(
        (r) =>
          r.date === today &&
          (r.nik === emp.nik ||
            (r.email && emp.email && r.email.toLowerCase() === emp.email.toLowerCase()))
      );
      if (existingToday) {
        await handleClockOut(
          existingToday.id,
          `Barcode Pulang [${payload.branchCode}] (${payload.barcodeCode} · ${payload.distanceMeters}m/${payload.radiusMeters}m${auditSuffix})`
        );
      } else {
        throw new Error(`Belum ada catatan absen masuk hari ini untuk ${emp.name}.`);
      }
    }
  };

  // === Admin-Only Employee CRUD ===
  const handleSaveEmployee = (emp: Employee) => {
    if (realRole !== 'admin' || effectiveRole !== 'admin') {
      showToast('err', 'Akses ditolak: hanya Admin yang dapat mengubah data karyawan.');
      return;
    }
    const exists = employees.some((e) => e.id === emp.id);
    const nextEmps = exists
      ? employees.map((e) => (e.id === emp.id ? emp : e))
      : [emp, ...employees];

    const runSave = async () => {
      setEmployees(nextEmps);
      try {
        const synced = await pushSnapshotIfConnected(
          { ...currentSnapshot(), employees: nextEmps },
          `${exists ? 'Edit' : 'Tambah'} karyawan ${emp.name}`
        );
        if (synced) {
          showToast('ok', `Data ${emp.name} berhasil disimpan & tersinkron ke Google Sheets.`);
        } else {
          showToast('err', `Data ${emp.name} hanya tersimpan lokal — Google Sheets belum terhubung / sesi habis.`);
        }
      } catch (err) {
        handleApiError(err, 'Tersimpan lokal, gagal menyinkronkan ke Google Sheets.');
      }
    };

    if (sheetConnection) {
      openConfirm({
        title: exists ? `Perbarui Data ${emp.name}?` : `Tambahkan ${emp.name} ke Google Sheets?`,
        description: `Perubahan akan disimpan di aplikasi dan dikirim ke tab Karyawan pada "${sheetConnection.title}".`,
        confirmLabel: 'Simpan & Sinkron',
        onConfirm: () => runConfirmed(runSave),
      });
    } else {
      runSave();
    }
  };

  const handleDeleteEmployee = (emp: Employee) => {
    if (realRole !== 'admin' || effectiveRole !== 'admin') {
      showToast('err', 'Akses ditolak: hanya Admin yang dapat menghapus data karyawan.');
      return;
    }
    openConfirm({
      title: `Hapus Karyawan ${emp.name}?`,
      description: `Data ${emp.nik} — ${emp.name} akan dihapus dari direktori${
        sheetConnection ? ` dan tab Karyawan pada "${sheetConnection.title}"` : ''
      }.`,
      confirmLabel: 'Hapus',
      destructive: true,
      onConfirm: () =>
        runConfirmed(async () => {
          const nextEmps = employees.filter((e) => e.id !== emp.id);
          setEmployees(nextEmps);
          try {
            await pushSnapshotIfConnected(
              { ...currentSnapshot(), employees: nextEmps },
              `Hapus karyawan ${emp.nik}`
            );
            showToast('info', `${emp.name} telah dihapus.`);
          } catch (err) {
            handleApiError(err, 'Gagal menghapus di Google Sheets.');
          }
        }),
    });
  };

  const handleLoad100Template = () => {
    if (realRole !== 'admin' || effectiveRole !== 'admin') {
      showToast('err', 'Akses ditolak: hanya Admin yang dapat membuat template karyawan.');
      return;
    }
    openConfirm({
      title: 'Buat Template 100 Karyawan + 3 Admin?',
      description: `Aplikasi akan mengisi direktori dengan 3 Admin (termasuk ${userEmail}) dan 100 data karyawan contoh siap edit di aplikasi maupun di Google Sheets.`,
      details: [
        '3 akun Admin (Kuota penuh 3/3)',
        '100 data Karyawan lintas 6 divisi operasional',
        sheetConnection
          ? `Akan disinkronkan langsung ke tab Karyawan pada "${sheetConnection.title}"`
          : 'Dapat langsung dikirim ke Google Sheet saat dihubungkan',
      ],
      confirmLabel: 'Buat Template',
      onConfirm: () =>
        runConfirmed(async () => {
          const template = generate100EmployeeTemplate(userEmail || PRIMARY_OWNER_EMAIL, userDisplayName);
          setEmployees(template);
          try {
            await pushSnapshotIfConnected(
              { ...currentSnapshot(), employees: template },
              'Membuat template 100 karyawan + 3 admin'
            );
            showToast('ok', 'Template 100 Karyawan + 3 Admin berhasil dibuat.');
          } catch (err) {
            handleApiError(err, 'Template dibuat lokal, gagal mendorong ke Google Sheets.');
          }
        }),
    });
  };

  // === Admin-Only Attendance CRUD ===
  const handleSaveAttendance = (rec: AttendanceRecord) => {
    if (realRole !== 'admin' || effectiveRole !== 'admin') {
      showToast('err', 'Akses ditolak: hanya Admin yang dapat mengoreksi absensi.');
      return;
    }
    openConfirm({
      title: `Simpan Koreksi Absensi ${rec.employeeName}?`,
      description: `Ubah status menjadi ${rec.status} (${rec.clockIn} – ${rec.clockOut || '--:--'}) untuk tanggal ${rec.date}.`,
      confirmLabel: 'Simpan Koreksi',
      onConfirm: () =>
        runConfirmed(async () => {
          const next = attendance.map((a) => (a.id === rec.id ? rec : a));
          setAttendance(next);
          try {
            await pushSnapshotIfConnected(
              { ...currentSnapshot(), attendance: next },
              `Koreksi absensi ${rec.employeeName} (${rec.date})`
            );
            showToast('ok', 'Koreksi absensi berhasil disimpan.');
          } catch (err) {
            handleApiError(err, 'Gagal memperbarui Google Sheets.');
          }
        }),
    });
  };

  const handleDeleteAttendance = (rec: AttendanceRecord) => {
    if (realRole !== 'admin' || effectiveRole !== 'admin') {
      showToast('err', 'Akses ditolak: hanya Admin yang dapat menghapus absensi.');
      return;
    }
    openConfirm({
      title: `Hapus Catatan Absensi ${rec.employeeName}?`,
      description: `Catatan tanggal ${rec.date} (${rec.clockIn}) akan dihapus permanen.`,
      confirmLabel: 'Hapus Catatan',
      destructive: true,
      onConfirm: () =>
        runConfirmed(async () => {
          const next = attendance.filter((a) => a.id !== rec.id);
          setAttendance(next);
          try {
            await pushSnapshotIfConnected(
              { ...currentSnapshot(), attendance: next },
              `Hapus absensi ${rec.employeeName} (${rec.date})`
            );
            showToast('info', 'Catatan absensi telah dihapus.');
          } catch (err) {
            handleApiError(err, 'Gagal menghapus di Google Sheets.');
          }
        }),
    });
  };

  // === Admin-Only Map Locations / Branch Offices CRUD ===
  const handleSaveLocation = (loc: MapLocation) => {
    if (realRole !== 'admin' || effectiveRole !== 'admin') {
      showToast('err', 'Akses ditolak: hanya Admin yang dapat mengubah titik lokasi kantor.');
      return;
    }
    const existing = mapLocations.find((l) => l.id === loc.id);
    const exists = Boolean(existing);
    const next = exists
      ? mapLocations.map((l) => (l.id === loc.id ? loc : l))
      : [...mapLocations, loc];

    const renamedFrom =
      existing && existing.name.trim().toLowerCase() !== loc.name.trim().toLowerCase()
        ? existing.name.trim().toLowerCase()
        : null;

    const nextEmployees = renamedFrom
      ? employees.map((e) =>
          (e.branch || '').trim().toLowerCase() === renamedFrom
            ? { ...e, branch: loc.name, updatedAt: new Date().toISOString(), updatedBy: userEmail }
            : e
        )
      : employees;

    const nextShifts = renamedFrom
      ? shifts.map((s) =>
          (s.branch || '').trim().toLowerCase() === renamedFrom
            ? { ...s, branch: loc.name, updatedAt: new Date().toISOString() }
            : s
        )
      : shifts;

    setMapLocations(next);
    if (renamedFrom) {
      setEmployees(nextEmployees);
      setShifts(nextShifts);
    }
    void (async () => {
      try {
        const synced = await pushSnapshotIfConnected(
          { ...currentSnapshot(), mapLocations: next, employees: nextEmployees, shifts: nextShifts },
          `${exists ? 'Edit' : 'Tambah'} kantor cabang ${loc.name}`
        );
        if (synced) {
          showToast('ok', `Kantor cabang "${loc.name}" disimpan & tersinkron ke Google Sheets.`);
        } else {
          showToast('err', `Kantor cabang "${loc.name}" hanya tersimpan lokal — Google Sheets belum terhubung / sesi habis.`);
        }
      } catch (err) {
        handleApiError(err, 'Tersimpan lokal, gagal sinkron GSheet.');
      }
    })();
  };

  const handleDeleteLocation = (loc: MapLocation) => {
    if (realRole !== 'admin' || effectiveRole !== 'admin') {
      showToast('err', 'Akses ditolak: hanya Admin yang dapat menghapus titik lokasi kantor.');
      return;
    }
    openConfirm({
      title: `Hapus Kantor Cabang "${loc.name}"?`,
      description:
        'Titik geofence ini dihapus dari Lokasi_Map dan nama cabang terkait pada Karyawan/Jadwal Shift ikut dikosongkan.',
      confirmLabel: 'Hapus Cabang',
      destructive: true,
      onConfirm: () =>
        runConfirmed(async () => {
          const targetKey = loc.name.trim().toLowerCase();
          const next = mapLocations.filter((l) => l.id !== loc.id);
          const nextEmployees = employees.map((e) =>
            (e.branch || '').trim().toLowerCase() === targetKey
              ? { ...e, branch: '', updatedAt: new Date().toISOString(), updatedBy: userEmail }
              : e
          );
          const nextShifts = shifts.map((s) =>
            (s.branch || '').trim().toLowerCase() === targetKey
              ? { ...s, branch: '', updatedAt: new Date().toISOString() }
              : s
          );
          setMapLocations(next);
          setEmployees(nextEmployees);
          setShifts(nextShifts);
          await pushSnapshotIfConnected(
            {
              ...currentSnapshot(),
              mapLocations: next,
              employees: nextEmployees,
              shifts: nextShifts,
            },
            `Hapus kantor cabang ${loc.name}`
          ).catch((err) => handleApiError(err, 'Gagal menghapus lokasi di Google Sheets.'));
          showToast('info', `Kantor cabang "${loc.name}" dihapus.`);
        }),
    });
  };

  const handleClearAllLocations = () => {
    if (realRole !== 'admin' || effectiveRole !== 'admin') {
      showToast('err', 'Akses ditolak: hanya Admin yang dapat menghapus semua lokasi kantor.');
      return;
    }
    const removedNames = new Set(mapLocations.map((l) => l.name.trim().toLowerCase()));
    openConfirm({
      title: `Hapus Semua ${mapLocations.length} Kantor Cabang & Geo Tag?`,
      description:
        'Semua titik lokasi di tab Lokasi_Map akan dikosongkan dan nama cabang yang terhapus pada data Karyawan/Jadwal Shift juga akan dikosongkan agar hanya Admin yang menambahkan kembali.',
      confirmLabel: 'Hapus Semua',
      destructive: true,
      onConfirm: () =>
        runConfirmed(async () => {
          const nextEmployees = employees.map((e) =>
            e.branch && removedNames.has(e.branch.trim().toLowerCase())
              ? { ...e, branch: '', updatedAt: new Date().toISOString(), updatedBy: userEmail }
              : e
          );
          const nextShifts = shifts.map((s) =>
            s.branch && removedNames.has(s.branch.trim().toLowerCase())
              ? { ...s, branch: '', updatedAt: new Date().toISOString() }
              : s
          );
          setMapLocations([]);
          setEmployees(nextEmployees);
          setShifts(nextShifts);
          await pushSnapshotIfConnected(
            {
              ...currentSnapshot(),
              mapLocations: [],
              employees: nextEmployees,
              shifts: nextShifts,
            },
            'Mengosongkan semua lokasi kantor cabang & geo tag'
          ).catch((err) => handleApiError(err, 'Gagal mengosongkan Lokasi_Map di Google Sheets.'));
          showToast('ok', 'Semua lokasi kantor cabang dan geo tag berhasil dikosongkan.');
        }),
    });
  };

  // === Leave / Cuti Actions ===
  const handleCreateLeave = async (leave: LeaveRequest) => {
    const safeLeave: LeaveRequest =
      effectiveRole !== 'admin'
        ? {
            ...leave,
            email: userEmail,
            status: 'Menunggu',
            adminNote: '',
            approvedBy: '',
          }
        : leave;
    const nextLeaves = [safeLeave, ...leaves];
    setLeaves(nextLeaves);
    const activeToken = getAccessToken();
    if (sheetConnection && activeToken) {
      try {
        await appendLeaveRowToSheet(activeToken, sheetConnection.spreadsheetId, safeLeave);
        setSheetConnection((prev) =>
          prev
            ? { ...prev, lastSyncedAt: new Date().toISOString(), lastSyncDirection: 'push' }
            : null
        );
        addSyncLog('push', `Pengajuan ${leave.type} ${leave.employeeName} dikirim ke Cuti_Izin`, 1);
      } catch (err) {
        handleApiError(err, 'Pengajuan tersimpan lokal, gagal mengirim ke Google Sheets.');
      }
    }
    showToast('ok', `Pengajuan ${leave.type} berhasil dikirim.`);
  };

  const handleUpdateLeave = (leave: LeaveRequest) => {
    if (realRole !== 'admin' || effectiveRole !== 'admin') {
      showToast('err', 'Akses ditolak: hanya Admin yang dapat memproses/mengubah pengajuan cuti.');
      return;
    }
    const nextLeaves = leaves.map((l) => (l.id === leave.id ? leave : l));
    const applyUpdate = async () => {
      setLeaves(nextLeaves);
      try {
        await pushSnapshotIfConnected(
          { ...currentSnapshot(), leaves: nextLeaves },
          `Perbarui pengajuan ${leave.type} ${leave.employeeName} (${leave.status})`
        );
        showToast('ok', `Pengajuan ${leave.employeeName} diperbarui (${leave.status}).`);
      } catch (err) {
        handleApiError(err, 'Tersimpan lokal, gagal menyinkronkan ke Google Sheets.');
      }
    };

    if (sheetConnection) {
      openConfirm({
        title: `Perbarui Pengajuan ${leave.employeeName}?`,
        description: `Status ${leave.type} tanggal ${leave.startDate} akan disimpan sebagai "${leave.status}" dan dikirim ke tab Cuti_Izin.`,
        confirmLabel: 'Simpan & Sinkron',
        onConfirm: () => runConfirmed(applyUpdate),
      });
    } else {
      applyUpdate();
    }
  };

  const handleDeleteLeave = (leave: LeaveRequest) => {
    if (realRole !== 'admin' || effectiveRole !== 'admin') {
      showToast('err', 'Akses ditolak: hanya Admin yang dapat menghapus pengajuan cuti.');
      return;
    }
    openConfirm({
      title: `Hapus Pengajuan ${leave.employeeName}?`,
      description: `Pengajuan ${leave.type} tanggal ${leave.startDate} akan dihapus permanen${
        sheetConnection ? ` dari tab Cuti_Izin pada "${sheetConnection.title}"` : ''
      }.`,
      confirmLabel: 'Hapus',
      destructive: true,
      onConfirm: () =>
        runConfirmed(async () => {
          const nextLeaves = leaves.filter((l) => l.id !== leave.id);
          setLeaves(nextLeaves);
          try {
            await pushSnapshotIfConnected(
              { ...currentSnapshot(), leaves: nextLeaves },
              `Hapus pengajuan ${leave.type} ${leave.employeeName}`
            );
            showToast('info', 'Pengajuan telah dihapus.');
          } catch (err) {
            handleApiError(err, 'Gagal menghapus pengajuan di Google Sheets.');
          }
        }),
    });
  };

  // === Admin-Only Settings ===
  const handleSaveSettings = (next: OfficeSettings) => {
    if (realRole !== 'admin' || effectiveRole !== 'admin') {
      showToast('err', 'Akses ditolak: hanya Admin yang dapat mengubah pengaturan sistem.');
      return;
    }
    openConfirm({
      title: 'Simpan Pengaturan Sistem?',
      description:
        'Perubahan jam shift, toleransi terlambat, radius geofence, dan daftar 3 email Admin akan langsung berlaku.',
      confirmLabel: 'Simpan Pengaturan',
      onConfirm: () =>
        runConfirmed(async () => {
          setSettings(next);
          await pushSnapshotIfConnected(
            { ...currentSnapshot(), settings: next },
            'Memperbarui pengaturan sistem'
          ).catch((err) => handleApiError(err, 'Gagal menyimpan pengaturan ke Google Sheets.'));
          showToast('ok', 'Pengaturan sistem berhasil diperbarui.');
        }),
    });
  };

  // Notifications computed from real app state (strictly scoped by role)
  const alerts = useMemo(() => {
    const list: { id: string; title: string; desc: string }[] = [];
    const today = todayISO();
    if (effectiveRole === 'admin') {
      if (!sheetConnection) {
        list.push({
          id: 'no-sheet',
          title: 'Google Sheets belum terhubung',
          desc: 'Buka menu Google Sheets untuk membuat atau menghubungkan spreadsheet 2 arah.',
        });
      }
      const outRadius = attendance.filter((a) => a.date === today && !a.inGeofence).length;
      if (outRadius > 0) {
        list.push({
          id: 'out-radius',
          title: `${outRadius} absen di luar radius geofence`,
          desc: 'Periksa koordinat pada menu Map Tagging atau Laporan.',
        });
      }
      const lateCount = attendance.filter((a) => a.date === today && a.status === 'Terlambat').length;
      if (lateCount > 0) {
        list.push({
          id: 'late-today',
          title: `${lateCount} karyawan terlambat hari ini`,
          desc: 'Lihat rincian jam masuk pada menu Laporan.',
        });
      }
      const pendingLeaves = leaves.filter((l) => l.status === 'Menunggu').length;
      if (pendingLeaves > 0) {
        list.push({
          id: 'pending-leaves',
          title: `${pendingLeaves} pengajuan cuti/izin menunggu`,
          desc: 'Buka menu Cuti & Izin untuk menyetujui atau menolak pengajuan.',
        });
      }
    } else if (userEmail) {
      const ownProcessed = leaves.filter(
        (l) => l.email.toLowerCase() === userEmail && (l.status === 'Disetujui' || l.status === 'Ditolak')
      );
      if (ownProcessed.length > 0) {
        const latest = ownProcessed[0];
        list.push({
          id: `own-leave-${latest.id}`,
          title: `Pengajuan ${latest.type}: ${latest.status}`,
          desc: `Tanggal ${latest.startDate}. Buka menu Cuti untuk melihat detail.`,
        });
      }
      const ownSlips = payslips.filter(
        (p) => p.status === 'Terkirim' && p.email && p.email.toLowerCase() === userEmail
      );
      if (ownSlips.length > 0) {
        list.push({
          id: `own-slip-${ownSlips[0].id}`,
          title: `Slip Gaji ${ownSlips[0].period} tersedia`,
          desc: 'Buka menu Slip Gaji untuk melihat atau mengunduh slip resmi Anda.',
        });
      }
    }
    return list;
  }, [sheetConnection, attendance, leaves, payslips, effectiveRole, userEmail]);

  const todayUserRecord = useMemo(() => {
    const today = todayISO();
    return (
      attendance.find(
        (r) =>
          r.date === today &&
          r.email &&
          r.email.toLowerCase() === userEmail
      ) || null
    );
  }, [attendance, userEmail]);

  const quickSearchMatches = useMemo(() => {
    const q = quickSearch.trim().toLowerCase();
    if (!q) return [];
    const navMatches = visibleNavItems
      .filter((n) => n.label.toLowerCase().includes(q))
      .map((n) => ({
        key: `nav-${n.id}`,
        label: n.label,
        sub: 'Menu navigasi',
        go: () => {
          setActiveNav(n.id);
          setQuickSearchOpen(false);
          setQuickSearch('');
        },
      }));
    const empMatches =
      effectiveRole === 'admin'
        ? employees
            .filter((e) => e.name.toLowerCase().includes(q) || e.nik.toLowerCase().includes(q))
            .slice(0, 5)
            .map((e) => ({
              key: `emp-${e.id}`,
              label: `${e.nik} — ${e.name}`,
              sub: `${e.division} · ${e.role}`,
              go: () => {
                setActiveNav('karyawan');
                setQuickSearchOpen(false);
                setQuickSearch('');
              },
            }))
        : [];
    return [...navMatches, ...empMatches];
  }, [quickSearch, employees, visibleNavItems, effectiveRole]);

  if (isCheckingAuth) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#060605] text-[#F8F6F0]">
        <SikabimaLogo size={68} showText />
        <p className="mt-4 text-xs text-[#A9A18E]">Memeriksa sesi akun...</p>
      </div>
    );
  }

  if (needsAuth) {
    return (
      <SignedOutScreen
        selectedPortal={selectedPortal}
        onSelectPortal={handleSelectPortalLogin}
        onSignIn={handleLogin}
        isSigningIn={isLoggingIn}
        notice={authNotice}
      />
    );
  }

  const scrollNavBy = (delta: number) => {
    const el = navScrollRef.current;
    if (!el) return;
    el.scrollBy({ top: delta, behavior: 'smooth' });
  };

  const sidebarContent = (
    <div className="relative flex h-full max-h-[100dvh] flex-col overflow-hidden bg-[#0A0907]">
      {/* Decorative bottom gold wave accent matching SIKABIMA reference */}
      <div
        className="pointer-events-none absolute -bottom-16 -left-10 h-56 w-56 rounded-full opacity-25"
        style={{
          background:
            'radial-gradient(circle, rgba(245,208,97,0.45) 0%, rgba(184,140,30,0.18) 45%, transparent 72%)',
        }}
      />

      {/* Brand Block (pinned top) */}
      <div className="relative z-10 shrink-0 border-b border-[#D4AF37]/25 px-5 pt-5 pb-4 text-center">
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          aria-label="Tutup menu navigasi"
          className="absolute right-3 top-3 rounded-lg border border-[#D4AF37]/30 p-1.5 text-[#F5D87D] hover:bg-white/5 lg:hidden"
        >
          <X className="h-4 w-4" />
        </button>
        <SikabimaLogo size={56} showText />
        <p className="mt-1 text-[11px] font-medium leading-snug tracking-wide text-[#F0E9D4]">
          {settings.companyName}
        </p>
      </div>

      {/* 2-Option Main Portal Selector: Admin & Karyawan (pinned top) */}
      <div className="relative z-10 shrink-0 px-3 pt-3 pb-2">
          <p className="mb-1.5 px-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#A9A18E]">
            Pilih Menu
          </p>
          <div
            className="grid grid-cols-2 gap-1.5 rounded-xl border border-[#D4AF37]/30 bg-[#14110B] p-1"
            role="tablist"
            aria-label="Pilih Menu Admin atau Karyawan"
          >
            <button
              type="button"
              role="tab"
              aria-selected={effectiveRole === 'admin'}
              onClick={() => handleSwitchPortal('admin')}
              disabled={realRole !== 'admin'}
              title={
                realRole === 'admin'
                  ? 'Buka Menu Admin (lengkap dengan perubahan)'
                  : 'Khusus akun Admin terdaftar'
              }
              className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-semibold transition-all whitespace-nowrap ${
                effectiveRole === 'admin'
                  ? 'gold-btn text-[#0A0907]'
                  : realRole === 'admin'
                  ? 'text-[#CBC3B0] hover:bg-[#1F1A10] hover:text-[#F5D87D]'
                  : 'cursor-not-allowed text-[#6C6555]'
              }`}
            >
              {realRole === 'admin' ? (
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
              ) : (
                <Lock className="h-3 w-3 shrink-0" />
              )}
              <span>Admin</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={effectiveRole === 'karyawan'}
              onClick={() => handleSwitchPortal('karyawan')}
              className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-semibold transition-all whitespace-nowrap ${
                effectiveRole === 'karyawan'
                  ? 'gold-btn text-[#0A0907]'
                  : 'text-[#CBC3B0] hover:bg-[#1F1A10] hover:text-[#F5D87D]'
              }`}
            >
              <UserCheck className="h-3.5 w-3.5 shrink-0" />
              <span>Karyawan</span>
            </button>
          </div>
          <p className="mt-1.5 px-1 text-[10px] text-[#9C9482]">
            {effectiveRole === 'admin'
              ? 'Akses lengkap Admin & perubahan'
              : 'Absen, Cuti & Slip Gaji (lihat)'}
          </p>
      </div>

      {/* Scrollable Navigation Links (works cleanly on mobile touch & short screens) */}
      <div className="relative z-10 flex min-h-0 flex-1 flex-col border-t border-[#D4AF37]/15">
        {navCanScrollUp && (
          <button
            type="button"
            onClick={() => scrollNavBy(-180)}
            aria-label="Gulir menu ke atas"
            className="flex shrink-0 items-center justify-center gap-1 border-b border-[#D4AF37]/15 bg-[#12100c]/95 py-1.5 text-[10px] font-semibold text-[#F5D87D] hover:bg-[#1E1910]"
          >
            <ChevronUp className="h-3.5 w-3.5" />
            <span>Menu atas</span>
          </button>
        )}

        <nav
          ref={navScrollRef}
          onScroll={updateNavScrollIndicators}
          className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto overscroll-contain touch-pan-y px-3 py-2.5"
          aria-label="Navigasi utama"
        >
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const active = activeNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveNav(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`flex shrink-0 items-center gap-3 rounded-xl px-4 py-2.5 text-left text-sm transition-all whitespace-nowrap ${
                  active
                    ? 'gold-btn font-bold text-[#0A0907]'
                    : 'font-medium text-[#E5DEC9] hover:bg-[#1A160E] hover:text-[#F5D87D]'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {navCanScrollDown && (
          <button
            type="button"
            onClick={() => scrollNavBy(180)}
            aria-label="Gulir menu ke bawah"
            className="flex shrink-0 items-center justify-center gap-1 border-t border-[#D4AF37]/20 bg-[#12100c]/95 py-1.5 text-[10px] font-semibold text-[#F5D87D] hover:bg-[#1E1910]"
          >
            <ChevronDown className="h-3.5 w-3.5" />
            <span>Scroll menu lain</span>
          </button>
        )}
      </div>

      {/* Bottom Keluar button (pinned bottom) */}
      <div className="relative z-10 shrink-0 border-t border-[#D4AF37]/20 p-3">
        <button
          type="button"
          onClick={handleLogout}
          className="flex w-full items-center gap-3 rounded-xl px-4 py-2.5 text-sm font-medium text-[#E5DEC9] transition-colors hover:bg-red-500/10 hover:text-red-300 whitespace-nowrap"
        >
          <LogOut className="h-4 w-4 shrink-0 text-[#D4AF37]" />
          <span>Keluar</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="sikabima-bg flex min-h-screen w-full text-[#F8F6F0]">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-[#D4AF37]/30 lg:sticky lg:top-0 lg:block lg:h-[100dvh]">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/75 backdrop-blur-sm"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 h-[100dvh] w-72 max-w-[85vw] border-r border-[#D4AF37]/35 shadow-2xl">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Header Bar matching reference screenshot */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-[#D4AF37]/30 bg-[#0A0907]/95 px-4 py-3.5 backdrop-blur-md sm:px-7">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Buka menu navigasi"
              className="rounded-lg border border-[#D4AF37]/30 p-2 text-[#F5D87D] lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex min-w-0 flex-1 items-center gap-4">
              <span className="font-display text-base font-bold tracking-[0.12em] gold-text-gradient whitespace-nowrap shrink-0 sm:text-lg">
                SIKABIMA · ABSENSI
              </span>
              <div className="hidden h-[1px] flex-1 max-w-md bg-gradient-to-r from-[#D4AF37]/60 to-transparent sm:block" />
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {/* Quick 2-menu switch on desktop/tablet header */}
            <div
              className="hidden items-center gap-1 rounded-full border border-[#D4AF37]/35 bg-[#14120E] p-1 md:inline-flex"
              role="tablist"
              aria-label="Ganti Menu Admin atau Karyawan"
            >
              <button
                type="button"
                role="tab"
                aria-selected={effectiveRole === 'admin'}
                onClick={() => handleSwitchPortal('admin')}
                disabled={realRole !== 'admin'}
                className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition-all whitespace-nowrap ${
                  effectiveRole === 'admin'
                    ? 'gold-btn text-[#0A0907]'
                    : realRole === 'admin'
                    ? 'text-[#CBC3B0] hover:text-[#F5D87D]'
                    : 'cursor-not-allowed text-[#6C6555]'
                }`}
              >
                {realRole === 'admin' ? (
                  <ShieldCheck className="h-3.5 w-3.5" />
                ) : (
                  <Lock className="h-3 w-3" />
                )}
                <span>Admin</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={effectiveRole === 'karyawan'}
                onClick={() => handleSwitchPortal('karyawan')}
                className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition-all whitespace-nowrap ${
                  effectiveRole === 'karyawan'
                    ? 'gold-btn text-[#0A0907]'
                    : 'text-[#CBC3B0] hover:text-[#F5D87D]'
                }`}
              >
                <UserCheck className="h-3.5 w-3.5" />
                <span>Karyawan</span>
              </button>
            </div>
            <button
              type="button"
              onClick={handleGlobalRefresh}
              disabled={isSyncing}
              title="Refresh & muat ulang semua data"
              aria-label="Refresh semua data"
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#D4AF37]/40 bg-[#14120E] px-3 text-xs font-semibold text-[#F5D87D] transition-colors hover:bg-[#221D12] whitespace-nowrap shrink-0 disabled:opacity-55"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">{isSyncing ? 'Memuat...' : 'Refresh'}</span>
            </button>
            <button
              type="button"
              onClick={() => setQuickSearchOpen((v) => !v)}
              aria-label="Pencarian cepat"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-[#D4AF37]/40 bg-[#14120E] text-[#F5D87D] transition-colors hover:bg-[#221D12]"
            >
              <Search className="h-4 w-4" />
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((v) => !v);
                  setProfileMenuOpen(false);
                }}
                aria-label="Notifikasi"
                className="relative flex h-9 w-9 items-center justify-center rounded-full border border-[#D4AF37]/40 bg-[#14120E] text-[#F5D87D] transition-colors hover:bg-[#221D12]"
              >
                <Bell className="h-4 w-4" />
                {alerts.length > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
                    {alerts.length}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 rounded-xl border border-[#D4AF37]/40 bg-[#12100c] p-4 shadow-2xl">
                  <div className="flex items-center justify-between border-b border-[#D4AF37]/20 pb-2">
                    <span className="text-xs font-semibold text-[#F5D87D]">Pemberitahuan</span>
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      className="text-[#A9A18E] hover:text-[#F8F6F0]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  {alerts.length === 0 ? (
                    <p className="mt-3 text-xs text-[#A9A18E]">Semua berjalan normal hari ini.</p>
                  ) : (
                    <div className="mt-2 divide-y divide-[#D4AF37]/12">
                      {alerts.map((a) => (
                        <div key={a.id} className="py-2.5 text-xs">
                          <p className="font-semibold text-[#F8F6F0]">{a.title}</p>
                          <p className="mt-0.5 text-[#A9A18E]">{a.desc}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setProfileMenuOpen((v) => !v);
                  setNotifOpen(false);
                }}
                className="flex items-center gap-2.5 rounded-full border border-[#D4AF37]/40 bg-[#14120E] py-1 pl-1 pr-3 text-left transition-colors hover:bg-[#221D12]"
              >
                {user?.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={userDisplayName}
                    referrerPolicy="no-referrer"
                    className="h-7 w-7 rounded-full object-cover"
                  />
                ) : (
                  <div className="flex h-7 w-7 items-center justify-center rounded-full bg-[#D4AF37] text-xs font-bold text-[#0A0907]">
                    {userDisplayName.charAt(0).toUpperCase()}
                  </div>
                )}
                <div className="hidden sm:block">
                  <p className="max-w-[120px] truncate text-xs font-semibold text-[#F8F6F0] leading-none">
                    {userDisplayName}
                  </p>
                  <p className="mt-0.5 text-[10px] text-[#E8C352] leading-none">
                    {effectiveRole === 'admin' ? 'Admin' : 'Karyawan'}
                    {realRole === 'admin' && previewAsKaryawan ? ' (Pratinjau)' : ''}
                  </p>
                </div>
              </button>

              {profileMenuOpen && (
                <div className="absolute right-0 mt-2 w-64 rounded-xl border border-[#D4AF37]/40 bg-[#12100c] p-3 shadow-2xl">
                  <div className="border-b border-[#D4AF37]/20 pb-2.5">
                    <p className="truncate text-xs font-semibold text-[#F8F6F0]">{userDisplayName}</p>
                    <p className="truncate text-[11px] text-[#A9A18E]">{user?.email}</p>
                    <p className="mt-1 inline-flex items-center gap-1 text-[11px] text-[#F5D87D]">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      Peran Akun: {realRole === 'admin' ? 'Admin' : 'Karyawan'}
                    </p>
                  </div>

                  {realRole === 'admin' && (
                    <button
                      type="button"
                      onClick={() => {
                        handleSwitchPortal(previewAsKaryawan ? 'admin' : 'karyawan');
                        setProfileMenuOpen(false);
                      }}
                      className="mt-2 flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs text-[#E8E2D4] hover:bg-white/5"
                    >
                      <Eye className="h-3.5 w-3.5 text-[#D4AF37]" />
                      {previewAsKaryawan ? 'Buka Menu Admin' : 'Buka Menu Karyawan'}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleLogout}
                    className="mt-1 flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs text-red-400 hover:bg-red-500/10"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Keluar dari Akun
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Quick Search Bar */}
        {quickSearchOpen && (
          <div className="border-b border-[#D4AF37]/25 bg-[#0F0D09] px-4 py-3 sm:px-7">
            <div className="mx-auto max-w-2xl">
              <div className="flex items-center gap-2">
                <Search className="h-4 w-4 text-[#D4AF37]" />
                <input
                  autoFocus
                  type="text"
                  value={quickSearch}
                  onChange={(e) => setQuickSearch(e.target.value)}
                  placeholder="Cari menu, nama karyawan, atau NIK..."
                  className="flex-1 bg-transparent text-sm text-[#F8F6F0] placeholder:text-[#787060] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    setQuickSearchOpen(false);
                    setQuickSearch('');
                  }}
                  className="text-xs text-[#A9A18E] hover:text-[#F8F6F0]"
                >
                  Tutup
                </button>
              </div>
              {quickSearchMatches.length > 0 && (
                <div className="mt-2 divide-y divide-[#D4AF37]/15 border-t border-[#D4AF37]/15">
                  {quickSearchMatches.map((m) => (
                    <button
                      key={m.key}
                      type="button"
                      onClick={m.go}
                      className="flex w-full items-center justify-between py-2 text-left text-xs hover:text-[#F5D87D]"
                    >
                      <span className="font-medium text-[#F8F6F0]">{m.label}</span>
                      <span className="text-[#A9A18E]">{m.sub}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Active Karyawan Mode Banner */}
        {realRole === 'admin' && previewAsKaryawan && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/35 bg-amber-500/10 px-4 py-2 text-xs text-amber-200 sm:px-7">
            <span>
              Mode Menu Karyawan aktif (Absen, Cuti &amp; Slip Gaji — hanya lihat, tombol edit Admin dikunci).
            </span>
            <button
              type="button"
              onClick={() => handleSwitchPortal('admin')}
              className="font-semibold text-[#F5D87D] underline whitespace-nowrap"
            >
              Buka Menu Admin
            </button>
          </div>
        )}

        {/* Disconnected Google Sheets Warning Banner */}
        {!sheetConnection && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-red-500/35 bg-red-500/10 px-4 py-2.5 text-xs text-red-200 sm:px-7">
            <span>
              {effectiveRole === 'admin'
                ? 'Google Sheets belum terhubung di perangkat/domain ini — data absen hanya tersimpan lokal.'
                : 'Perangkat ini belum terhubung ke Google Sheets perusahaan — minta Admin membagikan tautan lengkap dengan ?sheet=ID_SPREADSHEET.'}
            </span>
            {effectiveRole === 'admin' && (
              <button
                type="button"
                onClick={() => setActiveNav('gsheet')}
                className="font-semibold text-[#F5D87D] underline whitespace-nowrap"
              >
                Hubungkan Google Sheets
              </button>
            )}
          </div>
        )}

        {/* Toast Notification */}
        {toast && (
          <div
            className={`fixed bottom-5 right-5 z-50 max-w-sm rounded-xl border px-4 py-3 text-xs font-medium shadow-2xl ${
              toast.type === 'ok'
                ? 'border-emerald-500/45 bg-[#0D1A12] text-emerald-200'
                : toast.type === 'err'
                ? 'border-red-500/45 bg-[#1B0E0E] text-red-200'
                : 'border-[#D4AF37]/45 bg-[#17140D] text-[#F5D87D]'
            }`}
          >
            {toast.text}
          </div>
        )}

        {/* View Content */}
        <main key={refreshTick} className="mx-auto w-full max-w-[1280px] flex-1 p-4 sm:p-6 lg:p-8">
          <Suspense
            fallback={
              <div className="flex min-h-[280px] items-center justify-center rounded-2xl border border-[#D4AF37]/20 bg-[#11100c] text-xs text-[#CFC8B8]">
                Memuat halaman...
              </div>
            }
          >
            {effectiveRole === 'admin' && activeNav === 'beranda' && (
              <DashboardHome
                userName={userDisplayName}
                effectiveRole={effectiveRole}
                employees={employees}
                attendance={attendance}
                mapLocations={mapLocations}
                settings={settings}
                sheetConnection={sheetConnection}
                todayUserRecord={todayUserRecord}
                onNavigate={setActiveNav}
                onSyncNow={handleTwoWayMerge}
                isSyncing={isSyncing}
              />
            )}

            {activeNav === 'absen' && effectiveRole === 'karyawan' && (
              <div className="space-y-5">
                <div className="flex flex-wrap gap-2 rounded-2xl border border-[#D4AF37]/30 bg-[#0F0D09] p-1.5">
                  <button
                    type="button"
                    onClick={() => setEmployeeAbsenTab('absen')}
                    className={`flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold transition-all whitespace-nowrap shrink-0 sm:text-sm ${
                      employeeAbsenTab === 'absen'
                        ? 'gold-btn text-[#0A0907]'
                        : 'text-[#E5DEC9] hover:bg-[#1A160E] hover:text-[#F5D87D]'
                    }`}
                  >
                    <Clock className="h-4 w-4 shrink-0" />
                    <span>Absen In / Out</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setEmployeeAbsenTab('map')}
                    className={`flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold transition-all whitespace-nowrap shrink-0 sm:text-sm ${
                      employeeAbsenTab === 'map'
                        ? 'gold-btn text-[#0A0907]'
                        : 'text-[#E5DEC9] hover:bg-[#1A160E] hover:text-[#F5D87D]'
                    }`}
                  >
                    <MapPin className="h-4 w-4 shrink-0" />
                    <span>Map Tagging</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setEmployeeAbsenTab('barcode')}
                    className={`flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold transition-all whitespace-nowrap shrink-0 sm:text-sm ${
                      employeeAbsenTab === 'barcode'
                        ? 'gold-btn text-[#0A0907]'
                        : 'text-[#E5DEC9] hover:bg-[#1A160E] hover:text-[#F5D87D]'
                    }`}
                  >
                    <ScanBarcode className="h-4 w-4 shrink-0" />
                    <span>Barcode</span>
                  </button>
                </div>

                {employeeAbsenTab === 'absen' && (
                  <AbsenView
                    currentUserEmail={userEmail}
                    currentUserName={userDisplayName}
                    effectiveRole={effectiveRole}
                    employees={employees}
                    attendance={attendance}
                    mapLocations={mapLocations}
                    shifts={shifts}
                    settings={settings}
                    onClockIn={handleClockIn}
                    onClockOut={handleClockOut}
                  />
                )}

                {employeeAbsenTab === 'map' && (
                  <MapTaggingView
                    currentUserEmail={userEmail}
                    currentUserName={userDisplayName}
                    effectiveRole={effectiveRole}
                    employees={employees}
                    attendance={attendance}
                    mapLocations={mapLocations}
                    defaultRadiusMeters={settings.defaultRadiusMeters}
                    onSaveLocation={handleSaveLocation}
                    onDeleteLocation={handleDeleteLocation}
                    onClearAllLocations={handleClearAllLocations}
                    onClockInWithMap={handleClockIn}
                  />
                )}

                {employeeAbsenTab === 'barcode' && (
                  <BarcodeView
                    currentUserEmail={userEmail}
                    currentUserName={userDisplayName}
                    effectiveRole={effectiveRole}
                    companyName={settings.companyName}
                    sheetConnected={Boolean(sheetConnection)}
                    sheetTitle={sheetConnection?.title || null}
                    employees={employees}
                    attendance={attendance}
                    mapLocations={mapLocations}
                    barcodeLogs={barcodeLogs}
                    isSyncing={isSyncing}
                    onGoToSheets={() => {}}
                    onGoToEmployees={() => {}}
                    onRefreshFromSheet={handlePullFromSheet}
                    onLogBarcodeEvent={handleLogBarcodeEvent}
                    onBarcodeClockAction={handleBarcodeClockAction}
                  />
                )}
              </div>
            )}

            {effectiveRole === 'admin' && activeNav === 'absen' && (
              <AbsenView
                currentUserEmail={userEmail}
                currentUserName={userDisplayName}
                effectiveRole={effectiveRole}
                employees={employees}
                attendance={attendance}
                mapLocations={mapLocations}
                shifts={shifts}
                settings={settings}
                onClockIn={handleClockIn}
                onClockOut={handleClockOut}
              />
            )}

            {effectiveRole === 'admin' && activeNav === 'map' && (
              <MapTaggingView
                currentUserEmail={userEmail}
                currentUserName={userDisplayName}
                effectiveRole={effectiveRole}
                employees={employees}
                attendance={attendance}
                mapLocations={mapLocations}
                defaultRadiusMeters={settings.defaultRadiusMeters}
                onSaveLocation={handleSaveLocation}
                onDeleteLocation={handleDeleteLocation}
                onClearAllLocations={handleClearAllLocations}
                onClockInWithMap={handleClockIn}
              />
            )}

            {effectiveRole === 'admin' && activeNav === 'cabang' && (
              <BranchesView
                effectiveRole={effectiveRole}
                sheetConnected={Boolean(sheetConnection)}
                sheetTitle={sheetConnection?.title || null}
                isSyncing={isSyncing}
                mapLocations={mapLocations}
                employees={employees}
                shifts={shifts}
                defaultRadiusMeters={settings.defaultRadiusMeters}
                onSaveLocation={handleSaveLocation}
                onDeleteLocation={handleDeleteLocation}
                onClearAllLocations={handleClearAllLocations}
                onGoToMap={() => setActiveNav('map')}
                onGoToSheets={() => setActiveNav('gsheet')}
                onRefreshFromSheet={handleGlobalRefresh}
              />
            )}

            {effectiveRole === 'admin' && activeNav === 'barcode' && (
              <BarcodeView
                currentUserEmail={userEmail}
                currentUserName={userDisplayName}
                effectiveRole={effectiveRole}
                companyName={settings.companyName}
                sheetConnected={Boolean(sheetConnection)}
                sheetTitle={sheetConnection?.title || null}
                employees={employees}
                attendance={attendance}
                mapLocations={mapLocations}
                barcodeLogs={barcodeLogs}
                isSyncing={isSyncing}
                onGoToSheets={() => setActiveNav('gsheet')}
                onGoToEmployees={() => setActiveNav('karyawan')}
                onRefreshFromSheet={handlePullFromSheet}
                onIssueBarcode={handleSaveEmployee}
                onLogBarcodeEvent={handleLogBarcodeEvent}
                onBarcodeClockAction={handleBarcodeClockAction}
              />
            )}

            {activeNav === 'cuti' && (
              <LeaveView
                currentUserEmail={userEmail}
                currentUserName={userDisplayName}
                effectiveRole={effectiveRole}
                employees={employees}
                leaves={leaves}
                sheetConnected={Boolean(sheetConnection)}
                onCreateLeave={handleCreateLeave}
                onUpdateLeave={handleUpdateLeave}
                onDeleteLeave={handleDeleteLeave}
              />
            )}

            {activeNav === 'slip' && (
              <PayslipView
                currentUserEmail={userEmail}
                currentUserName={userDisplayName}
                effectiveRole={effectiveRole}
                companyName={settings.companyName}
                sheetConnected={Boolean(sheetConnection)}
                sheetTitle={sheetConnection?.title || null}
                isSyncing={isSyncing}
                employees={employees}
                payslips={payslips}
                onGoToSheets={() => setActiveNav('gsheet')}
                onRefreshFromSheet={handlePullFromSheet}
                onCreatePayslip={async (slip) => {
                  if (realRole !== 'admin' || effectiveRole !== 'admin') {
                    showToast('err', 'Akses ditolak: hanya Admin yang dapat menambah slip gaji.');
                    return;
                  }
                  const nextPayslips = [slip, ...payslips];
                  setPayslips(nextPayslips);
                  const activeToken = getAccessToken();
                  if (sheetConnection && activeToken) {
                    try {
                      await appendPayslipRowToSheet(
                        activeToken,
                        sheetConnection.spreadsheetId,
                        slip
                      );
                      setSheetConnection((prev) =>
                        prev
                          ? { ...prev, lastSyncedAt: new Date().toISOString(), lastSyncDirection: 'push' }
                          : null
                      );
                      addSyncLog(
                        'push',
                        `Slip gaji ${slip.employeeName} (${slip.period}) ditambahkan ke Slip_Gaji`,
                        1
                      );
                    } catch (err) {
                      handleApiError(err, 'Slip gaji tersimpan lokal, gagal mengirim ke Google Sheets.');
                    }
                  }
                  showToast('ok', `Slip gaji ${slip.employeeName} (${slip.period}) berhasil disimpan.`);
                }}
                onUpdatePayslip={(slip) => {
                  if (realRole !== 'admin' || effectiveRole !== 'admin') {
                    showToast('err', 'Akses ditolak: hanya Admin yang dapat mengubah slip gaji.');
                    return;
                  }
                  const nextPayslips = payslips.map((p) => (p.id === slip.id ? slip : p));
                  const applyUpdate = async () => {
                    setPayslips(nextPayslips);
                    try {
                      await pushSnapshotIfConnected(
                        { ...currentSnapshot(), payslips: nextPayslips },
                        `Perbarui slip gaji ${slip.employeeName} (${slip.period})`
                      );
                      showToast('ok', `Slip gaji ${slip.employeeName} diperbarui.`);
                    } catch (err) {
                      handleApiError(err, 'Tersimpan lokal, gagal menyinkronkan ke Google Sheets.');
                    }
                  };
                  if (sheetConnection) {
                    openConfirm({
                      title: `Perbarui Slip Gaji ${slip.employeeName}?`,
                      description: `Perubahan slip gaji periode ${slip.period} (${slip.status}) akan dikirim ke tab Slip_Gaji pada "${sheetConnection.title}".`,
                      confirmLabel: 'Simpan & Sinkron',
                      onConfirm: () => runConfirmed(applyUpdate),
                    });
                  } else {
                    applyUpdate();
                  }
                }}
                onDeletePayslip={(slip) => {
                  if (realRole !== 'admin' || effectiveRole !== 'admin') {
                    showToast('err', 'Akses ditolak: hanya Admin yang dapat menghapus slip gaji.');
                    return;
                  }
                  openConfirm({
                    title: `Hapus Slip Gaji ${slip.employeeName}?`,
                    description: `Slip gaji periode ${slip.period} akan dihapus permanen${
                      sheetConnection ? ` dari tab Slip_Gaji pada "${sheetConnection.title}"` : ''
                    }.`,
                    confirmLabel: 'Hapus',
                    destructive: true,
                    onConfirm: () =>
                      runConfirmed(async () => {
                        const nextPayslips = payslips.filter((p) => p.id !== slip.id);
                        setPayslips(nextPayslips);
                        try {
                          await pushSnapshotIfConnected(
                            { ...currentSnapshot(), payslips: nextPayslips },
                            `Hapus slip gaji ${slip.employeeName} (${slip.period})`
                          );
                          showToast('info', `Slip gaji ${slip.employeeName} dihapus.`);
                        } catch (err) {
                          handleApiError(err, 'Gagal menghapus slip gaji di Google Sheets.');
                        }
                      }),
                  });
                }}
              />
            )}

            {effectiveRole === 'admin' && activeNav === 'shift' && (
              <ShiftScheduleView
                effectiveRole={effectiveRole}
                currentUserEmail={userEmail}
                sheetConnected={Boolean(sheetConnection)}
                sheetTitle={sheetConnection?.title || null}
                isSyncing={isSyncing}
                shifts={shifts}
                employees={employees}
                attendance={attendance}
                mapLocations={mapLocations}
                onGoToSheets={() => setActiveNav('gsheet')}
                onGoToBranches={() => setActiveNav('cabang')}
                onRefreshFromSheet={handleGlobalRefresh}
                onSaveShift={(shift) => {
                  if (realRole !== 'admin' || effectiveRole !== 'admin') {
                    showToast('err', 'Akses ditolak: hanya Admin yang dapat mengubah jadwal shift.');
                    return;
                  }
                  const exists = shifts.some((s) => s.id === shift.id);
                  const nextShifts = exists
                    ? shifts.map((s) => (s.id === shift.id ? shift : s))
                    : [...shifts, shift];
                  const applySave = async () => {
                    setShifts(nextShifts);
                    try {
                      await pushSnapshotIfConnected(
                        { ...currentSnapshot(), shifts: nextShifts },
                        `${exists ? 'Edit' : 'Tambah'} jadwal shift ${shift.name} (${shift.clockIn}-${shift.clockOut})`
                      );
                      showToast('ok', `Jadwal shift "${shift.name}" disimpan.`);
                    } catch (err) {
                      handleApiError(err, 'Tersimpan lokal, gagal menyinkronkan ke Google Sheets.');
                    }
                  };
                  if (sheetConnection) {
                    openConfirm({
                      title: exists ? `Perbarui ${shift.name}?` : `Tambahkan ${shift.name}?`,
                      description: `Cabang: ${shift.branch || 'Semua Cabang'} · Jam ${shift.clockIn} – ${shift.clockOut} WIB (toleransi ${shift.lateToleranceMinutes} menit) akan dikirim ke tab Jadwal_Shift pada "${sheetConnection.title}".`,
                      confirmLabel: 'Simpan & Sinkron',
                      onConfirm: () => runConfirmed(applySave),
                    });
                  } else {
                    applySave();
                  }
                }}
                onDeleteShift={(shift) => {
                  if (realRole !== 'admin' || effectiveRole !== 'admin') {
                    showToast('err', 'Akses ditolak: hanya Admin yang dapat menghapus jadwal shift.');
                    return;
                  }
                  openConfirm({
                    title: `Hapus Jadwal ${shift.name}?`,
                    description: `Shift ${shift.code} (${shift.clockIn} – ${shift.clockOut}) akan dihapus${
                      sheetConnection ? ` dari tab Jadwal_Shift pada "${sheetConnection.title}"` : ''
                    }.`,
                    confirmLabel: 'Hapus',
                    destructive: true,
                    onConfirm: () =>
                      runConfirmed(async () => {
                        const nextShifts = shifts.filter((s) => s.id !== shift.id);
                        setShifts(nextShifts);
                        try {
                          await pushSnapshotIfConnected(
                            { ...currentSnapshot(), shifts: nextShifts },
                            `Hapus jadwal shift ${shift.name}`
                          );
                          showToast('info', `Jadwal shift "${shift.name}" dihapus.`);
                        } catch (err) {
                          handleApiError(err, 'Gagal menghapus jadwal shift di Google Sheets.');
                        }
                      }),
                  });
                }}
                onUpdateEmployeeShift={(emp, nextShiftLabel) => {
                  if (realRole !== 'admin' || effectiveRole !== 'admin') {
                    showToast('err', 'Akses ditolak: hanya Admin yang dapat mengubah shift karyawan.');
                    return;
                  }
                  const updatedEmp: Employee = {
                    ...emp,
                    shift: nextShiftLabel,
                    updatedAt: new Date().toISOString(),
                    updatedBy: userEmail,
                    source: 'app',
                  };
                  const nextEmps = employees.map((e) => (e.id === emp.id ? updatedEmp : e));
                  setEmployees(nextEmps);
                  pushSnapshotIfConnected(
                    { ...currentSnapshot(), employees: nextEmps },
                    `Ubah shift ${emp.name} menjadi ${nextShiftLabel}`
                  ).catch((err) => handleApiError(err, 'Gagal memperbarui shift di Google Sheets.'));
                  showToast('ok', `Shift ${emp.name} diubah ke ${nextShiftLabel}.`);
                }}
                onSaveAttendance={handleSaveAttendance}
                onCreateAttendance={(rec) => {
                  if (realRole !== 'admin' || effectiveRole !== 'admin') {
                    showToast('err', 'Akses ditolak: hanya Admin yang dapat menambah absensi manual.');
                    return;
                  }
                  const nextAtt = [rec, ...attendance];
                  const applyCreate = async () => {
                    setAttendance(nextAtt);
                    try {
                      await pushSnapshotIfConnected(
                        { ...currentSnapshot(), attendance: nextAtt },
                        `Input manual Jam In/Out ${rec.employeeName} (${rec.date})`
                      );
                      showToast('ok', `Jam In/Out ${rec.employeeName} disimpan.`);
                    } catch (err) {
                      handleApiError(err, 'Tersimpan lokal, gagal mengirim ke Google Sheets.');
                    }
                  };
                  if (sheetConnection) {
                    openConfirm({
                      title: `Simpan Jam In/Out ${rec.employeeName}?`,
                      description: `Catat ${rec.status} (${rec.clockIn} – ${rec.clockOut || '--:--'}) tanggal ${rec.date} ke tab Absensi.`,
                      confirmLabel: 'Simpan & Sinkron',
                      onConfirm: () => runConfirmed(applyCreate),
                    });
                  } else {
                    applyCreate();
                  }
                }}
              />
            )}

            {effectiveRole === 'admin' && activeNav === 'karyawan' && (
              <EmployeesView
                effectiveRole={effectiveRole}
                currentUserEmail={userEmail}
                employees={employees}
                mapLocations={mapLocations}
                shifts={shifts}
                settings={settings}
                onSaveEmployee={handleSaveEmployee}
                onDeleteEmployee={handleDeleteEmployee}
                onLoad100Template={handleLoad100Template}
                onGoToBranches={() => setActiveNav('cabang')}
              />
            )}

            {effectiveRole === 'admin' && activeNav === 'laporan' && (
              <ReportsView
                effectiveRole={effectiveRole}
                currentUserEmail={userEmail}
                attendance={attendance}
                onSaveAttendance={handleSaveAttendance}
                onDeleteAttendance={handleDeleteAttendance}
              />
            )}

            {effectiveRole === 'admin' && activeNav === 'gsheet' && (
              <SheetsSyncView
                effectiveRole={effectiveRole}
                sheetConnection={sheetConnection}
                syncLogs={syncLogs}
                pendingDiff={pendingDiff}
                isSyncing={isSyncing}
                onCreateNewSheet={handleCreateNewSheet}
                onConnectExistingSheet={handleConnectExistingSheet}
                onDisconnectSheet={handleDisconnectSheet}
                onPullFromSheet={handlePullFromSheet}
                onPushToSheet={handlePushToSheet}
                onTwoWayMerge={handleTwoWayMerge}
                onPreviewDiff={handlePreviewDiff}
                onToggleAutoSync={(enabled) =>
                  setSheetConnection((prev) => (prev ? { ...prev, autoSyncEnabled: enabled } : null))
                }
              />
            )}

            {effectiveRole === 'admin' && activeNav === 'pengaturan' && (
              <SettingsView
                effectiveRole={effectiveRole}
                settings={settings}
                onSaveSettings={handleSaveSettings}
              />
            )}
          </Suspense>
        </main>
      </div>

      <ConfirmModal
        state={confirmState}
        loading={confirmLoading}
        onClose={() => setConfirmState(EMPTY_CONFIRM)}
      />
    </div>
  );
}
