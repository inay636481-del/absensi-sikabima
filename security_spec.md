# Security Specification — SIKABIMA Absensi Firestore Rules

## 1. Data Invariants
1. **Default-deny:** Every unspecified path denies read and write.
2. **Email verification mandatory:** Every authenticated operation requires `request.auth.token.email_verified == true`.
3. **Allow-list login (Zero-Trust):** Only the bootstrapped owner (`inay636481@gmail.com`) or emails with an active document in `/employee_access/{emailKey}` (`status != 'Nonaktif'`) may read or write operational data.
4. **Role escalation impossible:** Only `isAdmin()` can create, update, or delete `/employees`, `/employee_access`, `/locations`, `/shifts`, `/payslips`, `/settings`, and `/sheet_links`.
5. **PII isolation:** Employees can read/list only their own `/employees`, `/attendance`, `/barcode_logs`, `/leaves`, and `Terkirim` `/payslips`. Draft payslips are Admin-only.
6. **Self-scoped attendance & leaves:** Employees can only clock in for themselves (`ownerUid == request.auth.uid` and `email == request.auth.token.email.lower()`), can only update `clockOut`/`note`/`updatedAt` on their own attendance row, and can only submit leaves with `status == 'Menunggu'`.
7. **Strict schema & size bounds:** Every collection validates exact required/allowed keys (`hasAll` + `hasOnly`), string length limits, valid document IDs (`^[a-zA-Z0-9_\-]+$`), enums, and `request.time` server timestamps.
8. **Terminal state locking:** Once a leave request is `Disetujui` or `Ditolak`, non-admins cannot modify or delete it.

## 2. Dirty Dozen Adversarial Payloads
1. **Unverified admin spoof:** Token has `email: "inay636481@gmail.com"`, `email_verified: false` -> `PERMISSION_DENIED`.
2. **Unregistered user list employees:** Random verified Gmail lists `/employees` -> `PERMISSION_DENIED`.
3. **Self-assigned admin role:** Employee writes `/employee_access/{self}` with `role: "admin"` -> `PERMISSION_DENIED`.
4. **Ghost field injection (Shadow Update):** Attendance create includes `{ ..., isVerified: true }` -> `PERMISSION_DENIED`.
5. **Cross-user clock-in spoof:** Employee creates `/attendance/a1` with `email: "other@gmail.com"` -> `PERMISSION_DENIED`.
6. **Cross-user clock-out tamper:** Employee updates someone else's `/attendance/a1` -> `PERMISSION_DENIED`.
7. **Leave self-approval:** Employee creates `/leaves/l1` with `status: "Disetujui"` -> `PERMISSION_DENIED`.
8. **Draft payslip snooping:** Employee reads `/payslips/p1` with `status: "Draft"` -> `PERMISSION_DENIED`.
9. **Other employee payslip snooping:** Employee lists `/payslips` without filtering to own email -> `PERMISSION_DENIED`.
10. **Non-admin branch overwrite:** Employee creates/edits `/locations/loc1` -> `PERMISSION_DENIED`.
11. **Oversized ID poisoning:** Document ID length > 128 or containing invalid chars (`../`) -> `PERMISSION_DENIED`.
12. **Client-forged timestamp:** Attendance create passes client `updatedAt` != `request.time` -> `PERMISSION_DENIED`.
