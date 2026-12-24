import {
  AppDataSnapshot,
  AttendanceMethod,
  AttendanceRecord,
  AttendanceStatus,
  Employee,
  EmployeeStatus,
  BarcodeLog,
  LeaveRequest,
  LeaveStatus,
  LeaveType,
  MapLocation,
  OfficeSettings,
  Payslip,
  PayslipStatus,
  SheetConnection,
  SheetTabInfo,
  ShiftSchedule,
  SyncDiffSummary,
  UserRole,
} from '../types/attendance';

export const SHEETS_API_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';

export const TAB_NAMES = {
  ATTENDANCE: 'Absensi',
  EMPLOYEES: 'Karyawan',
  LOCATIONS: 'Lokasi_Map',
  BARCODE: 'Log_Barcode',
  LEAVE: 'Cuti_Izin',
  SHIFTS: 'Jadwal_Shift',
  PAYSLIPS: 'Slip_Gaji',
  SETTINGS: 'Pengaturan',
} as const;

export const HEADERS = {
  ATTENDANCE: [
    'ID',
    'NIK',
    'Nama_Karyawan',
    'Email',
    'Divisi',
    'Tanggal',
    'Jam_Masuk',
    'Jam_Pulang',
    'Metode',
    'Status',
    'Lokasi',
    'Lat',
    'Lng',
    'Jarak_Meter',
    'Dalam_Radius',
    'Barcode_Valid',
    'Catatan',
    'Updated_At',
    'Sumber',
  ],
  EMPLOYEES: [
    'ID',
    'NIK',
    'Nama',
    'Email',
    'Telepon',
    'Divisi',
    'Jabatan',
    'Role',
    'Status',
    'Shift',
    'Barcode_Aktif',
    'Kode_Barcode',
    'Updated_At',
    'Updated_By',
    'Sumber',
    'Kantor_Cabang',
  ],
  LOCATIONS: [
    'ID',
    'Nama_Lokasi',
    'Alamat',
    'Lat',
    'Lng',
    'Radius_Meter',
    'Aktif',
    'Updated_At',
    'Kode_Cabang',
  ],
  BARCODE: [
    'ID',
    'NIK',
    'Nama_Karyawan',
    'Email',
    'Aksi',
    'Scanner',
    'Kode_Barcode',
    'Status',
    'Timestamp',
  ],
  LEAVE: [
    'ID',
    'NIK',
    'Nama_Karyawan',
    'Email',
    'Divisi',
    'Kantor_Cabang',
    'Jenis',
    'Tanggal_Mulai',
    'Tanggal_Selesai',
    'Jam_Mulai',
    'Jam_Selesai',
    'Total_Jam',
    'Nama_Pengganti',
    'Shift_Tukar',
    'Vendor',
    'Keterangan',
    'Status',
    'Disetujui_Oleh',
    'Catatan_Admin',
    'Created_At',
    'Updated_At',
    'Sumber',
  ],
  SHIFTS: [
    'ID',
    'Kode_Shift',
    'Nama_Shift',
    'Jam_Masuk',
    'Jam_Pulang',
    'Toleransi_Menit',
    'Aktif',
    'Keterangan',
    'Updated_At',
    'Sumber',
    'Kantor_Cabang',
  ],
  PAYSLIPS: [
    'ID',
    'Periode',
    'Tanggal_Bayar',
    'NIK',
    'Nama_Karyawan',
    'Email',
    'Divisi',
    'Jabatan',
    'Kantor_Cabang',
    'Gaji_Pokok',
    'Tunjangan',
    'Transport_Makan',
    'Lembur',
    'Bonus',
    'Total_Pendapatan',
    'Pot_BPJS_Kes',
    'Pot_BPJS_TK',
    'Pot_PPh21',
    'Pot_Lain',
    'Total_Potongan',
    'Gaji_Bersih',
    'Status',
    'Catatan',
    'Dibuat_Oleh',
    'Created_At',
    'Updated_At',
    'Sumber',
  ],
  SETTINGS: ['Kunci', 'Nilai', 'Keterangan', 'Updated_At'],
};

export class SheetsApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export function extractSpreadsheetId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (match && match[1]) return match[1];
  if (/^[a-zA-Z0-9-_]{20,}$/.test(trimmed)) return trimmed;
  return null;
}

async function sheetsFetch<T>(url: string, token: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(init.headers || {}),
    },
  });

  if (res.status === 401) {
    throw new SheetsApiError(
      'Sesi Google telah berakhir. Silakan masuk kembali dengan akun Google Anda.',
      401
    );
  }

  if (!res.ok) {
    let msg = `Permintaan Google Sheets gagal (${res.status})`;
    try {
      const errBody = await res.json();
      if (errBody?.error?.message) {
        msg = errBody.error.message;
      }
    } catch {
      // ignore json parse error
    }
    throw new SheetsApiError(msg, res.status);
  }

  return (await res.json()) as T;
}

export async function getSpreadsheetMeta(
  token: string,
  spreadsheetId: string
): Promise<{ title: string; url: string; tabs: SheetTabInfo[] }> {
  const data = await sheetsFetch<{
    properties: { title: string };
    spreadsheetUrl?: string;
    sheets?: {
      properties: {
        sheetId: number;
        title: string;
        gridProperties?: { rowCount?: number; columnCount?: number };
      };
    }[];
  }>(
    `${SHEETS_API_BASE}/${encodeURIComponent(
      spreadsheetId
    )}?fields=properties.title,spreadsheetUrl,sheets(properties(sheetId,title,gridProperties))`,
    token
  );

  const tabs: SheetTabInfo[] = (data.sheets || []).map((s) => ({
    sheetId: s.properties.sheetId,
    title: s.properties.title,
    rowCount: s.properties.gridProperties?.rowCount ?? 0,
    columnCount: s.properties.gridProperties?.columnCount ?? 0,
  }));

  return {
    title: data.properties?.title || 'SIKABIMA Spreadsheet',
    url:
      data.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
    tabs,
  };
}

export async function ensureRequiredTabs(
  token: string,
  spreadsheetId: string
): Promise<SheetTabInfo[]> {
  const meta = await getSpreadsheetMeta(token, spreadsheetId);
  const existingTitles = new Set(meta.tabs.map((t) => t.title));
  const missing = Object.values(TAB_NAMES).filter((name) => !existingTitles.has(name));

  if (missing.length > 0) {
    await sheetsFetch(`${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}:batchUpdate`, token, {
      method: 'POST',
      body: JSON.stringify({
        requests: missing.map((title) => ({
          addSheet: {
            properties: {
              title,
              gridProperties: { rowCount: 250, columnCount: 28, frozenRowCount: 1 },
            },
          },
        })),
      }),
    });

    // Seed header rows on newly added tabs
    const dataPayload = missing.map((tab) => {
      let header: string[] = [];
      if (tab === TAB_NAMES.ATTENDANCE) header = HEADERS.ATTENDANCE;
      if (tab === TAB_NAMES.EMPLOYEES) header = HEADERS.EMPLOYEES;
      if (tab === TAB_NAMES.LOCATIONS) header = HEADERS.LOCATIONS;
      if (tab === TAB_NAMES.BARCODE) header = HEADERS.BARCODE;
      if (tab === TAB_NAMES.LEAVE) header = HEADERS.LEAVE;
      if (tab === TAB_NAMES.SHIFTS) header = HEADERS.SHIFTS;
      if (tab === TAB_NAMES.PAYSLIPS) header = HEADERS.PAYSLIPS;
      if (tab === TAB_NAMES.SETTINGS) header = HEADERS.SETTINGS;
      return {
        range: `'${tab}'!A1`,
        values: [header],
      };
    });

    await sheetsFetch(
      `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
      token,
      {
        method: 'POST',
        body: JSON.stringify({
          valueInputOption: 'USER_ENTERED',
          data: dataPayload,
        }),
      }
    );
  }

  const updated = await getSpreadsheetMeta(token, spreadsheetId);
  return updated.tabs;
}

export async function createSikabimaSpreadsheet(
  token: string,
  title: string,
  initialData: AppDataSnapshot
): Promise<SheetConnection> {
  const tabDefs = [
    { title: TAB_NAMES.ATTENDANCE, cols: HEADERS.ATTENDANCE.length },
    { title: TAB_NAMES.EMPLOYEES, cols: HEADERS.EMPLOYEES.length },
    { title: TAB_NAMES.LOCATIONS, cols: HEADERS.LOCATIONS.length },
    { title: TAB_NAMES.BARCODE, cols: HEADERS.BARCODE.length },
    { title: TAB_NAMES.LEAVE, cols: HEADERS.LEAVE.length },
    { title: TAB_NAMES.SHIFTS, cols: HEADERS.SHIFTS.length },
    { title: TAB_NAMES.PAYSLIPS, cols: HEADERS.PAYSLIPS.length },
    { title: TAB_NAMES.SETTINGS, cols: HEADERS.SETTINGS.length },
  ];

  const created = await sheetsFetch<{
    spreadsheetId: string;
    spreadsheetUrl: string;
    properties: { title: string };
    sheets: { properties: { sheetId: number; title: string; gridProperties?: { rowCount?: number; columnCount?: number } } }[];
  }>(SHEETS_API_BASE, token, {
    method: 'POST',
    body: JSON.stringify({
      properties: { title },
      sheets: tabDefs.map((t, index) => ({
        properties: {
          sheetId: index + 1,
          title: t.title,
          gridProperties: {
            rowCount: Math.max(250, t.title === TAB_NAMES.EMPLOYEES ? 150 : 250),
            columnCount: Math.max(t.cols + 2, 10),
            frozenRowCount: 1,
          },
          tabColorStyle: {
            rgbColor: { red: 0.83, green: 0.69, blue: 0.22 },
          },
        },
      })),
    }),
  });

  // Format header rows in Obsidian Black + Gold text
  await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(created.spreadsheetId)}:batchUpdate`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        requests: tabDefs.map((t, index) => ({
          repeatCell: {
            range: {
              sheetId: index + 1,
              startRowIndex: 0,
              endRowIndex: 1,
              startColumnIndex: 0,
              endColumnIndex: t.cols,
            },
            cell: {
              userEnteredFormat: {
                backgroundColor: { red: 0.06, green: 0.06, blue: 0.05 },
                textFormat: {
                  foregroundColor: { red: 0.96, green: 0.82, blue: 0.38 },
                  bold: true,
                  fontSize: 10,
                },
                horizontalAlignment: 'LEFT',
                verticalAlignment: 'MIDDLE',
              },
            },
            fields: 'userEnteredFormat(backgroundColor,textFormat,horizontalAlignment,verticalAlignment)',
          },
        })),
      }),
    }
  );

  // Push initial headers + data
  await pushAllDataToSheet(token, created.spreadsheetId, initialData);

  const meta = await getSpreadsheetMeta(token, created.spreadsheetId);
  return {
    spreadsheetId: created.spreadsheetId,
    title: meta.title,
    url: meta.url,
    tabs: meta.tabs,
    lastSyncedAt: new Date().toISOString(),
    lastSyncDirection: 'push',
    autoSyncEnabled: true,
  };
}

function toBool(v: string | undefined): boolean {
  const s = String(v || '').trim().toLowerCase();
  return s === 'true' || s === 'ya' || s === 'yes' || s === '1' || s === 'aktif';
}

function toNumOrNull(v: string | undefined): number | null {
  if (v === undefined || v === null || String(v).trim() === '') return null;
  const n = Number(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

function employeesToRows(employees: Employee[]): (string | number | boolean)[][] {
  return [
    HEADERS.EMPLOYEES,
    ...employees.map((e) => [
      e.id,
      e.nik,
      e.name,
      e.email,
      e.phone,
      e.division,
      e.position,
      e.role,
      e.status,
      e.shift,
      e.barcodeActive ? 'Ya' : 'Tidak',
      e.barcodeCode || e.nik,
      e.updatedAt,
      e.updatedBy,
      e.source,
      e.branch || '',
    ]),
  ];
}

function attendanceToRows(records: AttendanceRecord[]): (string | number | boolean)[][] {
  return [
    HEADERS.ATTENDANCE,
    ...records.map((r) => [
      r.id,
      r.nik,
      r.employeeName,
      r.email,
      r.division,
      r.date,
      r.clockIn,
      r.clockOut,
      r.method,
      r.status,
      r.locationLabel,
      r.lat ?? '',
      r.lng ?? '',
      r.distanceMeters ?? '',
      r.inGeofence ? 'Ya' : 'Luar Radius',
      r.barcodeVerified ? 'Ya' : 'Tidak',
      r.note,
      r.updatedAt,
      r.source,
    ]),
  ];
}

function locationsToRows(locations: MapLocation[]): (string | number | boolean)[][] {
  return [
    HEADERS.LOCATIONS,
    ...locations.map((l) => [
      l.id,
      l.name,
      l.address,
      l.lat,
      l.lng,
      l.radiusMeters,
      l.active ? 'Aktif' : 'Nonaktif',
      l.updatedAt,
      l.branchCode || '',
    ]),
  ];
}

function barcodeToRows(logs: BarcodeLog[]): (string | number | boolean)[][] {
  return [
    HEADERS.BARCODE,
    ...logs.map((b) => [
      b.id,
      b.nik,
      b.employeeName,
      b.email,
      b.action,
      b.scannerLabel,
      b.barcodeCode,
      b.status,
      b.timestamp,
    ]),
  ];
}

function leavesToRows(leaves: LeaveRequest[]): (string | number | boolean)[][] {
  return [
    HEADERS.LEAVE,
    ...leaves.map((l) => [
      l.id,
      l.nik,
      l.employeeName,
      l.email,
      l.division,
      l.branch,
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
      l.createdAt,
      l.updatedAt,
      l.source,
    ]),
  ];
}

function shiftsToRows(shifts: ShiftSchedule[]): (string | number | boolean)[][] {
  return [
    HEADERS.SHIFTS,
    ...shifts.map((sh) => [
      sh.id,
      sh.code,
      sh.name,
      sh.clockIn,
      sh.clockOut,
      sh.lateToleranceMinutes,
      sh.active ? 'Aktif' : 'Nonaktif',
      sh.note,
      sh.updatedAt,
      sh.source,
      sh.branch || '',
    ]),
  ];
}

function payslipsToRows(payslips: Payslip[]): (string | number | boolean)[][] {
  return [
    HEADERS.PAYSLIPS,
    ...payslips.map((p) => [
      p.id,
      p.period,
      p.paymentDate,
      p.nik,
      p.employeeName,
      p.email,
      p.division,
      p.position,
      p.branch,
      p.basicSalary,
      p.allowance,
      p.transportMeal,
      p.overtimePay,
      p.bonus,
      p.totalEarnings,
      p.bpjsHealth,
      p.bpjsEmployment,
      p.taxPph21,
      p.otherDeduction,
      p.totalDeductions,
      p.netSalary,
      p.status,
      p.note,
      p.createdBy,
      p.createdAt,
      p.updatedAt,
      p.source,
    ]),
  ];
}

function settingsToRows(s: OfficeSettings): (string | number | boolean)[][] {
  const ts = s.updatedAt || new Date().toISOString();
  return [
    HEADERS.SETTINGS,
    ['companyName', s.companyName, 'Nama perusahaan', ts],
    ['appSubtitle', s.appSubtitle, 'Subjudul aplikasi', ts],
    ['shiftStart', s.shiftStart, 'Jam masuk kerja (HH:mm WIB)', ts],
    ['shiftEnd', s.shiftEnd, 'Jam pulang kerja (HH:mm WIB)', ts],
    ['lateToleranceMinutes', s.lateToleranceMinutes, 'Toleransi keterlambatan (menit)', ts],
    ['defaultRadiusMeters', s.defaultRadiusMeters, 'Radius geofence default (meter)', ts],
    ['maxAdmins', s.maxAdmins, 'Kuota maksimum admin', ts],
    ['maxEmployees', s.maxEmployees, 'Kapasitas maksimum karyawan', ts],
    ['adminEmails', s.adminEmails.join(', '), 'Daftar email Admin (pisahkan dengan koma)', ts],
  ];
}

export async function pushAllDataToSheet(
  token: string,
  spreadsheetId: string,
  data: AppDataSnapshot
): Promise<number> {
  await ensureRequiredTabs(token, spreadsheetId);

  const ranges = [
    `'${TAB_NAMES.ATTENDANCE}'!A:S`,
    `'${TAB_NAMES.EMPLOYEES}'!A:P`,
    `'${TAB_NAMES.LOCATIONS}'!A:I`,
    `'${TAB_NAMES.BARCODE}'!A:I`,
    `'${TAB_NAMES.LEAVE}'!A:V`,
    `'${TAB_NAMES.SHIFTS}'!A:K`,
    `'${TAB_NAMES.PAYSLIPS}'!A:AA`,
    `'${TAB_NAMES.SETTINGS}'!A:D`,
  ];

  await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values:batchClear`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({ ranges }),
    }
  );

  const batchData = [
    { range: `'${TAB_NAMES.ATTENDANCE}'!A1`, values: attendanceToRows(data.attendance) },
    { range: `'${TAB_NAMES.EMPLOYEES}'!A1`, values: employeesToRows(data.employees) },
    { range: `'${TAB_NAMES.LOCATIONS}'!A1`, values: locationsToRows(data.mapLocations) },
    { range: `'${TAB_NAMES.BARCODE}'!A1`, values: barcodeToRows(data.barcodeLogs) },
    { range: `'${TAB_NAMES.LEAVE}'!A1`, values: leavesToRows(data.leaves) },
    { range: `'${TAB_NAMES.SHIFTS}'!A1`, values: shiftsToRows(data.shifts) },
    { range: `'${TAB_NAMES.PAYSLIPS}'!A1`, values: payslipsToRows(data.payslips) },
    { range: `'${TAB_NAMES.SETTINGS}'!A1`, values: settingsToRows(data.settings) },
  ];

  await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: batchData,
      }),
    }
  );

  return (
    data.attendance.length +
    data.employees.length +
    data.mapLocations.length +
    data.barcodeLogs.length +
    data.leaves.length +
    data.shifts.length +
    data.payslips.length +
    9
  );
}

export async function appendPayslipRowToSheet(
  token: string,
  spreadsheetId: string,
  payslip: Payslip
): Promise<void> {
  const row = payslipsToRows([payslip])[1];
  await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(`'${TAB_NAMES.PAYSLIPS}'!A:AA`)}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({ values: [row] }),
    }
  );
}

export async function appendLeaveRowToSheet(
  token: string,
  spreadsheetId: string,
  leave: LeaveRequest
): Promise<void> {
  const row = leavesToRows([leave])[1];
  await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(`'${TAB_NAMES.LEAVE}'!A:V`)}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({ values: [row] }),
    }
  );
}

export async function appendAttendanceRowToSheet(
  token: string,
  spreadsheetId: string,
  record: AttendanceRecord
): Promise<void> {
  const row = attendanceToRows([record])[1];
  const doAppend = () =>
    sheetsFetch(
      `${SHEETS_API_BASE}/${encodeURIComponent(
        spreadsheetId
      )}/values/${encodeURIComponent(`'${TAB_NAMES.ATTENDANCE}'!A:S`)}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
      token,
      {
        method: 'POST',
        body: JSON.stringify({ values: [row] }),
      }
    );
  try {
    await doAppend();
  } catch (err) {
    if (err instanceof SheetsApiError && err.status === 400) {
      await ensureRequiredTabs(token, spreadsheetId);
      await doAppend();
      return;
    }
    throw err;
  }
}

export async function appendBarcodeRowToSheet(
  token: string,
  spreadsheetId: string,
  log: BarcodeLog
): Promise<void> {
  const row = barcodeToRows([log])[1];
  const doAppend = () =>
    sheetsFetch(
      `${SHEETS_API_BASE}/${encodeURIComponent(
        spreadsheetId
      )}/values/${encodeURIComponent(`'${TAB_NAMES.BARCODE}'!A:I`)}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
      token,
      {
        method: 'POST',
        body: JSON.stringify({ values: [row] }),
      }
    );
  try {
    await doAppend();
  } catch (err) {
    if (err instanceof SheetsApiError && err.status === 400) {
      await ensureRequiredTabs(token, spreadsheetId);
      await doAppend();
      return;
    }
    throw err;
  }
}

export async function updateAttendanceRowInSheet(
  token: string,
  spreadsheetId: string,
  record: AttendanceRecord
): Promise<void> {
  const rowValues = attendanceToRows([record])[1];
  const colRes = await sheetsFetch<{ values?: string[][] }>(
    `${SHEETS_API_BASE}/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(`'${TAB_NAMES.ATTENDANCE}'!A:A`)}`,
    token
  );
  const rows = colRes.values || [];
  const rowIdx = rows.findIndex((r, i) => i > 0 && String(r?.[0] || '').trim() === record.id);
  if (rowIdx === -1) {
    await appendAttendanceRowToSheet(token, spreadsheetId, record);
    return;
  }
  const sheetRowNumber = rowIdx + 1;
  await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(`'${TAB_NAMES.ATTENDANCE}'!A${sheetRowNumber}:S${sheetRowNumber}`)}?valueInputOption=USER_ENTERED`,
    token,
    {
      method: 'PUT',
      body: JSON.stringify({ values: [rowValues] }),
    }
  );
}

export async function pullAllDataFromSheet(
  token: string,
  spreadsheetId: string,
  fallbackSettings: OfficeSettings,
  options?: { skipEnsureTabs?: boolean }
): Promise<AppDataSnapshot> {
  if (!options?.skipEnsureTabs) {
    await ensureRequiredTabs(token, spreadsheetId);
  }

  const queryParams = Object.values(TAB_NAMES)
    .map((tab) => `ranges=${encodeURIComponent(`'${tab}'!A1:AA5000`)}`)
    .join('&');

  let res: { valueRanges?: { range: string; values?: string[][] }[] };
  try {
    res = await sheetsFetch<{
      valueRanges?: { range: string; values?: string[][] }[];
    }>(`${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values:batchGet?${queryParams}`, token);
  } catch (err) {
    if (options?.skipEnsureTabs && err instanceof SheetsApiError && err.status === 400) {
      await ensureRequiredTabs(token, spreadsheetId);
      res = await sheetsFetch<{
        valueRanges?: { range: string; values?: string[][] }[];
      }>(`${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values:batchGet?${queryParams}`, token);
    } else {
      throw err;
    }
  }

  const mapByTab: Record<string, string[][]> = {};
  (res.valueRanges || []).forEach((vr) => {
    const rawRange = vr.range.split('!')[0].replace(/^'|'$/g, '');
    mapByTab[rawRange] = vr.values || [];
  });

  // Parse Employees (supports direct edits in GSheet even without ID!)
  const empRows = (mapByTab[TAB_NAMES.EMPLOYEES] || []).slice(1);
  const employees: Employee[] = empRows
    .filter((r) => r && r.some((cell) => String(cell || '').trim() !== ''))
    .map((r, idx) => {
      const nik = (r[1] || `SKB-${String(idx + 1).padStart(3, '0')}`).trim();
      const rawRole = String(r[7] || 'karyawan').trim().toLowerCase();
      const role: UserRole = rawRole === 'admin' ? 'admin' : 'karyawan';
      const rawStatus = String(r[8] || 'Aktif').trim().toLowerCase();
      const status: EmployeeStatus =
        rawStatus === 'nonaktif' ? 'Nonaktif' : rawStatus === 'cuti' ? 'Cuti' : 'Aktif';
      return {
        id: (r[0] || `emp-${nik}`).trim(),
        nik,
        name: (r[2] || 'Tanpa Nama').trim(),
        email: (r[3] || '').trim().toLowerCase(),
        phone: (r[4] || '').trim(),
        division: (r[5] || 'Operasional').trim(),
        position: (r[6] || 'Staf').trim(),
        role,
        status,
        shift: (r[9] || '08:00 - 17:00').trim(),
        branch: (r[15] || '').trim(),
        barcodeActive: r[10] !== undefined && String(r[10]).trim() !== '' ? toBool(r[10]) : true,
        barcodeCode: (r[11] || nik).trim(),
        updatedAt: (r[12] || new Date().toISOString()).trim(),
        updatedBy: (r[13] || 'Google Sheets').trim(),
        source: 'gsheet',
      };
    });

  // Parse Attendance
  const attRows = (mapByTab[TAB_NAMES.ATTENDANCE] || []).slice(1);
  const attendance: AttendanceRecord[] = attRows
    .filter((r) => r && r.some((cell) => String(cell || '').trim() !== ''))
    .map((r, idx) => {
      const rawMethod = String(r[8] || 'absen').trim().toLowerCase();
      const method: AttendanceMethod =
        rawMethod === 'map'
          ? 'map'
          : rawMethod === 'barcode' || rawMethod === 'fingerprint'
          ? 'barcode'
          : 'absen';
      const rawStatus = String(r[9] || 'Hadir').trim();
      const validStatuses: AttendanceStatus[] = ['Hadir', 'Terlambat', 'Izin', 'Sakit', 'Alpa'];
      const status: AttendanceStatus = validStatuses.includes(rawStatus as AttendanceStatus)
        ? (rawStatus as AttendanceStatus)
        : 'Hadir';
      return {
        id: (r[0] || `att-${idx + 1}-${Date.now()}`).trim(),
        nik: (r[1] || '').trim(),
        employeeName: (r[2] || 'Karyawan').trim(),
        email: (r[3] || '').trim().toLowerCase(),
        division: (r[4] || 'Operasional').trim(),
        date: (r[5] || '').trim(),
        clockIn: (r[6] || '').trim(),
        clockOut: (r[7] || '').trim(),
        method,
        status,
        locationLabel: (r[10] || '').trim(),
        lat: toNumOrNull(r[11]),
        lng: toNumOrNull(r[12]),
        distanceMeters: toNumOrNull(r[13]),
        inGeofence: toBool(r[14] || 'ya'),
        barcodeVerified: toBool(r[15]),
        note: (r[16] || '').trim(),
        updatedAt: (r[17] || new Date().toISOString()).trim(),
        source: 'gsheet',
      };
    });

  // Parse Map Locations (strictly Admin-defined rows with valid coordinates; no built-in defaults)
  const locRows = (mapByTab[TAB_NAMES.LOCATIONS] || []).slice(1);
  const mapLocations: MapLocation[] = locRows
    .map((r, idx) => {
      const name = String(r?.[1] || '').trim();
      const lat = toNumOrNull(r?.[3]);
      const lng = toNumOrNull(r?.[4]);
      if (!name || lat === null || lng === null) return null;
      return {
        id: (r[0] || `loc-${idx + 1}`).trim(),
        branchCode: String(r[8] || '').trim().toUpperCase(),
        name,
        address: (r[2] || '').trim(),
        lat,
        lng,
        radiusMeters: toNumOrNull(r[5]) ?? fallbackSettings.defaultRadiusMeters,
        active: toBool(r[6] || 'aktif'),
        updatedAt: (r[7] || new Date().toISOString()).trim(),
      } as MapLocation;
    })
    .filter((loc): loc is MapLocation => loc !== null);

  // Parse Barcode Logs
  const bcRows = (mapByTab[TAB_NAMES.BARCODE] || []).slice(1);
  const barcodeLogs: BarcodeLog[] = bcRows
    .filter((r) => r && r.some((cell) => String(cell || '').trim() !== ''))
    .map((r, idx) => {
      const actionRaw = String(r[4] || 'Scan Masuk').trim();
      const action: BarcodeLog['action'] =
        actionRaw === 'Scan Pulang' || actionRaw === 'Cetak Kartu'
          ? actionRaw
          : 'Scan Masuk';
      const statusRaw = String(r[7] || 'Terverifikasi').trim();
      return {
        id: (r[0] || `bc-${idx + 1}`).trim(),
        nik: (r[1] || '').trim(),
        employeeName: (r[2] || 'Karyawan').trim(),
        email: (r[3] || '').trim().toLowerCase(),
        action,
        scannerLabel: (r[5] || 'Scanner Barcode').trim(),
        barcodeCode: (r[6] || '').trim(),
        status: statusRaw === 'Gagal' ? 'Gagal' : 'Terverifikasi',
        timestamp: (r[8] || new Date().toISOString()).trim(),
      };
    });

  // Parse Settings
  const setRows = (mapByTab[TAB_NAMES.SETTINGS] || []).slice(1);
  const kv: Record<string, string> = {};
  setRows.forEach((r) => {
    if (r && r[0]) kv[String(r[0]).trim()] = String(r[1] ?? '').trim();
  });

  const parsedAdmins = kv.adminEmails
    ? kv.adminEmails
        .split(/[,;\n]+/)
        .map((e) => e.trim().toLowerCase())
        .filter(Boolean)
        .slice(0, 3)
    : fallbackSettings.adminEmails;

  const settings: OfficeSettings = {
    companyName: kv.companyName || fallbackSettings.companyName,
    appSubtitle: kv.appSubtitle || fallbackSettings.appSubtitle,
    shiftStart: kv.shiftStart || fallbackSettings.shiftStart,
    shiftEnd: kv.shiftEnd || fallbackSettings.shiftEnd,
    lateToleranceMinutes: Number(kv.lateToleranceMinutes) || fallbackSettings.lateToleranceMinutes,
    defaultRadiusMeters: Number(kv.defaultRadiusMeters) || fallbackSettings.defaultRadiusMeters,
    maxAdmins: Number(kv.maxAdmins) || 3,
    maxEmployees: Number(kv.maxEmployees) || 100,
    adminEmails: parsedAdmins.length > 0 ? parsedAdmins : fallbackSettings.adminEmails,
    updatedAt: new Date().toISOString(),
  };

  // Parse Leave / Cuti Requests
  const leaveRows = (mapByTab[TAB_NAMES.LEAVE] || []).slice(1);
  const validLeaveTypes: LeaveType[] = ['Sakit', 'Keperluan Keluarga', 'Tukar Jaga', 'Lembur'];
  const validLeaveStatuses: LeaveStatus[] = ['Menunggu', 'Disetujui', 'Ditolak'];
  const leaves: LeaveRequest[] = leaveRows
    .filter((r) => r && r.some((cell) => String(cell || '').trim() !== ''))
    .map((r, idx) => {
      const rawType = String(r[6] || 'Sakit').trim();
      const type: LeaveType = validLeaveTypes.includes(rawType as LeaveType)
        ? (rawType as LeaveType)
        : 'Sakit';
      const rawStatus = String(r[16] || 'Menunggu').trim();
      const status: LeaveStatus = validLeaveStatuses.includes(rawStatus as LeaveStatus)
        ? (rawStatus as LeaveStatus)
        : 'Menunggu';
      return {
        id: (r[0] || `lv-${idx + 1}-${Date.now()}`).trim(),
        nik: (r[1] || '').trim(),
        employeeName: (r[2] || 'Karyawan').trim(),
        email: (r[3] || '').trim().toLowerCase(),
        division: (r[4] || 'Operasional').trim(),
        branch: (r[5] || '').trim(),
        type,
        startDate: (r[7] || '').trim(),
        endDate: (r[8] || r[7] || '').trim(),
        startTime: (r[9] || '').trim(),
        endTime: (r[10] || '').trim(),
        totalHours: toNumOrNull(r[11]) ?? 0,
        swapName: (r[12] || '').trim(),
        swapShift: (r[13] || '').trim(),
        swapVendor: (r[14] || '').trim(),
        reason: (r[15] || '').trim(),
        status,
        approvedBy: (r[17] || '').trim(),
        adminNote: (r[18] || '').trim(),
        createdAt: (r[19] || new Date().toISOString()).trim(),
        updatedAt: (r[20] || new Date().toISOString()).trim(),
        source: 'gsheet',
      };
    });

  // Parse Shift Schedules
  const shiftRows = (mapByTab[TAB_NAMES.SHIFTS] || []).slice(1);
  const shifts: ShiftSchedule[] = shiftRows
    .filter((r) => r && r.some((cell) => String(cell || '').trim() !== ''))
    .map((r, idx) => ({
      id: (r[0] || `sh-${idx + 1}`).trim(),
      code: (r[1] || `SH-${String(idx + 1).padStart(2, '0')}`).trim().toUpperCase(),
      name: (r[2] || `Shift ${idx + 1}`).trim(),
      clockIn: (r[3] || fallbackSettings.shiftStart).trim().slice(0, 5),
      clockOut: (r[4] || fallbackSettings.shiftEnd).trim().slice(0, 5),
      lateToleranceMinutes: toNumOrNull(r[5]) ?? fallbackSettings.lateToleranceMinutes,
      active: toBool(r[6] || 'aktif'),
      note: (r[7] || '').trim(),
      updatedAt: (r[8] || new Date().toISOString()).trim(),
      source: 'gsheet',
      branch: (r[10] || '').trim(),
    }));

  // Parse Payslips (Slip_Gaji)
  const payRows = (mapByTab[TAB_NAMES.PAYSLIPS] || []).slice(1);
  const payslips: Payslip[] = payRows
    .filter((r) => r && r.some((cell) => String(cell || '').trim() !== ''))
    .map((r, idx) => {
      const basicSalary = toNumOrNull(r[9]) ?? 0;
      const allowance = toNumOrNull(r[10]) ?? 0;
      const transportMeal = toNumOrNull(r[11]) ?? 0;
      const overtimePay = toNumOrNull(r[12]) ?? 0;
      const bonus = toNumOrNull(r[13]) ?? 0;
      const totalEarnings =
        toNumOrNull(r[14]) ?? basicSalary + allowance + transportMeal + overtimePay + bonus;
      const bpjsHealth = toNumOrNull(r[15]) ?? 0;
      const bpjsEmployment = toNumOrNull(r[16]) ?? 0;
      const taxPph21 = toNumOrNull(r[17]) ?? 0;
      const otherDeduction = toNumOrNull(r[18]) ?? 0;
      const totalDeductions =
        toNumOrNull(r[19]) ?? bpjsHealth + bpjsEmployment + taxPph21 + otherDeduction;
      const netSalary = toNumOrNull(r[20]) ?? totalEarnings - totalDeductions;
      const rawStatus = String(r[21] || 'Terkirim').trim();
      const status: PayslipStatus = rawStatus === 'Draft' ? 'Draft' : 'Terkirim';
      return {
        id: (r[0] || `pay-${idx + 1}-${Date.now()}`).trim(),
        period: (r[1] || '').trim(),
        paymentDate: (r[2] || '').trim(),
        nik: (r[3] || '').trim(),
        employeeName: (r[4] || 'Karyawan').trim(),
        email: (r[5] || '').trim().toLowerCase(),
        division: (r[6] || 'Operasional').trim(),
        position: (r[7] || '').trim(),
        branch: (r[8] || '').trim(),
        basicSalary,
        allowance,
        transportMeal,
        overtimePay,
        bonus,
        totalEarnings,
        bpjsHealth,
        bpjsEmployment,
        taxPph21,
        otherDeduction,
        totalDeductions,
        netSalary,
        status,
        note: (r[22] || '').trim(),
        createdBy: (r[23] || '').trim(),
        createdAt: (r[24] || new Date().toISOString()).trim(),
        updatedAt: (r[25] || new Date().toISOString()).trim(),
        source: 'gsheet',
      };
    });

  return {
    employees,
    attendance,
    mapLocations,
    barcodeLogs,
    leaves,
    shifts,
    payslips,
    settings,
  };
}

function parseTimeMs(iso: string): number {
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : 0;
}

export function computeSyncDiff(local: AppDataSnapshot, remote: AppDataSnapshot): SyncDiffSummary {
  const previewItems: SyncDiffSummary['previewItems'] = [];

  const localEmpMap = new Map(local.employees.map((e) => [e.id || e.nik, e]));
  const remoteEmpMap = new Map(remote.employees.map((e) => [e.id || e.nik, e]));
  let employeesOnlyInApp = 0;
  let employeesOnlyInSheet = 0;
  let employeesModified = 0;

  localEmpMap.forEach((le, key) => {
    const re = remoteEmpMap.get(key);
    if (!re) {
      employeesOnlyInApp++;
      if (previewItems.length < 18) {
        previewItems.push({
          entity: 'Karyawan',
          key,
          label: `${le.nik} · ${le.name}`,
          change: 'Baru di App',
          winner: 'App',
        });
      }
    } else if (
      le.name !== re.name ||
      le.role !== re.role ||
      le.division !== re.division ||
      le.status !== re.status ||
      le.position !== re.position ||
      le.email !== re.email ||
      (le.branch || '') !== (re.branch || '') ||
      le.barcodeActive !== re.barcodeActive ||
      le.barcodeCode !== re.barcodeCode
    ) {
      employeesModified++;
      const winner = parseTimeMs(re.updatedAt) >= parseTimeMs(le.updatedAt) ? 'GSheet' : 'App';
      if (previewItems.length < 18) {
        previewItems.push({
          entity: 'Karyawan',
          key,
          label: `${re.nik} · ${re.name}`,
          change: 'Diedit',
          winner,
        });
      }
    }
  });

  remoteEmpMap.forEach((re, key) => {
    if (!localEmpMap.has(key)) {
      employeesOnlyInSheet++;
      if (previewItems.length < 18) {
        previewItems.push({
          entity: 'Karyawan',
          key,
          label: `${re.nik} · ${re.name}`,
          change: 'Baru di GSheet',
          winner: 'GSheet',
        });
      }
    }
  });

  const localAttMap = new Map(local.attendance.map((a) => [a.id, a]));
  const remoteAttMap = new Map(remote.attendance.map((a) => [a.id, a]));
  let attendanceOnlyInApp = 0;
  let attendanceOnlyInSheet = 0;
  let attendanceModified = 0;

  localAttMap.forEach((la, key) => {
    const ra = remoteAttMap.get(key);
    if (!ra) {
      attendanceOnlyInApp++;
      if (previewItems.length < 18) {
        previewItems.push({
          entity: 'Absensi',
          key,
          label: `${la.date} · ${la.employeeName}`,
          change: 'Baru di App',
          winner: 'App',
        });
      }
    } else if (
      la.clockIn !== ra.clockIn ||
      la.clockOut !== ra.clockOut ||
      la.status !== ra.status ||
      la.note !== ra.note
    ) {
      attendanceModified++;
      const winner = parseTimeMs(ra.updatedAt) >= parseTimeMs(la.updatedAt) ? 'GSheet' : 'App';
      if (previewItems.length < 18) {
        previewItems.push({
          entity: 'Absensi',
          key,
          label: `${ra.date} · ${ra.employeeName} (${ra.status})`,
          change: 'Diedit',
          winner,
        });
      }
    }
  });

  remoteAttMap.forEach((ra, key) => {
    if (!localAttMap.has(key)) {
      attendanceOnlyInSheet++;
      if (previewItems.length < 18) {
        previewItems.push({
          entity: 'Absensi',
          key,
          label: `${ra.date} · ${ra.employeeName}`,
          change: 'Baru di GSheet',
          winner: 'GSheet',
        });
      }
    }
  });

  const localLeaveMap = new Map(local.leaves.map((l) => [l.id, l]));
  const remoteLeaveMap = new Map(remote.leaves.map((l) => [l.id, l]));
  let leavesOnlyInApp = 0;
  let leavesOnlyInSheet = 0;
  let leavesModified = 0;

  localLeaveMap.forEach((ll, key) => {
    const rl = remoteLeaveMap.get(key);
    if (!rl) {
      leavesOnlyInApp++;
      if (previewItems.length < 22) {
        previewItems.push({
          entity: 'Cuti & Izin',
          key,
          label: `${ll.type} · ${ll.employeeName} (${ll.startDate})`,
          change: 'Baru di App',
          winner: 'App',
        });
      }
    } else if (ll.status !== rl.status || ll.adminNote !== rl.adminNote || ll.reason !== rl.reason) {
      leavesModified++;
      const winner = parseTimeMs(rl.updatedAt) >= parseTimeMs(ll.updatedAt) ? 'GSheet' : 'App';
      if (previewItems.length < 22) {
        previewItems.push({
          entity: 'Cuti & Izin',
          key,
          label: `${rl.type} · ${rl.employeeName} (${rl.status})`,
          change: 'Diedit',
          winner,
        });
      }
    }
  });

  remoteLeaveMap.forEach((rl, key) => {
    if (!localLeaveMap.has(key)) {
      leavesOnlyInSheet++;
      if (previewItems.length < 22) {
        previewItems.push({
          entity: 'Cuti & Izin',
          key,
          label: `${rl.type} · ${rl.employeeName} (${rl.startDate})`,
          change: 'Baru di GSheet',
          winner: 'GSheet',
        });
      }
    }
  });

  const localShiftMap = new Map(local.shifts.map((sh) => [sh.id, sh]));
  const remoteShiftMap = new Map(remote.shifts.map((sh) => [sh.id, sh]));
  let shiftsOnlyInApp = 0;
  let shiftsOnlyInSheet = 0;
  let shiftsModified = 0;

  localShiftMap.forEach((ls, key) => {
    const rs = remoteShiftMap.get(key);
    if (!rs) {
      shiftsOnlyInApp++;
      if (previewItems.length < 26) {
        previewItems.push({
          entity: 'Jadwal Shift',
          key,
          label: `${ls.name} (${ls.clockIn} - ${ls.clockOut})`,
          change: 'Baru di App',
          winner: 'App',
        });
      }
    } else if (
      ls.name !== rs.name ||
      ls.clockIn !== rs.clockIn ||
      ls.clockOut !== rs.clockOut ||
      ls.lateToleranceMinutes !== rs.lateToleranceMinutes ||
      ls.active !== rs.active ||
      ls.code !== rs.code
    ) {
      shiftsModified++;
      const winner = parseTimeMs(rs.updatedAt) >= parseTimeMs(ls.updatedAt) ? 'GSheet' : 'App';
      if (previewItems.length < 26) {
        previewItems.push({
          entity: 'Jadwal Shift',
          key,
          label: `${rs.name} (${rs.clockIn} - ${rs.clockOut})`,
          change: 'Diedit',
          winner,
        });
      }
    }
  });

  remoteShiftMap.forEach((rs, key) => {
    if (!localShiftMap.has(key)) {
      shiftsOnlyInSheet++;
      if (previewItems.length < 26) {
        previewItems.push({
          entity: 'Jadwal Shift',
          key,
          label: `${rs.name} (${rs.clockIn} - ${rs.clockOut})`,
          change: 'Baru di GSheet',
          winner: 'GSheet',
        });
      }
    }
  });

  const localPayMap = new Map(local.payslips.map((p) => [p.id, p]));
  const remotePayMap = new Map(remote.payslips.map((p) => [p.id, p]));
  let payslipsOnlyInApp = 0;
  let payslipsOnlyInSheet = 0;
  let payslipsModified = 0;

  localPayMap.forEach((lp, key) => {
    const rp = remotePayMap.get(key);
    if (!rp) {
      payslipsOnlyInApp++;
      if (previewItems.length < 30) {
        previewItems.push({
          entity: 'Slip Gaji',
          key,
          label: `${lp.period} · ${lp.employeeName}`,
          change: 'Baru di App',
          winner: 'App',
        });
      }
    } else if (
      lp.netSalary !== rp.netSalary ||
      lp.status !== rp.status ||
      lp.basicSalary !== rp.basicSalary ||
      lp.note !== rp.note
    ) {
      payslipsModified++;
      const winner = parseTimeMs(rp.updatedAt) >= parseTimeMs(lp.updatedAt) ? 'GSheet' : 'App';
      if (previewItems.length < 30) {
        previewItems.push({
          entity: 'Slip Gaji',
          key,
          label: `${rp.period} · ${rp.employeeName} (${rp.status})`,
          change: 'Diedit',
          winner,
        });
      }
    }
  });

  remotePayMap.forEach((rp, key) => {
    if (!localPayMap.has(key)) {
      payslipsOnlyInSheet++;
      if (previewItems.length < 30) {
        previewItems.push({
          entity: 'Slip Gaji',
          key,
          label: `${rp.period} · ${rp.employeeName}`,
          change: 'Baru di GSheet',
          winner: 'GSheet',
        });
      }
    }
  });

  return {
    employeesOnlyInApp,
    employeesOnlyInSheet,
    employeesModified,
    attendanceOnlyInApp,
    attendanceOnlyInSheet,
    attendanceModified,
    leavesOnlyInApp,
    leavesOnlyInSheet,
    leavesModified,
    shiftsOnlyInApp,
    shiftsOnlyInSheet,
    shiftsModified,
    payslipsOnlyInApp,
    payslipsOnlyInSheet,
    payslipsModified,
    locationsTotalApp: local.mapLocations.length,
    locationsTotalSheet: remote.mapLocations.length,
    logsTotalApp: local.barcodeLogs.length,
    logsTotalSheet: remote.barcodeLogs.length,
    previewItems,
  };
}

export function mergeTwoWayData(
  local: AppDataSnapshot,
  remote: AppDataSnapshot,
  preferRemoteOnTie = true
): AppDataSnapshot {
  // Employees merge by ID (fallback NIK)
  const empMap = new Map<string, Employee>();
  local.employees.forEach((e) => empMap.set(e.id || e.nik, e));
  remote.employees.forEach((re) => {
    const k = re.id || re.nik;
    const le = empMap.get(k);
    if (!le) {
      empMap.set(k, re);
    } else {
      const rMs = parseTimeMs(re.updatedAt);
      const lMs = parseTimeMs(le.updatedAt);
      if (preferRemoteOnTie ? rMs >= lMs : rMs > lMs) {
        empMap.set(k, re);
      }
    }
  });

  // Attendance merge by ID
  const attMap = new Map<string, AttendanceRecord>();
  local.attendance.forEach((a) => attMap.set(a.id, a));
  remote.attendance.forEach((ra) => {
    const la = attMap.get(ra.id);
    if (!la) {
      attMap.set(ra.id, ra);
    } else {
      const rMs = parseTimeMs(ra.updatedAt);
      const lMs = parseTimeMs(la.updatedAt);
      if (preferRemoteOnTie ? rMs >= lMs : rMs > lMs) {
        attMap.set(ra.id, ra);
      }
    }
  });

  // Locations merge by ID
  const locMap = new Map<string, MapLocation>();
  local.mapLocations.forEach((l) => locMap.set(l.id, l));
  remote.mapLocations.forEach((rl) => {
    const ll = locMap.get(rl.id);
    if (!ll || parseTimeMs(rl.updatedAt) >= parseTimeMs(ll.updatedAt)) {
      locMap.set(rl.id, rl);
    }
  });

  // Barcode logs union by ID
  const bcMap = new Map<string, BarcodeLog>();
  local.barcodeLogs.forEach((b) => bcMap.set(b.id, b));
  remote.barcodeLogs.forEach((rb) => bcMap.set(rb.id, rb));

  // Leave requests merge by ID
  const leaveMap = new Map<string, LeaveRequest>();
  local.leaves.forEach((l) => leaveMap.set(l.id, l));
  remote.leaves.forEach((rl) => {
    const ll = leaveMap.get(rl.id);
    if (!ll) {
      leaveMap.set(rl.id, rl);
    } else {
      const rMs = parseTimeMs(rl.updatedAt);
      const lMs = parseTimeMs(ll.updatedAt);
      if (preferRemoteOnTie ? rMs >= lMs : rMs > lMs) {
        leaveMap.set(rl.id, rl);
      }
    }
  });

  const sortedAttendance = Array.from(attMap.values()).sort((a, b) =>
    `${b.date} ${b.clockIn}`.localeCompare(`${a.date} ${a.clockIn}`)
  );
  const sortedLogs = Array.from(bcMap.values()).sort((a, b) =>
    b.timestamp.localeCompare(a.timestamp)
  );
  const sortedEmployees = Array.from(empMap.values()).sort((a, b) => a.nik.localeCompare(b.nik));
  const sortedLeaves = Array.from(leaveMap.values()).sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt)
  );

  const settings =
    remote.settings.adminEmails.length > 0 && parseTimeMs(remote.settings.updatedAt) >= parseTimeMs(local.settings.updatedAt)
      ? remote.settings
      : local.settings;

  // Shift schedules merge by ID
  const shiftMap = new Map<string, ShiftSchedule>();
  local.shifts.forEach((sh) => shiftMap.set(sh.id, sh));
  remote.shifts.forEach((rs) => {
    const ls = shiftMap.get(rs.id);
    if (!ls) {
      shiftMap.set(rs.id, rs);
    } else {
      const rMs = parseTimeMs(rs.updatedAt);
      const lMs = parseTimeMs(ls.updatedAt);
      if (preferRemoteOnTie ? rMs >= lMs : rMs > lMs) {
        shiftMap.set(rs.id, rs);
      }
    }
  });

  const sortedShifts = Array.from(shiftMap.values()).sort((a, b) =>
    a.clockIn.localeCompare(b.clockIn)
  );

  // Payslips merge by ID
  const payMap = new Map<string, Payslip>();
  local.payslips.forEach((p) => payMap.set(p.id, p));
  remote.payslips.forEach((rp) => {
    const lp = payMap.get(rp.id);
    if (!lp) {
      payMap.set(rp.id, rp);
    } else {
      const rMs = parseTimeMs(rp.updatedAt);
      const lMs = parseTimeMs(lp.updatedAt);
      if (preferRemoteOnTie ? rMs >= lMs : rMs > lMs) {
        payMap.set(rp.id, rp);
      }
    }
  });

  const sortedPayslips = Array.from(payMap.values()).sort((a, b) =>
    `${b.period} ${b.createdAt}`.localeCompare(`${a.period} ${a.createdAt}`)
  );

  return {
    employees: sortedEmployees,
    attendance: sortedAttendance,
    mapLocations: Array.from(locMap.values()),
    barcodeLogs: sortedLogs,
    leaves: sortedLeaves,
    shifts: sortedShifts,
    payslips: sortedPayslips,
    settings,
  };
}

export function generate100EmployeeTemplate(
  primaryAdminEmail: string,
  primaryAdminName: string
): Employee[] {
  const now = new Date().toISOString();
  const divisions = [
    { name: 'Operasional', positions: ['Supervisor Lapangan', 'Koordinator Tim', 'Petugas Operasional', 'Teknisi'] },
    { name: 'Keamanan & K3', positions: ['Komandan Regu', 'Petugas K3', 'Staf Keamanan'] },
    { name: 'Logistik & Gudang', positions: ['Kepala Gudang', 'Staf Inventaris', 'Operator Forklift'] },
    { name: 'HRD & GA', positions: ['Staf HRD', 'General Affairs', 'Admin Personalia'] },
    { name: 'Keuangan', positions: ['Akuntan', 'Staf Finance', 'Admin Pajak'] },
    { name: 'IT & Sistem', positions: ['Teknisi Jaringan', 'Admin Sistem', 'Support IT'] },
  ];

  const firstNames = [
    'Adi', 'Agus', 'Ahmad', 'Aisyah', 'Aldi', 'Andi', 'Angga', 'Arif', 'Bagus', 'Bayu',
    'Budi', 'Cahyo', 'Citra', 'Deni', 'Desi', 'Dewi', 'Dimas', 'Dina', 'Doni', 'Eka',
    'Eko', 'Fajar', 'Farah', 'Fikri', 'Fitri', 'Galih', 'Gita', 'Hadi', 'Hendra', 'Ilham',
    'Indah', 'Irfan', 'Joko', 'Kartika', 'Kurnia', 'Lestari', 'Lukman', 'Maya', 'Nadia', 'Nanda',
    'Nugroho', 'Nur', 'Putra', 'Putri', 'Rahmat', 'Rani', 'Reza', 'Rina', 'Rizky', 'Santoso',
    'Sari', 'Satria', 'Siti', 'Sri', 'Surya', 'Taufik', 'Tiara', 'Tri', 'Wahyu', 'Wulan',
    'Yogi', 'Yudi', 'Yuni', 'Zaki',
  ];
  const lastNames = [
    'Pratama', 'Saputra', 'Wijaya', 'Hidayat', 'Santoso', 'Kurniawan', 'Nugroho', 'Setiawan',
    'Ramadhan', 'Purnama', 'Lestari', 'Permana', 'Hakim', 'Susanto', 'Maulana', 'Fauzi',
    'Siregar', 'Nasution', 'Halim', 'Gunawan', 'Wibowo', 'Suryadi', 'Kusuma', 'Hartono',
  ];

  const list: Employee[] = [
    {
      id: 'adm-001',
      nik: 'SKB-ADM-001',
      name: primaryAdminName || 'Admin Utama SIKABIMA',
      email: primaryAdminEmail.toLowerCase(),
      phone: '0812-0000-0001',
      division: 'Manajemen',
      position: 'Administrator Utama',
      role: 'admin',
      status: 'Aktif',
      shift: '08:00 - 17:00',
      branch: '',
      barcodeActive: true,
      barcodeCode: '',
      updatedAt: now,
      updatedBy: primaryAdminEmail,
      source: 'app',
    },
    {
      id: 'adm-002',
      nik: 'SKB-ADM-002',
      name: 'Rendra Wijaya',
      email: 'admin2@sikabima.co.id',
      phone: '0812-0000-0002',
      division: 'HRD & GA',
      position: 'Admin HRD',
      role: 'admin',
      status: 'Aktif',
      shift: '08:00 - 17:00',
      branch: '',
      barcodeActive: true,
      barcodeCode: '',
      updatedAt: now,
      updatedBy: primaryAdminEmail,
      source: 'app',
    },
    {
      id: 'adm-003',
      nik: 'SKB-ADM-003',
      name: 'Dian Puspita',
      email: 'admin3@sikabima.co.id',
      phone: '0812-0000-0003',
      division: 'Operasional',
      position: 'Admin Operasional',
      role: 'admin',
      status: 'Aktif',
      shift: '08:00 - 17:00',
      branch: '',
      barcodeActive: true,
      barcodeCode: '',
      updatedAt: now,
      updatedBy: primaryAdminEmail,
      source: 'app',
    },
  ];

  for (let i = 1; i <= 100; i++) {
    const fn = firstNames[(i * 7) % firstNames.length];
    const ln = lastNames[(i * 5) % lastNames.length];
    const div = divisions[i % divisions.length];
    const pos = div.positions[i % div.positions.length];
    const nik = `SKB-${String(i).padStart(3, '0')}`;
    const emailSlug = `${fn}.${ln}.${i}`.toLowerCase();
    list.push({
      id: `emp-${String(i).padStart(3, '0')}`,
      nik,
      name: `${fn} ${ln}`,
      email: `${emailSlug}@gmail.com`,
      phone: `0813-${String(1000 + i).padStart(4, '0')}-${String(2000 + i * 3).padStart(4, '0')}`,
      division: div.name,
      position: pos,
      role: 'karyawan',
      status: i === 42 || i === 77 ? 'Cuti' : 'Aktif',
      shift: i % 3 === 0 ? '07:00 - 16:00' : i % 3 === 1 ? '08:00 - 17:00' : '14:00 - 22:00',
      branch: '',
      barcodeActive: true,
      barcodeCode: '',
      updatedAt: now,
      updatedBy: primaryAdminEmail,
      source: 'app',
    });
  }

  return list;
}

// Intentionally empty so only Admin adds office geotags
export const DEFAULT_OFFICE_LOCATIONS: MapLocation[] = [];

export const DEFAULT_SHIFTS: ShiftSchedule[] = [
  {
    id: 'sh-pagi',
    code: 'SH-PAGI',
    name: 'Shift Pagi',
    branch: '',
    clockIn: '07:00',
    clockOut: '16:00',
    lateToleranceMinutes: 15,
    active: true,
    note: 'Operasional shift pagi',
    updatedAt: new Date().toISOString(),
    source: 'app',
  },
  {
    id: 'sh-reguler',
    code: 'SH-REG',
    name: 'Shift Reguler',
    branch: '',
    clockIn: '08:00',
    clockOut: '17:00',
    lateToleranceMinutes: 15,
    active: true,
    note: 'Jam kerja kantor reguler',
    updatedAt: new Date().toISOString(),
    source: 'app',
  },
  {
    id: 'sh-siang',
    code: 'SH-SIANG',
    name: 'Shift Siang',
    branch: '',
    clockIn: '14:00',
    clockOut: '22:00',
    lateToleranceMinutes: 15,
    active: true,
    note: 'Operasional shift siang / sore',
    updatedAt: new Date().toISOString(),
    source: 'app',
  },
  {
    id: 'sh-malam',
    code: 'SH-MALAM',
    name: 'Shift Malam',
    branch: '',
    clockIn: '22:00',
    clockOut: '06:00',
    lateToleranceMinutes: 15,
    active: true,
    note: 'Operasional jaga malam (lintas hari)',
    updatedAt: new Date().toISOString(),
    source: 'app',
  },
];

export const DEFAULT_SETTINGS = (primaryAdminEmail: string): OfficeSettings => ({
  companyName: 'PT SIGAP KARYA BINTANG MARUNDA',
  appSubtitle: 'SIKABIMA · ABSENSI',
  shiftStart: '08:00',
  shiftEnd: '17:00',
  lateToleranceMinutes: 15,
  defaultRadiusMeters: 200,
  maxAdmins: 3,
  maxEmployees: 100,
  adminEmails: [primaryAdminEmail.toLowerCase(), 'admin2@sikabima.co.id', 'admin3@sikabima.co.id'],
  updatedAt: new Date().toISOString(),
});
