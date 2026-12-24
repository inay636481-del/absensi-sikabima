export type UserRole = 'admin' | 'karyawan';

export type AttendanceStatus = 'Hadir' | 'Terlambat' | 'Izin' | 'Sakit' | 'Alpa';

export type AttendanceMethod = 'absen' | 'map' | 'barcode';

export type EmployeeStatus = 'Aktif' | 'Cuti' | 'Nonaktif';

export type LeaveType = 'Sakit' | 'Keperluan Keluarga' | 'Tukar Jaga' | 'Lembur';

export type LeaveStatus = 'Menunggu' | 'Disetujui' | 'Ditolak';

export type NavSection =
  | 'beranda'
  | 'absen'
  | 'map'
  | 'cabang'
  | 'barcode'
  | 'cuti'
  | 'slip'
  | 'shift'
  | 'karyawan'
  | 'laporan'
  | 'gsheet'
  | 'pengaturan';

export interface Employee {
  id: string;
  nik: string;
  name: string;
  email: string;
  phone: string;
  division: string;
  position: string;
  role: UserRole;
  status: EmployeeStatus;
  shift: string;
  branch: string;
  barcodeActive: boolean;
  barcodeCode: string;
  updatedAt: string;
  updatedBy: string;
  source: 'app' | 'gsheet';
}

export interface AttendanceRecord {
  id: string;
  nik: string;
  employeeName: string;
  email: string;
  division: string;
  date: string; // YYYY-MM-DD
  clockIn: string; // HH:mm:ss
  clockOut: string; // HH:mm:ss or ''
  method: AttendanceMethod;
  status: AttendanceStatus;
  locationLabel: string;
  lat: number | null;
  lng: number | null;
  distanceMeters: number | null;
  inGeofence: boolean;
  barcodeVerified: boolean;
  note: string;
  updatedAt: string;
  source: 'app' | 'gsheet';
}

export interface MapLocation {
  id: string;
  branchCode: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  radiusMeters: number;
  active: boolean;
  updatedAt: string;
}

export interface BarcodeLog {
  id: string;
  nik: string;
  employeeName: string;
  email: string;
  action: 'Scan Masuk' | 'Scan Pulang' | 'Cetak Kartu';
  scannerLabel: string;
  barcodeCode: string;
  status: 'Terverifikasi' | 'Gagal';
  timestamp: string;
}

export interface LeaveRequest {
  id: string;
  nik: string;
  employeeName: string;
  email: string;
  division: string;
  branch: string;
  type: LeaveType;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  startTime: string; // HH:mm (for Lembur)
  endTime: string; // HH:mm (for Lembur)
  totalHours: number; // for Lembur
  swapName: string; // Nama rekan pengganti (Tukar Jaga)
  swapShift: string; // Shift yang ditukar (Tukar Jaga)
  swapVendor: string; // Vendor (Tukar Jaga)
  reason: string;
  status: LeaveStatus;
  approvedBy: string;
  adminNote: string;
  createdAt: string;
  updatedAt: string;
  source: 'app' | 'gsheet';
}

export interface ShiftSchedule {
  id: string;
  code: string;
  name: string;
  branch: string; // Kantor cabang (empty = Semua Cabang)
  clockIn: string; // HH:mm
  clockOut: string; // HH:mm
  lateToleranceMinutes: number;
  active: boolean;
  note: string;
  updatedAt: string;
  source: 'app' | 'gsheet';
}

export type PayslipStatus = 'Draft' | 'Terkirim';

export interface Payslip {
  id: string;
  period: string; // YYYY-MM
  paymentDate: string; // YYYY-MM-DD
  nik: string;
  employeeName: string;
  email: string;
  division: string;
  position: string;
  branch: string;
  basicSalary: number;
  allowance: number;
  transportMeal: number;
  overtimePay: number;
  bonus: number;
  totalEarnings: number;
  bpjsHealth: number;
  bpjsEmployment: number;
  taxPph21: number;
  otherDeduction: number;
  totalDeductions: number;
  netSalary: number;
  status: PayslipStatus;
  note: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  source: 'app' | 'gsheet';
}

export interface OfficeSettings {
  companyName: string;
  appSubtitle: string;
  shiftStart: string; // HH:mm
  shiftEnd: string; // HH:mm
  lateToleranceMinutes: number;
  defaultRadiusMeters: number;
  maxAdmins: number;
  maxEmployees: number;
  adminEmails: string[]; // Up to 3 admin emails
  updatedAt: string;
}

export interface SheetTabInfo {
  sheetId: number;
  title: string;
  rowCount: number;
  columnCount: number;
}

export interface SheetConnection {
  spreadsheetId: string;
  title: string;
  url: string;
  tabs: SheetTabInfo[];
  lastSyncedAt: string | null;
  lastSyncDirection: 'push' | 'pull' | 'two-way' | null;
  autoSyncEnabled: boolean;
}

export interface SyncLogEntry {
  id: string;
  timestamp: string;
  direction: 'push' | 'pull' | 'two-way' | 'create';
  summary: string;
  rowsAffected: number;
  actor: string;
}

export interface ConfirmDialogState {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
  details?: string[];
  onConfirm: () => void | Promise<void>;
}

export interface AppDataSnapshot {
  employees: Employee[];
  attendance: AttendanceRecord[];
  mapLocations: MapLocation[];
  barcodeLogs: BarcodeLog[];
  leaves: LeaveRequest[];
  shifts: ShiftSchedule[];
  payslips: Payslip[];
  settings: OfficeSettings;
}

export interface SyncDiffSummary {
  employeesOnlyInApp: number;
  employeesOnlyInSheet: number;
  employeesModified: number;
  attendanceOnlyInApp: number;
  attendanceOnlyInSheet: number;
  attendanceModified: number;
  leavesOnlyInApp: number;
  leavesOnlyInSheet: number;
  leavesModified: number;
  shiftsOnlyInApp: number;
  shiftsOnlyInSheet: number;
  shiftsModified: number;
  payslipsOnlyInApp: number;
  payslipsOnlyInSheet: number;
  payslipsModified: number;
  locationsTotalApp: number;
  locationsTotalSheet: number;
  logsTotalApp: number;
  logsTotalSheet: number;
  previewItems: {
    entity: string;
    key: string;
    label: string;
    change: 'Baru di App' | 'Baru di GSheet' | 'Diedit';
    winner: 'App' | 'GSheet';
  }[];
}
