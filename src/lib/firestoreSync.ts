import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  AppDataSnapshot,
  AttendanceRecord,
  BarcodeLog,
  Employee,
  LeaveRequest,
  MapLocation,
  OfficeSettings,
  Payslip,
  ShiftSchedule,
  UserRole,
} from '../types/attendance';
import { db, handleFirestoreError, OperationType } from './firebase';

export const PRIMARY_OWNER_EMAIL = 'inay636481@gmail.com';

export function normalizeEmail(email: string): string {
  return (email || '').trim().toLowerCase();
}

export function emailKey(email: string): string {
  return normalizeEmail(email).replace(/[^a-z0-9]/g, '_');
}

export function safeId(raw: string, prefix = 'doc'): string {
  const cleaned = (raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 120);
  return cleaned.length > 0 ? cleaned : `${prefix}-${Date.now()}`;
}

function trunc(val: string | undefined | null, maxLen: number): string {
  return String(val ?? '').slice(0, maxLen);
}

function optNum(val: number | null | undefined): number | null {
  if (val === null || val === undefined || !Number.isFinite(Number(val))) return null;
  return Number(val);
}

function tsToIso(v: unknown, fallback = new Date().toISOString()): string {
  if (v instanceof Timestamp) return v.toDate().toISOString();
  if (v && typeof v === 'object' && 'toDate' in v && typeof (v as { toDate: () => Date }).toDate === 'function') {
    return (v as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof v === 'string' && v.trim()) return v;
  return fallback;
}

export interface AccessLookupResult {
  exists: boolean;
  role: UserRole;
  status: 'Aktif' | 'Cuti' | 'Nonaktif';
  empId: string;
}

export async function fetchOwnAccess(email: string): Promise<AccessLookupResult> {
  const norm = normalizeEmail(email);
  if (norm === PRIMARY_OWNER_EMAIL) {
    return { exists: true, role: 'admin', status: 'Aktif', empId: 'owner' };
  }
  const ek = emailKey(norm);
  const path = `employee_access/${ek}`;
  try {
    const snap = await getDoc(doc(db, 'employee_access', ek));
    if (!snap.exists()) {
      return { exists: false, role: 'karyawan', status: 'Nonaktif', empId: '' };
    }
    const d = snap.data();
    return {
      exists: true,
      role: d.role === 'admin' ? 'admin' : 'karyawan',
      status: d.status === 'Nonaktif' ? 'Nonaktif' : d.status === 'Cuti' ? 'Cuti' : 'Aktif',
      empId: String(d.empId || ''),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export interface SheetLinkDoc {
  spreadsheetId: string;
  title: string;
  url: string;
  updatedBy: string;
  updatedAt: string;
}

export interface SubscribeCallbacks {
  role: UserRole;
  userEmail: string;
  onEmployees: (items: Employee[]) => void;
  onAttendance: (items: AttendanceRecord[]) => void;
  onLocations: (items: MapLocation[]) => void;
  onBarcodeLogs: (items: BarcodeLog[]) => void;
  onLeaves: (items: LeaveRequest[]) => void;
  onShifts: (items: ShiftSchedule[]) => void;
  onPayslips: (items: Payslip[]) => void;
  onSettings: (settings: OfficeSettings) => void;
  onSheetLink: (link: SheetLinkDoc | null) => void;
  onError?: (err: Error, source: string) => void;
}

export function subscribeSikabimaData(cb: SubscribeCallbacks): () => void {
  const email = normalizeEmail(cb.userEmail);
  const isAdmin = cb.role === 'admin';
  const unsubs: (() => void)[] = [];

  const handleErr = (path: string) => (error: unknown) => {
    try {
      handleFirestoreError(error, OperationType.LIST, path);
    } catch (wrapped) {
      cb.onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)), path);
    }
  };

  // Employees
  const empQ = isAdmin
    ? query(collection(db, 'employees'), limit(250))
    : query(collection(db, 'employees'), where('email', '==', email), limit(10));
  unsubs.push(
    onSnapshot(
      empQ,
      (snap) => {
        const items: Employee[] = snap.docs.map((d) => {
          const r = d.data();
          return {
            id: String(r.id || d.id),
            nik: String(r.nik || ''),
            name: String(r.name || ''),
            email: normalizeEmail(r.email),
            phone: String(r.phone || ''),
            division: String(r.division || ''),
            position: String(r.position || ''),
            role: r.role === 'admin' ? 'admin' : 'karyawan',
            status: r.status === 'Nonaktif' ? 'Nonaktif' : r.status === 'Cuti' ? 'Cuti' : 'Aktif',
            shift: String(r.shift || ''),
            branch: String(r.branch || ''),
            barcodeActive: Boolean(r.barcodeActive),
            barcodeCode: String(r.barcodeCode || ''),
            updatedBy: String(r.updatedBy || ''),
            source: r.source === 'gsheet' ? 'gsheet' : 'app',
            updatedAt: tsToIso(r.updatedAt),
          };
        });
        items.sort((a, b) => a.nik.localeCompare(b.nik));
        cb.onEmployees(items);
      },
      handleErr('employees')
    )
  );

  // Attendance
  const attQ = isAdmin
    ? query(collection(db, 'attendance'), limit(500))
    : query(collection(db, 'attendance'), where('email', '==', email), limit(100));
  unsubs.push(
    onSnapshot(
      attQ,
      (snap) => {
        const items: AttendanceRecord[] = snap.docs.map((d) => {
          const r = d.data();
          return {
            id: String(r.id || d.id),
            nik: String(r.nik || ''),
            employeeName: String(r.employeeName || ''),
            email: normalizeEmail(r.email),
            division: String(r.division || ''),
            date: String(r.date || ''),
            clockIn: String(r.clockIn || ''),
            clockOut: String(r.clockOut || ''),
            method: r.method === 'map' || r.method === 'barcode' ? r.method : 'absen',
            status:
              r.status === 'Terlambat' ||
              r.status === 'Izin' ||
              r.status === 'Sakit' ||
              r.status === 'Alpa'
                ? r.status
                : 'Hadir',
            locationLabel: String(r.locationLabel || ''),
            lat: optNum(r.lat),
            lng: optNum(r.lng),
            distanceMeters: optNum(r.distanceMeters),
            inGeofence: Boolean(r.inGeofence),
            barcodeVerified: Boolean(r.barcodeVerified),
            note: String(r.note || ''),
            source: r.source === 'gsheet' ? 'gsheet' : 'app',
            updatedAt: tsToIso(r.updatedAt),
          };
        });
        items.sort((a, b) => `${b.date} ${b.clockIn}`.localeCompare(`${a.date} ${a.clockIn}`));
        cb.onAttendance(items);
      },
      handleErr('attendance')
    )
  );

  // Locations (office branches)
  unsubs.push(
    onSnapshot(
      query(collection(db, 'locations'), limit(100)),
      (snap) => {
        const items: MapLocation[] = snap.docs.map((d) => {
          const r = d.data();
          return {
            id: String(r.id || d.id),
            branchCode: String(r.branchCode || ''),
            name: String(r.name || ''),
            address: String(r.address || ''),
            lat: Number(r.lat || 0),
            lng: Number(r.lng || 0),
            radiusMeters: Number(r.radiusMeters || 150),
            active: Boolean(r.active),
            updatedAt: tsToIso(r.updatedAt),
          };
        });
        items.sort((a, b) => a.name.localeCompare(b.name));
        cb.onLocations(items);
      },
      handleErr('locations')
    )
  );

  // Barcode Logs
  const bcQ = isAdmin
    ? query(collection(db, 'barcode_logs'), limit(200))
    : query(collection(db, 'barcode_logs'), where('email', '==', email), limit(60));
  unsubs.push(
    onSnapshot(
      bcQ,
      (snap) => {
        const items: BarcodeLog[] = snap.docs.map((d) => {
          const r = d.data();
          return {
            id: String(r.id || d.id),
            nik: String(r.nik || ''),
            employeeName: String(r.employeeName || ''),
            email: normalizeEmail(r.email),
            action:
              r.action === 'Scan Pulang' || r.action === 'Cetak Kartu' ? r.action : 'Scan Masuk',
            scannerLabel: String(r.scannerLabel || ''),
            barcodeCode: String(r.barcodeCode || ''),
            status: r.status === 'Gagal' ? 'Gagal' : 'Terverifikasi',
            timestamp: String(r.timestamp || tsToIso(r.createdAt)),
          };
        });
        items.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
        cb.onBarcodeLogs(items);
      },
      handleErr('barcode_logs')
    )
  );

  // Leaves
  const lvQ = isAdmin
    ? query(collection(db, 'leaves'), limit(250))
    : query(collection(db, 'leaves'), where('email', '==', email), limit(60));
  unsubs.push(
    onSnapshot(
      lvQ,
      (snap) => {
        const items: LeaveRequest[] = snap.docs.map((d) => {
          const r = d.data();
          return {
            id: String(r.id || d.id),
            nik: String(r.nik || ''),
            employeeName: String(r.employeeName || ''),
            email: normalizeEmail(r.email),
            division: String(r.division || ''),
            branch: String(r.branch || ''),
            type:
              r.type === 'Keperluan Keluarga' || r.type === 'Tukar Jaga' || r.type === 'Lembur'
                ? r.type
                : 'Sakit',
            startDate: String(r.startDate || ''),
            endDate: String(r.endDate || ''),
            startTime: String(r.startTime || ''),
            endTime: String(r.endTime || ''),
            totalHours: Number(r.totalHours || 0),
            swapName: String(r.swapName || ''),
            swapShift: String(r.swapShift || ''),
            swapVendor: String(r.swapVendor || ''),
            reason: String(r.reason || ''),
            status:
              r.status === 'Disetujui' || r.status === 'Ditolak' ? r.status : 'Menunggu',
            approvedBy: String(r.approvedBy || ''),
            adminNote: String(r.adminNote || ''),
            source: r.source === 'gsheet' ? 'gsheet' : 'app',
            createdAt: tsToIso(r.createdAt),
            updatedAt: tsToIso(r.updatedAt),
          };
        });
        items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        cb.onLeaves(items);
      },
      handleErr('leaves')
    )
  );

  // Shifts
  unsubs.push(
    onSnapshot(
      query(collection(db, 'shifts'), limit(100)),
      (snap) => {
        const items: ShiftSchedule[] = snap.docs.map((d) => {
          const r = d.data();
          return {
            id: String(r.id || d.id),
            code: String(r.code || ''),
            name: String(r.name || ''),
            branch: String(r.branch || ''),
            clockIn: String(r.clockIn || '08:00'),
            clockOut: String(r.clockOut || '17:00'),
            lateToleranceMinutes: Number(r.lateToleranceMinutes ?? 15),
            active: Boolean(r.active),
            note: String(r.note || ''),
            source: r.source === 'gsheet' ? 'gsheet' : 'app',
            updatedAt: tsToIso(r.updatedAt),
          };
        });
        items.sort((a, b) => a.name.localeCompare(b.name));
        cb.onShifts(items);
      },
      handleErr('shifts')
    )
  );

  // Payslips (employees ONLY see Terkirim own payslips)
  const payQ = isAdmin
    ? query(collection(db, 'payslips'), limit(250))
    : query(
        collection(db, 'payslips'),
        where('email', '==', email),
        where('status', '==', 'Terkirim'),
        limit(60)
      );
  unsubs.push(
    onSnapshot(
      payQ,
      (snap) => {
        const items: Payslip[] = snap.docs.map((d) => {
          const r = d.data();
          return {
            id: String(r.id || d.id),
            period: String(r.period || ''),
            paymentDate: String(r.paymentDate || ''),
            nik: String(r.nik || ''),
            employeeName: String(r.employeeName || ''),
            email: normalizeEmail(r.email),
            division: String(r.division || ''),
            position: String(r.position || ''),
            branch: String(r.branch || ''),
            basicSalary: Number(r.basicSalary || 0),
            allowance: Number(r.allowance || 0),
            transportMeal: Number(r.transportMeal || 0),
            overtimePay: Number(r.overtimePay || 0),
            bonus: Number(r.bonus || 0),
            totalEarnings: Number(r.totalEarnings || 0),
            bpjsHealth: Number(r.bpjsHealth || 0),
            bpjsEmployment: Number(r.bpjsEmployment || 0),
            taxPph21: Number(r.taxPph21 || 0),
            otherDeduction: Number(r.otherDeduction || 0),
            totalDeductions: Number(r.totalDeductions || 0),
            netSalary: Number(r.netSalary || 0),
            status: r.status === 'Terkirim' ? 'Terkirim' : 'Draft',
            note: String(r.note || ''),
            createdBy: String(r.createdBy || ''),
            source: r.source === 'gsheet' ? 'gsheet' : 'app',
            createdAt: tsToIso(r.createdAt),
            updatedAt: tsToIso(r.updatedAt),
          };
        });
        items.sort((a, b) => b.period.localeCompare(a.period));
        cb.onPayslips(items);
      },
      handleErr('payslips')
    )
  );

  // Settings (single doc)
  unsubs.push(
    onSnapshot(
      doc(db, 'settings', 'office'),
      (snap) => {
        if (!snap.exists()) return;
        const r = snap.data();
        cb.onSettings({
          companyName: String(r.companyName || 'PT Sigap Karya Bintang Marunda'),
          appSubtitle: String(r.appSubtitle || 'SIKABIMA Enterprise Attendance'),
          shiftStart: String(r.shiftStart || '08:00'),
          shiftEnd: String(r.shiftEnd || '17:00'),
          lateToleranceMinutes: Number(r.lateToleranceMinutes ?? 15),
          defaultRadiusMeters: Number(r.defaultRadiusMeters ?? 150),
          maxAdmins: Number(r.maxAdmins ?? 3),
          maxEmployees: Number(r.maxEmployees ?? 100),
          adminEmails: Array.isArray(r.adminEmails)
            ? r.adminEmails.map((x) => normalizeEmail(String(x))).slice(0, 10)
            : [PRIMARY_OWNER_EMAIL],
          updatedAt: tsToIso(r.updatedAt),
        });
      },
      handleErr('settings/office')
    )
  );

  // Shared Google Sheets backup link (Admin only)
  if (isAdmin) {
    unsubs.push(
      onSnapshot(
        doc(db, 'sheet_links', 'primary'),
        (snap) => {
          if (!snap.exists()) {
            cb.onSheetLink(null);
            return;
          }
          const r = snap.data();
          cb.onSheetLink({
            spreadsheetId: String(r.spreadsheetId || ''),
            title: String(r.title || 'SIKABIMA Spreadsheet'),
            url: String(r.url || ''),
            updatedBy: String(r.updatedBy || ''),
            updatedAt: tsToIso(r.updatedAt),
          });
        },
        handleErr('sheet_links/primary')
      )
    );
  }

  return () => {
    unsubs.forEach((u) => u());
  };
}

// === Payload Builders (100% aligned with firestore.rules) ===
function buildEmployeePayload(emp: Employee) {
  const id = safeId(emp.id, 'emp');
  return {
    id,
    nik: trunc(emp.nik || id, 40),
    name: trunc(emp.name || 'Tanpa Nama', 120),
    email: trunc(normalizeEmail(emp.email), 180),
    phone: trunc(emp.phone, 40),
    division: trunc(emp.division, 80),
    position: trunc(emp.position, 80),
    role: emp.role === 'admin' ? 'admin' : 'karyawan',
    status: emp.status === 'Nonaktif' ? 'Nonaktif' : emp.status === 'Cuti' ? 'Cuti' : 'Aktif',
    shift: trunc(emp.shift, 80),
    branch: trunc(emp.branch, 120),
    barcodeActive: Boolean(emp.barcodeActive),
    barcodeCode: trunc(emp.barcodeCode, 120),
    updatedBy: trunc(emp.updatedBy, 180),
    source: emp.source === 'gsheet' ? 'gsheet' : 'app',
    updatedAt: serverTimestamp(),
  };
}

function buildAccessPayload(emp: Employee) {
  const id = safeId(emp.id, 'emp');
  return {
    empId: id,
    email: trunc(normalizeEmail(emp.email), 180),
    role: emp.role === 'admin' ? 'admin' : 'karyawan',
    status: emp.status === 'Nonaktif' ? 'Nonaktif' : emp.status === 'Cuti' ? 'Cuti' : 'Aktif',
    updatedAt: serverTimestamp(),
  };
}

function buildLocationPayload(loc: MapLocation) {
  const id = safeId(loc.id, 'loc');
  return {
    id,
    branchCode: trunc(loc.branchCode, 40),
    name: trunc(loc.name, 120),
    address: trunc(loc.address, 300),
    lat: Number(loc.lat),
    lng: Number(loc.lng),
    radiusMeters: Math.min(50000, Math.max(5, Number(loc.radiusMeters) || 150)),
    active: Boolean(loc.active),
    updatedAt: serverTimestamp(),
  };
}

function buildShiftPayload(sh: ShiftSchedule) {
  const id = safeId(sh.id, 'sh');
  return {
    id,
    code: trunc(sh.code, 40),
    name: trunc(sh.name, 120),
    branch: trunc(sh.branch, 120),
    clockIn: trunc(sh.clockIn, 16),
    clockOut: trunc(sh.clockOut, 16),
    lateToleranceMinutes: Math.min(240, Math.max(0, Number(sh.lateToleranceMinutes) || 0)),
    active: Boolean(sh.active),
    note: trunc(sh.note, 400),
    source: sh.source === 'gsheet' ? 'gsheet' : 'app',
    updatedAt: serverTimestamp(),
  };
}

function buildSettingsPayload(s: OfficeSettings) {
  return {
    companyName: trunc(s.companyName, 160),
    appSubtitle: trunc(s.appSubtitle, 160),
    shiftStart: trunc(s.shiftStart, 16),
    shiftEnd: trunc(s.shiftEnd, 16),
    lateToleranceMinutes: Math.min(240, Math.max(0, Number(s.lateToleranceMinutes) || 0)),
    defaultRadiusMeters: Math.min(50000, Math.max(5, Number(s.defaultRadiusMeters) || 150)),
    maxAdmins: Number(s.maxAdmins ?? 3),
    maxEmployees: Number(s.maxEmployees ?? 100),
    adminEmails: (s.adminEmails || [PRIMARY_OWNER_EMAIL])
      .map((e) => trunc(normalizeEmail(e), 180))
      .filter(Boolean)
      .slice(0, 10),
    updatedAt: serverTimestamp(),
  };
}

// === CRUD Write Helpers ===
export async function saveEmployeeToFirestore(emp: Employee, prevEmail?: string): Promise<void> {
  const id = safeId(emp.id, 'emp');
  const normEmail = normalizeEmail(emp.email);
  const path = `employees/${id}`;
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'employees', id), buildEmployeePayload(emp));
    if (normEmail) {
      batch.set(doc(db, 'employee_access', emailKey(normEmail)), buildAccessPayload(emp));
    }
    const normPrev = normalizeEmail(prevEmail || '');
    if (normPrev && normPrev !== normEmail && normPrev !== PRIMARY_OWNER_EMAIL) {
      batch.delete(doc(db, 'employee_access', emailKey(normPrev)));
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteEmployeeFromFirestore(emp: Employee): Promise<void> {
  const id = safeId(emp.id, 'emp');
  const normEmail = normalizeEmail(emp.email);
  const path = `employees/${id}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'employees', id));
    if (normEmail && normEmail !== PRIMARY_OWNER_EMAIL) {
      batch.delete(doc(db, 'employee_access', emailKey(normEmail)));
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function createAttendanceInFirestore(
  rec: AttendanceRecord,
  ownerUid: string
): Promise<void> {
  const id = safeId(rec.id, 'att');
  const path = `attendance/${id}`;
  try {
    await setDoc(doc(db, 'attendance', id), {
      id,
      ownerUid: trunc(ownerUid, 128),
      nik: trunc(rec.nik, 40),
      employeeName: trunc(rec.employeeName || 'Tanpa Nama', 120),
      email: trunc(normalizeEmail(rec.email), 180),
      division: trunc(rec.division, 80),
      date: trunc(rec.date, 10),
      clockIn: trunc(rec.clockIn, 16),
      clockOut: trunc(rec.clockOut, 16),
      method: rec.method,
      status: rec.status,
      locationLabel: trunc(rec.locationLabel, 160),
      lat: optNum(rec.lat),
      lng: optNum(rec.lng),
      distanceMeters: optNum(rec.distanceMeters),
      inGeofence: Boolean(rec.inGeofence),
      barcodeVerified: Boolean(rec.barcodeVerified),
      note: trunc(rec.note, 500),
      source: rec.source === 'gsheet' ? 'gsheet' : 'app',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateAttendanceClockOutInFirestore(
  recordId: string,
  clockOut: string,
  note: string
): Promise<void> {
  const id = safeId(recordId, 'att');
  const path = `attendance/${id}`;
  try {
    await updateDoc(doc(db, 'attendance', id), {
      clockOut: trunc(clockOut, 16),
      note: trunc(note, 500),
      source: 'app',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function saveAttendanceAdminInFirestore(
  rec: AttendanceRecord,
  ownerUid: string,
  isExisting: boolean
): Promise<void> {
  const id = safeId(rec.id, 'att');
  const path = `attendance/${id}`;
  try {
    if (!isExisting) {
      await createAttendanceInFirestore(rec, ownerUid);
      return;
    }
    await updateDoc(doc(db, 'attendance', id), {
      nik: trunc(rec.nik, 40),
      employeeName: trunc(rec.employeeName || 'Tanpa Nama', 120),
      email: trunc(normalizeEmail(rec.email), 180),
      division: trunc(rec.division, 80),
      date: trunc(rec.date, 10),
      clockIn: trunc(rec.clockIn, 16),
      clockOut: trunc(rec.clockOut, 16),
      method: rec.method,
      status: rec.status,
      locationLabel: trunc(rec.locationLabel, 160),
      lat: optNum(rec.lat),
      lng: optNum(rec.lng),
      distanceMeters: optNum(rec.distanceMeters),
      inGeofence: Boolean(rec.inGeofence),
      barcodeVerified: Boolean(rec.barcodeVerified),
      note: trunc(rec.note, 500),
      source: rec.source === 'gsheet' ? 'gsheet' : 'app',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteAttendanceFromFirestore(recordId: string): Promise<void> {
  const id = safeId(recordId, 'att');
  try {
    await deleteDoc(doc(db, 'attendance', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `attendance/${id}`);
  }
}

export async function saveLocationToFirestore(loc: MapLocation): Promise<void> {
  const id = safeId(loc.id, 'loc');
  try {
    await setDoc(doc(db, 'locations', id), buildLocationPayload(loc));
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `locations/${id}`);
  }
}

export async function deleteLocationFromFirestore(locId: string): Promise<void> {
  const id = safeId(locId, 'loc');
  try {
    await deleteDoc(doc(db, 'locations', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `locations/${id}`);
  }
}

export async function clearAllLocationsInFirestore(locIds: string[]): Promise<void> {
  try {
    const batch = writeBatch(db);
    locIds.forEach((rawId) => {
      batch.delete(doc(db, 'locations', safeId(rawId, 'loc')));
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, 'locations');
  }
}

export async function saveBarcodeLogToFirestore(log: BarcodeLog, ownerUid: string): Promise<void> {
  const id = safeId(log.id, 'bc');
  try {
    await setDoc(doc(db, 'barcode_logs', id), {
      id,
      ownerUid: trunc(ownerUid, 128),
      nik: trunc(log.nik, 40),
      employeeName: trunc(log.employeeName || 'Tanpa Nama', 120),
      email: trunc(normalizeEmail(log.email), 180),
      action: log.action,
      scannerLabel: trunc(log.scannerLabel, 200),
      barcodeCode: trunc(log.barcodeCode, 200),
      status: log.status,
      timestamp: trunc(log.timestamp, 64),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `barcode_logs/${id}`);
  }
}

export async function createLeaveInFirestore(
  leave: LeaveRequest,
  ownerUid: string
): Promise<void> {
  const id = safeId(leave.id, 'lv');
  try {
    await setDoc(doc(db, 'leaves', id), {
      id,
      ownerUid: trunc(ownerUid, 128),
      nik: trunc(leave.nik, 40),
      employeeName: trunc(leave.employeeName || 'Tanpa Nama', 120),
      email: trunc(normalizeEmail(leave.email), 180),
      division: trunc(leave.division, 80),
      branch: trunc(leave.branch, 120),
      type: leave.type,
      startDate: trunc(leave.startDate, 10),
      endDate: trunc(leave.endDate, 10),
      startTime: trunc(leave.startTime, 16),
      endTime: trunc(leave.endTime, 16),
      totalHours: Number(leave.totalHours || 0),
      swapName: trunc(leave.swapName, 120),
      swapShift: trunc(leave.swapShift, 80),
      swapVendor: trunc(leave.swapVendor, 120),
      reason: trunc(leave.reason, 600),
      status: leave.status,
      approvedBy: trunc(leave.approvedBy, 180),
      adminNote: trunc(leave.adminNote, 400),
      source: leave.source === 'gsheet' ? 'gsheet' : 'app',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `leaves/${id}`);
  }
}

export async function updateLeaveInFirestore(leave: LeaveRequest): Promise<void> {
  const id = safeId(leave.id, 'lv');
  try {
    await updateDoc(doc(db, 'leaves', id), {
      nik: trunc(leave.nik, 40),
      employeeName: trunc(leave.employeeName || 'Tanpa Nama', 120),
      email: trunc(normalizeEmail(leave.email), 180),
      division: trunc(leave.division, 80),
      branch: trunc(leave.branch, 120),
      type: leave.type,
      startDate: trunc(leave.startDate, 10),
      endDate: trunc(leave.endDate, 10),
      startTime: trunc(leave.startTime, 16),
      endTime: trunc(leave.endTime, 16),
      totalHours: Number(leave.totalHours || 0),
      swapName: trunc(leave.swapName, 120),
      swapShift: trunc(leave.swapShift, 80),
      swapVendor: trunc(leave.swapVendor, 120),
      reason: trunc(leave.reason, 600),
      status: leave.status,
      approvedBy: trunc(leave.approvedBy, 180),
      adminNote: trunc(leave.adminNote, 400),
      source: leave.source === 'gsheet' ? 'gsheet' : 'app',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `leaves/${id}`);
  }
}

export async function deleteLeaveFromFirestore(leaveId: string): Promise<void> {
  const id = safeId(leaveId, 'lv');
  try {
    await deleteDoc(doc(db, 'leaves', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `leaves/${id}`);
  }
}

export async function saveShiftToFirestore(sh: ShiftSchedule): Promise<void> {
  const id = safeId(sh.id, 'sh');
  try {
    await setDoc(doc(db, 'shifts', id), buildShiftPayload(sh));
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `shifts/${id}`);
  }
}

export async function deleteShiftFromFirestore(shiftId: string): Promise<void> {
  const id = safeId(shiftId, 'sh');
  try {
    await deleteDoc(doc(db, 'shifts', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `shifts/${id}`);
  }
}

export async function savePayslipToFirestore(
  p: Payslip,
  isExisting: boolean
): Promise<void> {
  const id = safeId(p.id, 'pay');
  const fields = {
    period: trunc(p.period, 7),
    paymentDate: trunc(p.paymentDate, 10),
    nik: trunc(p.nik, 40),
    employeeName: trunc(p.employeeName || 'Tanpa Nama', 120),
    email: trunc(normalizeEmail(p.email), 180),
    division: trunc(p.division, 80),
    position: trunc(p.position, 80),
    branch: trunc(p.branch, 120),
    basicSalary: Number(p.basicSalary || 0),
    allowance: Number(p.allowance || 0),
    transportMeal: Number(p.transportMeal || 0),
    overtimePay: Number(p.overtimePay || 0),
    bonus: Number(p.bonus || 0),
    totalEarnings: Number(p.totalEarnings || 0),
    bpjsHealth: Number(p.bpjsHealth || 0),
    bpjsEmployment: Number(p.bpjsEmployment || 0),
    taxPph21: Number(p.taxPph21 || 0),
    otherDeduction: Number(p.otherDeduction || 0),
    totalDeductions: Number(p.totalDeductions || 0),
    netSalary: Number(p.netSalary || 0),
    status: p.status === 'Terkirim' ? 'Terkirim' : 'Draft',
    note: trunc(p.note, 500),
    createdBy: trunc(p.createdBy, 180),
    source: p.source === 'gsheet' ? 'gsheet' : 'app',
    updatedAt: serverTimestamp(),
  };
  try {
    if (isExisting) {
      await updateDoc(doc(db, 'payslips', id), fields);
    } else {
      await setDoc(doc(db, 'payslips', id), {
        id,
        ...fields,
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `payslips/${id}`);
  }
}

export async function deletePayslipFromFirestore(payslipId: string): Promise<void> {
  const id = safeId(payslipId, 'pay');
  try {
    await deleteDoc(doc(db, 'payslips', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `payslips/${id}`);
  }
}

export async function saveSettingsToFirestore(settings: OfficeSettings): Promise<void> {
  try {
    await setDoc(doc(db, 'settings', 'office'), buildSettingsPayload(settings));
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'settings/office');
  }
}

export async function saveSheetLinkToFirestore(link: {
  spreadsheetId: string;
  title: string;
  url: string;
  updatedBy: string;
}): Promise<void> {
  try {
    await setDoc(doc(db, 'sheet_links', 'primary'), {
      spreadsheetId: trunc(link.spreadsheetId, 128),
      title: trunc(link.title, 200),
      url: trunc(link.url, 400),
      updatedBy: trunc(normalizeEmail(link.updatedBy), 180),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'sheet_links/primary');
  }
}

export async function deleteSheetLinkFromFirestore(): Promise<void> {
  try {
    await deleteDoc(doc(db, 'sheet_links', 'primary'));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, 'sheet_links/primary');
  }
}

export async function importSnapshotToFirestore(
  snapshot: AppDataSnapshot,
  ownerUid: string
): Promise<number> {
  const ops: ((batch: ReturnType<typeof writeBatch>) => void)[] = [];

  snapshot.employees.forEach((emp) => {
    const id = safeId(emp.id, 'emp');
    ops.push((b) => b.set(doc(db, 'employees', id), buildEmployeePayload(emp)));
    const normEmail = normalizeEmail(emp.email);
    if (normEmail) {
      ops.push((b) =>
        b.set(doc(db, 'employee_access', emailKey(normEmail)), buildAccessPayload(emp))
      );
    }
  });

  snapshot.mapLocations.forEach((loc) => {
    const id = safeId(loc.id, 'loc');
    ops.push((b) => b.set(doc(db, 'locations', id), buildLocationPayload(loc)));
  });

  snapshot.shifts.forEach((sh) => {
    const id = safeId(sh.id, 'sh');
    ops.push((b) => b.set(doc(db, 'shifts', id), buildShiftPayload(sh)));
  });

  snapshot.attendance.forEach((rec) => {
    const id = safeId(rec.id, 'att');
    ops.push((b) =>
      b.set(doc(db, 'attendance', id), {
        id,
        ownerUid: trunc(ownerUid, 128),
        nik: trunc(rec.nik, 40),
        employeeName: trunc(rec.employeeName || 'Tanpa Nama', 120),
        email: trunc(normalizeEmail(rec.email), 180),
        division: trunc(rec.division, 80),
        date: trunc(rec.date, 10),
        clockIn: trunc(rec.clockIn, 16),
        clockOut: trunc(rec.clockOut, 16),
        method: rec.method,
        status: rec.status,
        locationLabel: trunc(rec.locationLabel, 160),
        lat: optNum(rec.lat),
        lng: optNum(rec.lng),
        distanceMeters: optNum(rec.distanceMeters),
        inGeofence: Boolean(rec.inGeofence),
        barcodeVerified: Boolean(rec.barcodeVerified),
        note: trunc(rec.note, 500),
        source: 'gsheet',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  });

  snapshot.barcodeLogs.forEach((log) => {
    const id = safeId(log.id, 'bc');
    ops.push((b) =>
      b.set(doc(db, 'barcode_logs', id), {
        id,
        ownerUid: trunc(ownerUid, 128),
        nik: trunc(log.nik, 40),
        employeeName: trunc(log.employeeName || 'Tanpa Nama', 120),
        email: trunc(normalizeEmail(log.email), 180),
        action: log.action,
        scannerLabel: trunc(log.scannerLabel, 200),
        barcodeCode: trunc(log.barcodeCode, 200),
        status: log.status,
        timestamp: trunc(log.timestamp, 64),
        createdAt: serverTimestamp(),
      })
    );
  });

  snapshot.leaves.forEach((lv) => {
    const id = safeId(lv.id, 'lv');
    ops.push((b) =>
      b.set(doc(db, 'leaves', id), {
        id,
        ownerUid: trunc(ownerUid, 128),
        nik: trunc(lv.nik, 40),
        employeeName: trunc(lv.employeeName || 'Tanpa Nama', 120),
        email: trunc(normalizeEmail(lv.email), 180),
        division: trunc(lv.division, 80),
        branch: trunc(lv.branch, 120),
        type: lv.type,
        startDate: trunc(lv.startDate, 10),
        endDate: trunc(lv.endDate, 10),
        startTime: trunc(lv.startTime, 16),
        endTime: trunc(lv.endTime, 16),
        totalHours: Number(lv.totalHours || 0),
        swapName: trunc(lv.swapName, 120),
        swapShift: trunc(lv.swapShift, 80),
        swapVendor: trunc(lv.swapVendor, 120),
        reason: trunc(lv.reason, 600),
        status: lv.status,
        approvedBy: trunc(lv.approvedBy, 180),
        adminNote: trunc(lv.adminNote, 400),
        source: 'gsheet',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  });

  snapshot.payslips.forEach((p) => {
    const id = safeId(p.id, 'pay');
    ops.push((b) =>
      b.set(doc(db, 'payslips', id), {
        id,
        period: trunc(p.period, 7),
        paymentDate: trunc(p.paymentDate, 10),
        nik: trunc(p.nik, 40),
        employeeName: trunc(p.employeeName || 'Tanpa Nama', 120),
        email: trunc(normalizeEmail(p.email), 180),
        division: trunc(p.division, 80),
        position: trunc(p.position, 80),
        branch: trunc(p.branch, 120),
        basicSalary: Number(p.basicSalary || 0),
        allowance: Number(p.allowance || 0),
        transportMeal: Number(p.transportMeal || 0),
        overtimePay: Number(p.overtimePay || 0),
        bonus: Number(p.bonus || 0),
        totalEarnings: Number(p.totalEarnings || 0),
        bpjsHealth: Number(p.bpjsHealth || 0),
        bpjsEmployment: Number(p.bpjsEmployment || 0),
        taxPph21: Number(p.taxPph21 || 0),
        otherDeduction: Number(p.otherDeduction || 0),
        totalDeductions: Number(p.totalDeductions || 0),
        netSalary: Number(p.netSalary || 0),
        status: p.status === 'Terkirim' ? 'Terkirim' : 'Draft',
        note: trunc(p.note, 500),
        createdBy: trunc(p.createdBy, 180),
        source: 'gsheet',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  });

  ops.push((b) => b.set(doc(db, 'settings', 'office'), buildSettingsPayload(snapshot.settings)));

  try {
    const CHUNK = 350;
    for (let i = 0; i < ops.length; i += CHUNK) {
      const batch = writeBatch(db);
      ops.slice(i, i + CHUNK).forEach((fn) => fn(batch));
      await batch.commit();
    }
    return ops.length;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'batch_import');
  }
}
