import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import JsBarcode from 'jsbarcode';
import jsQR from 'jsqr';
import {
  AlertTriangle,
  Camera,
  CameraOff,
  CheckCircle2,
  Download,
  Lock,
  MapPin,
  Navigation,
  QrCode,
  RefreshCw,
  ScanBarcode,
  ShieldCheck,
  Table2,
  XCircle,
} from 'lucide-react';
import {
  AttendanceRecord,
  BarcodeLog,
  Employee,
  MapLocation,
  UserRole,
} from '../types/attendance';
import {
  captureVerifiedLiveGPS,
  fetchNetworkTimeOffsetMs,
  formatDateTimeID,
  formatDistance,
  GeoFix,
  getCurrentGPSPosition,
  haversineDistanceMeters,
  PreviousGpsReference,
  todayISO,
} from '../lib/geo';
import {
  buildLocationBarcodeCode,
  buildLocationQrPayload,
  buildSignedLocationQrPayload,
  findLocationByBranchCode,
  findLocationForEmployee,
  isLocationTaggedCode,
  normalizeBranchCode,
  parseLocationBarcodePayload,
  verifyBarcodeQrSeal,
  verifyBarcodeWithLocationTag,
} from '../lib/barcodeTag';

interface BarcodeViewProps {
  currentUserEmail: string;
  currentUserName: string;
  effectiveRole: UserRole;
  companyName: string;
  sheetConnected: boolean;
  sheetTitle: string | null;
  employees: Employee[];
  attendance: AttendanceRecord[];
  mapLocations: MapLocation[];
  barcodeLogs: BarcodeLog[];
  isSyncing?: boolean;
  onGoToSheets: () => void;
  onGoToEmployees: () => void;
  onRefreshFromSheet?: () => void;
  onIssueBarcode?: (updatedEmployee: Employee) => void;
  onLogBarcodeEvent: (log: BarcodeLog) => void;
  onBarcodeClockAction: (payload: {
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
  }) => Promise<void>;
}

// Type guard for optional Chromium BarcodeDetector API
interface NativeBarcodeDetector {
  detect: (source: HTMLCanvasElement | HTMLVideoElement) => Promise<{ rawValue?: string }[]>;
}

function getNativeBarcodeDetector(): NativeBarcodeDetector | null {
  const w = window as unknown as {
    BarcodeDetector?: new (opts: { formats: string[] }) => NativeBarcodeDetector;
  };
  if (!w.BarcodeDetector) return null;
  try {
    return new w.BarcodeDetector({
      formats: ['qr_code', 'code_128', 'code_39', 'ean_13'],
    });
  } catch {
    return null;
  }
}

export function BarcodeView({
  currentUserEmail,
  currentUserName,
  effectiveRole,
  companyName,
  sheetConnected,
  sheetTitle,
  employees,
  attendance,
  mapLocations,
  barcodeLogs,
  isSyncing = false,
  onGoToSheets,
  onGoToEmployees,
  onRefreshFromSheet,
  onIssueBarcode,
  onLogBarcodeEvent,
  onBarcodeClockAction,
}: BarcodeViewProps) {
  const isAdmin = effectiveRole === 'admin';
  const [direction, setDirection] = useState<'in' | 'out'>('in');
  const [codeInput, setCodeInput] = useState<string>('');
  const [cardEmpId, setCardEmpId] = useState<string>('');
  const [issueLocId, setIssueLocId] = useState<string>('');
  const [processing, setProcessing] = useState<boolean>(false);
  const [verifyStage, setVerifyStage] = useState<string>('');
  const [scanMessage, setScanMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Live GPS state (preview only; final scan ALWAYS captures fresh dual-sample GPS)
  const [gpsFix, setGpsFix] = useState<GeoFix | null>(null);
  const [gpsLoading, setGpsLoading] = useState<boolean>(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [lastSecurityBadge, setLastSecurityBadge] = useState<{
    riskLevel: 'Aman' | 'Waspada' | 'Ditolak';
    accuracy: number;
    samples: number;
    timeVerified: boolean;
    summary: string;
  } | null>(null);

  // Camera scanner state
  const [cameraActive, setCameraActive] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const scanCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastScannedRef = useRef<{ code: string; time: number }>({ code: '', time: 0 });

  // QR & linear barcode rendering refs
  const qrCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const barcodeSvgRef = useRef<SVGSVGElement | null>(null);

  const activeBranches = useMemo(() => mapLocations.filter((l) => l.active), [mapLocations]);

  const ownEmployee = useMemo(() => {
    if (!currentUserEmail) return null;
    return (
      employees.find((e) => e.email && e.email.toLowerCase() === currentUserEmail.toLowerCase()) ||
      null
    );
  }, [employees, currentUserEmail]);

  const cardEmployee: Employee | null = useMemo(() => {
    if (isAdmin && cardEmpId) {
      const found = employees.find((e) => e.id === cardEmpId);
      if (found) return found;
    }
    if (ownEmployee) return ownEmployee;
    if (isAdmin && employees.length > 0) return employees[0];
    return null;
  }, [isAdmin, cardEmpId, employees, ownEmployee]);

  // Assigned location of the selected card employee
  const cardAssignedLocation = useMemo(
    () => findLocationForEmployee(cardEmployee, mapLocations),
    [cardEmployee, mapLocations]
  );

  // When Admin picks a different employee, pre-select their current branch in the issuer dropdown
  useEffect(() => {
    if (!isAdmin) return;
    if (cardAssignedLocation?.id) {
      setIssueLocId(cardAssignedLocation.id);
    } else if (activeBranches[0]?.id) {
      setIssueLocId(activeBranches[0].id);
    }
  }, [isAdmin, cardEmployee?.id, cardAssignedLocation?.id, activeBranches]);

  // Location selected by Admin when issuing/updating a barcode
  const issueLocation = useMemo(() => {
    if (isAdmin && issueLocId) {
      const found = mapLocations.find((l) => l.id === issueLocId);
      if (found) return found;
    }
    return cardAssignedLocation || activeBranches[0] || mapLocations[0] || null;
  }, [isAdmin, issueLocId, mapLocations, cardAssignedLocation, activeBranches]);

  // Whether the employee already has an official Admin-issued location-tagged barcode
  const cardHasTaggedBarcode = Boolean(
    cardEmployee &&
      cardEmployee.barcodeActive !== false &&
      isLocationTaggedCode(cardEmployee.barcodeCode)
  );

  // Preview values for Admin issuer vs issued values for Karyawan
  const activeCardLocation = isAdmin ? issueLocation : cardAssignedLocation;
  const activeCardBranchCode = activeCardLocation
    ? normalizeBranchCode(activeCardLocation.branchCode, activeCardLocation.name)
    : '';
  const issuedBarcodeCode = cardEmployee
    ? cardHasTaggedBarcode
      ? cardEmployee.barcodeCode.trim().toUpperCase()
      : isAdmin && activeCardBranchCode
      ? buildLocationBarcodeCode(cardEmployee.nik, activeCardBranchCode)
      : ''
    : '';

  // Full v2 SHA-256 signed QR payload containing employee + office coordinates + radius
  const fallbackQrPayload = useMemo(() => {
    if (!cardEmployee || !activeCardLocation || !issuedBarcodeCode) return '';
    return buildLocationQrPayload(
      { ...cardEmployee, barcodeCode: issuedBarcodeCode },
      activeCardLocation
    );
  }, [cardEmployee, activeCardLocation, issuedBarcodeCode]);

  const [signedQrPayload, setSignedQrPayload] = useState<string>('');

  useEffect(() => {
    let active = true;
    if (!cardEmployee || !activeCardLocation || !issuedBarcodeCode) {
      setSignedQrPayload('');
      return;
    }
    buildSignedLocationQrPayload(
      { ...cardEmployee, barcodeCode: issuedBarcodeCode },
      activeCardLocation
    )
      .then((payload) => {
        if (active) setSignedQrPayload(payload);
      })
      .catch(() => {
        if (active) setSignedQrPayload(fallbackQrPayload);
      });
    return () => {
      active = false;
    };
  }, [cardEmployee, activeCardLocation, issuedBarcodeCode, fallbackQrPayload]);

  const issuedQrPayload = signedQrPayload || fallbackQrPayload;

  const adminNeedsReissue = Boolean(
    isAdmin &&
      cardEmployee &&
      activeCardLocation &&
      (!cardHasTaggedBarcode ||
        cardEmployee.barcodeCode.trim().toUpperCase() !==
          buildLocationBarcodeCode(cardEmployee.nik, activeCardBranchCode) ||
        cardEmployee.branch.trim().toLowerCase() !== activeCardLocation.name.trim().toLowerCase())
  );

  // Distance preview between live GPS and own employee's barcode tag
  const ownAssignedLocation = useMemo(
    () => findLocationForEmployee(ownEmployee || cardEmployee, mapLocations),
    [ownEmployee, cardEmployee, mapLocations]
  );

  const liveDistanceToOwnTag = useMemo(() => {
    if (!gpsFix || !ownAssignedLocation) return null;
    const dist = haversineDistanceMeters(
      gpsFix.lat,
      gpsFix.lng,
      ownAssignedLocation.lat,
      ownAssignedLocation.lng
    );
    return {
      dist,
      inRadius: dist <= ownAssignedLocation.radiusMeters,
      loc: ownAssignedLocation,
    };
  }, [gpsFix, ownAssignedLocation]);

  // Render QR Code (JSON location tag) & Code 128 linear barcode (SKB.BRANCH.NIK)
  useEffect(() => {
    if (!issuedBarcodeCode || !issuedQrPayload) return;
    if (qrCanvasRef.current) {
      QRCode.toCanvas(qrCanvasRef.current, issuedQrPayload, {
        width: 196,
        margin: 2,
        errorCorrectionLevel: 'M',
        color: { dark: '#0A0907', light: '#FFFFFF' },
      }).catch(() => {});
    }
    if (barcodeSvgRef.current) {
      try {
        JsBarcode(barcodeSvgRef.current, issuedBarcodeCode, {
          format: 'CODE128',
          lineColor: '#0A0907',
          background: '#FFFFFF',
          width: 1.8,
          height: 52,
          displayValue: true,
          font: 'JetBrains Mono, monospace',
          fontSize: 12,
          margin: 8,
        });
      } catch {
        // Ignore non-Code128 characters gracefully
      }
    }
  }, [issuedBarcodeCode, issuedQrPayload]);

  const refreshGps = useCallback(async (): Promise<GeoFix | null> => {
    setGpsLoading(true);
    setGpsError(null);
    try {
      const fix = await getCurrentGPSPosition();
      setGpsFix(fix);
      return fix;
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Gagal membaca koordinat GPS untuk verifikasi tag lokasi barcode.';
      setGpsError(msg);
      return null;
    } finally {
      setGpsLoading(false);
    }
  }, []);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const handleAdminIssueBarcode = () => {
    if (!isAdmin || !cardEmployee || !issueLocation || !onIssueBarcode) return;
    const branchCode = normalizeBranchCode(issueLocation.branchCode, issueLocation.name);
    const taggedCode = buildLocationBarcodeCode(cardEmployee.nik, branchCode);
    const updatedEmp: Employee = {
      ...cardEmployee,
      branch: issueLocation.name,
      barcodeCode: taggedCode,
      barcodeActive: true,
      updatedAt: new Date().toISOString(),
      updatedBy: currentUserEmail,
      source: 'app',
    };
    onIssueBarcode(updatedEmp);
    setScanMessage({
      type: 'ok',
      text: `Barcode Lokasi "${taggedCode}" berhasil disiapkan untuk ${cardEmployee.name} dengan tag [${branchCode}] ${issueLocation.name} (radius ${issueLocation.radiusMeters} m).`,
    });
  };

  const processBarcodeValue = useCallback(
    async (rawInput: string, scannerLabel: string) => {
      const cleaned = rawInput.trim();
      if (!cleaned) {
        setScanMessage({ type: 'err', text: 'Masukkan atau pindai kode barcode terlebih dahulu.' });
        return;
      }

      setProcessing(true);
      setVerifyStage('Memeriksa integritas barcode & segel lokasi...');
      setScanMessage(null);

      const parsed = parseLocationBarcodePayload(cleaned);
      const matchedEmpPreview = employees.find((e) => {
        const eCode = (e.barcodeCode || '').trim().toUpperCase();
        const eNik = (e.nik || '').trim().toUpperCase();
        return (
          (eCode && eCode === parsed.barcodeCode) ||
          (parsed.nik && eNik === parsed.nik)
        );
      });

      const logFail = (logLabel: string, reason: string, emp = matchedEmpPreview) => {
        onLogBarcodeEvent({
          id: `bc-fail-${Date.now()}`,
          nik: emp?.nik || parsed.barcodeCode || '-',
          employeeName: emp?.name || currentUserName,
          email: emp?.email || currentUserEmail,
          action: direction === 'in' ? 'Scan Masuk' : 'Scan Pulang',
          scannerLabel: `${scannerLabel} · ${logLabel}`,
          barcodeCode: parsed.barcodeCode || '-',
          status: 'Gagal',
          timestamp: new Date().toISOString(),
        });
        setScanMessage({ type: 'err', text: reason });
      };

      try {
        // 1) Replay / rapid double-scan cooldown (60 seconds)
        const targetAction = direction === 'in' ? 'Scan Masuk' : 'Scan Pulang';
        if (matchedEmpPreview) {
          const recentDup = barcodeLogs.find((l) => {
            if (l.status !== 'Terverifikasi' || l.action !== targetAction) return false;
            if ((l.nik || '').toUpperCase() !== matchedEmpPreview.nik.toUpperCase()) return false;
            const elapsed = Date.now() - Date.parse(l.timestamp);
            return Number.isFinite(elapsed) && elapsed >= 0 && elapsed < 60_000;
          });
          if (recentDup) {
            const waitSec = Math.max(
              1,
              Math.ceil((60_000 - (Date.now() - Date.parse(recentDup.timestamp))) / 1000)
            );
            logFail(
              'Scan ganda ditolak',
              `Scan ganda terdeteksi untuk ${matchedEmpPreview.name}. Tunggu ${waitSec} detik sebelum memindai ulang.`
            );
            return;
          }
        }

        // 2) Verify cryptographic SHA-256 integrity seal on QR v2 payload
        const qrSealValid = await verifyBarcodeQrSeal(parsed);
        if (parsed.format === 'qr-json' && parsed.version === 2 && !qrSealValid) {
          setLastSecurityBadge({
            riskLevel: 'Ditolak',
            accuracy: 0,
            samples: 0,
            timeVerified: false,
            summary: 'Segel QR tidak valid (indikasi edit/pemalsuan)',
          });
          logFail(
            'QR dimodifikasi (segel invalid)',
            'Segel integritas QR Code tidak valid! Isi barcode terindikasi telah diubah atau dipalsukan. Gunakan kartu resmi dari Admin.'
          );
          return;
        }

        // 3) Network server clock check (prevents rolling back device clock to evade late status)
        setVerifyStage('Memvalidasi waktu server...');
        const timeCheck = await fetchNetworkTimeOffsetMs(3 * 60 * 1000);
        if (!timeCheck.ok) {
          setLastSecurityBadge({
            riskLevel: 'Ditolak',
            accuracy: 0,
            samples: 0,
            timeVerified: false,
            summary: 'Jam perangkat dimanipulasi / tidak sinkron',
          });
          logFail('Selisih jam perangkat', timeCheck.reason || 'Jam perangkat tidak sesuai server.');
          return;
        }

        // 4) Resolve target office radius from Admin's authoritative mapLocations
        const targetLoc =
          (parsed.branchCode &&
            findLocationByBranchCode(parsed.branchCode, parsed.branchName, mapLocations)) ||
          findLocationForEmployee(matchedEmpPreview, mapLocations);
        const radiusForAccuracyCheck = targetLoc?.radiusMeters ?? 150;

        // Gather employee's last recorded attendance GPS position for teleportation check
        let previousFix: PreviousGpsReference | null = null;
        if (matchedEmpPreview) {
          const lastAtt = attendance.find(
            (a) =>
              a.lat !== null &&
              a.lng !== null &&
              (a.nik === matchedEmpPreview.nik ||
                (a.email &&
                  matchedEmpPreview.email &&
                  a.email.toLowerCase() === matchedEmpPreview.email.toLowerCase()))
          );
          if (lastAtt && lastAtt.lat !== null && lastAtt.lng !== null) {
            previousFix = {
              lat: lastAtt.lat,
              lng: lastAtt.lng,
              timestampIso: lastAtt.updatedAt || `${lastAtt.date}T${lastAtt.clockIn}+07:00`,
              label: lastAtt.locationLabel,
            };
          }
        }

        // 5) ALWAYS capture fresh dual-sample live GPS (maximumAge: 0) — NEVER trust cached GPS
        setVerifyStage('Membaca GPS live ganda (anti fake GPS)...');
        let gpsResult;
        try {
          gpsResult = await captureVerifiedLiveGPS({
            maxRadiusMeters: radiusForAccuracyCheck,
            previousFix,
            referenceTimeMs: timeCheck.serverTimeMs,
          });
          setGpsFix(gpsResult.fix);
          setGpsError(null);
        } catch (gpsErr) {
          const msg =
            gpsErr instanceof Error
              ? gpsErr.message
              : 'GPS wajib aktif untuk memverifikasi tag lokasi barcode.';
          setGpsError(msg);
          logFail('GPS gagal / tidak aktif', msg);
          return;
        }

        if (!gpsResult.assessment.ok) {
          setLastSecurityBadge({
            riskLevel: 'Ditolak',
            accuracy: gpsResult.fix.accuracy,
            samples: gpsResult.assessment.sampleCount,
            timeVerified: timeCheck.checked,
            summary: gpsResult.assessment.flags.join(' · '),
          });
          logFail(
            `Fake GPS / Risiko (${gpsResult.assessment.flags[0] || 'ditolak'})`,
            gpsResult.assessment.reason || 'Terdeteksi indikasi Fake GPS / mock location.'
          );
          return;
        }

        // 6) Final strict verification against Admin's authoritative Employees & MapLocations
        setVerifyStage('Mencocokkan tag lokasi dengan Maps Admin...');
        const check = verifyBarcodeWithLocationTag({
          rawInput: cleaned,
          employees,
          mapLocations,
          gpsFix: gpsResult.fix,
          enforceSelfEmail: isAdmin ? null : currentUserEmail,
          qrSealValid,
        });

        if (!check.ok) {
          logFail(check.logLabel, check.reason, check.employee);
          return;
        }

        const secSummary = `GPS ±${Math.round(check.gps.accuracy)}m · ${gpsResult.assessment.sampleCount} sampel · Anti-Spoof: ${gpsResult.assessment.riskLevel}${
          timeCheck.checked ? ' · Jam Server OK' : ''
        }`;
        setLastSecurityBadge({
          riskLevel: gpsResult.assessment.riskLevel,
          accuracy: check.gps.accuracy,
          samples: gpsResult.assessment.sampleCount,
          timeVerified: timeCheck.checked,
          summary: secSummary,
        });

        await onBarcodeClockAction({
          employee: check.employee,
          barcodeCode: check.parsed.barcodeCode,
          scannerLabel: `${scannerLabel} · Tag [${check.location.branchCode}] (${check.distanceMeters} m · ±${Math.round(check.gps.accuracy)}m · ${gpsResult.assessment.riskLevel})`,
          branchName: check.location.name,
          branchCode: check.location.branchCode,
          lat: check.gps.lat,
          lng: check.gps.lng,
          distanceMeters: check.distanceMeters,
          radiusMeters: check.location.radiusMeters,
          inGeofence: true,
          direction,
          gpsAccuracy: check.gps.accuracy,
          securitySummary: secSummary,
        });
        setCodeInput('');
        setScanMessage({
          type: 'ok',
          text: `Terverifikasi [${check.location.branchCode}] ${check.location.name} (${check.distanceMeters} m / maks ${check.location.radiusMeters} m · ${secSummary}) · Absen ${
            direction === 'in' ? 'MASUK' : 'PULANG'
          } untuk ${check.employee.name} berhasil!`,
        });
      } catch (err) {
        setScanMessage({
          type: 'err',
          text: err instanceof Error ? err.message : 'Gagal memproses absen barcode.',
        });
      } finally {
        setProcessing(false);
        setVerifyStage('');
      }
    },
    [
      employees,
      mapLocations,
      attendance,
      barcodeLogs,
      isAdmin,
      currentUserEmail,
      currentUserName,
      direction,
      onBarcodeClockAction,
      onLogBarcodeEvent,
    ]
  );

  const startCamera = async () => {
    setCameraError(null);
    setScanMessage(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError(
        'Kamera tidak didukung di browser ini. Gunakan scanner USB atau ketik Kode Barcode lokasi.'
      );
      return;
    }

    // Read GPS in parallel while camera opens so tag check is instant after scan
    if (!gpsFix) {
      refreshGps().catch(() => {});
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);

      requestAnimationFrame(() => {
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        video.play().catch(() => {});

        const nativeDetector = getNativeBarcodeDetector();

        const tick = async () => {
          if (!streamRef.current || !videoRef.current) return;
          const v = videoRef.current;
          if (v.readyState >= 2 && v.videoWidth > 0) {
            const canvas = scanCanvasRef.current || document.createElement('canvas');
            scanCanvasRef.current = canvas;
            canvas.width = v.videoWidth;
            canvas.height = v.videoHeight;
            const ctx = canvas.getContext('2d');
            if (ctx) {
              ctx.drawImage(v, 0, 0, canvas.width, canvas.height);

              let detectedCode = '';
              if (nativeDetector) {
                try {
                  const found = await nativeDetector.detect(canvas);
                  if (found.length > 0 && found[0].rawValue) {
                    detectedCode = found[0].rawValue;
                  }
                } catch {
                  // Fallback to jsQR below
                }
              }

              if (!detectedCode) {
                const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
                const qr = jsQR(imgData.data, imgData.width, imgData.height, {
                  inversionAttempts: 'dontInvert',
                });
                if (qr?.data) detectedCode = qr.data;
              }

              if (detectedCode) {
                const nowMs = Date.now();
                if (
                  lastScannedRef.current.code !== detectedCode ||
                  nowMs - lastScannedRef.current.time > 4000
                ) {
                  lastScannedRef.current = { code: detectedCode, time: nowMs };
                  stopCamera();
                  await processBarcodeValue(detectedCode, 'Kamera Barcode / QR');
                  return;
                }
              }
            }
          }
          rafRef.current = requestAnimationFrame(tick);
        };

        rafRef.current = requestAnimationFrame(tick);
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (/denied|permission|NotAllowed/i.test(msg)) {
        setCameraError(
          'Izin kamera ditolak. Aktifkan izin kamera pada browser atau gunakan scanner USB / input kode barcode.'
        );
      } else {
        setCameraError(
          'Kamera tidak dapat diakses di jendela ini. Gunakan scanner USB atau ketik kode barcode lokasi.'
        );
      }
      stopCamera();
    }
  };

  const handleManualSubmit = (e: FormEvent) => {
    e.preventDefault();
    processBarcodeValue(codeInput, 'Scanner USB / Input Kode');
  };

  const handleDownloadCard = async () => {
    if (!cardEmployee || !issuedBarcodeCode || !issuedQrPayload || !activeCardLocation) return;
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 780;
      canvas.height = 490;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // Obsidian black & gold card background
      ctx.fillStyle = '#0A0907';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.strokeStyle = '#D4AF37';
      ctx.lineWidth = 6;
      ctx.strokeRect(18, 18, canvas.width - 36, canvas.height - 36);

      // Header bar
      ctx.fillStyle = '#19150C';
      ctx.fillRect(21, 21, canvas.width - 42, 86);
      ctx.fillStyle = '#F5D87D';
      ctx.font = 'bold 28px sans-serif';
      ctx.fillText('SIKABIMA ABSENSI', 44, 60);
      ctx.fillStyle = '#CFC8B8';
      ctx.font = '15px sans-serif';
      ctx.fillText(companyName || 'PT SIGAP KARYA BINTANG MARUNDA', 44, 86);

      // Branch Tag Badge on top-right
      ctx.fillStyle = '#D4AF37';
      ctx.fillRect(590, 42, 146, 36);
      ctx.fillStyle = '#0A0907';
      ctx.font = 'bold 16px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`TAG: ${activeCardBranchCode}`, 663, 66);
      ctx.textAlign = 'left';

      // Employee details
      ctx.fillStyle = '#F8F6F0';
      ctx.font = 'bold 28px sans-serif';
      ctx.fillText(cardEmployee.name.slice(0, 26), 44, 156);

      ctx.fillStyle = '#F5D87D';
      ctx.font = 'bold 19px monospace';
      ctx.fillText(`NIK: ${cardEmployee.nik}`, 44, 190);

      ctx.fillStyle = '#CFC8B8';
      ctx.font = '16px sans-serif';
      ctx.fillText(`Divisi  : ${cardEmployee.division}`, 44, 224);
      ctx.fillText(`Jabatan : ${cardEmployee.position}`, 44, 250);

      // Highlighted Location Tag Box
      ctx.fillStyle = '#18140C';
      ctx.fillRect(44, 268, 430, 72);
      ctx.strokeStyle = 'rgba(212,175,55,0.6)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(44, 268, 430, 72);
      ctx.fillStyle = '#F5D87D';
      ctx.font = 'bold 14px sans-serif';
      ctx.fillText(`LOKASI KANTOR: [${activeCardBranchCode}] ${activeCardLocation.name.slice(0, 28)}`, 56, 294);
      ctx.fillStyle = '#CFC8B8';
      ctx.font = '13px monospace';
      ctx.fillText(
        `GPS: ${activeCardLocation.lat.toFixed(5)}, ${activeCardLocation.lng.toFixed(5)} · R=${activeCardLocation.radiusMeters}m`,
        56,
        322
      );

      // QR Code on right (encodes JSON with coordinates + radius)
      const qrDataUrl = await QRCode.toDataURL(issuedQrPayload, {
        width: 220,
        margin: 2,
        errorCorrectionLevel: 'M',
        color: { dark: '#0A0907', light: '#FFFFFF' },
      });
      const qrImg = new Image();
      qrImg.src = qrDataUrl;
      await new Promise<void>((resolve) => {
        qrImg.onload = () => resolve();
      });
      ctx.drawImage(qrImg, 514, 134, 220, 220);

      // Linear Code128 barcode at bottom left
      const bcCanvas = document.createElement('canvas');
      JsBarcode(bcCanvas, issuedBarcodeCode, {
        format: 'CODE128',
        lineColor: '#0A0907',
        background: '#FFFFFF',
        width: 1.9,
        height: 58,
        displayValue: true,
        fontSize: 14,
        margin: 10,
      });
      ctx.drawImage(bcCanvas, 44, 358, 430, 96);

      // Footer label under QR
      ctx.fillStyle = '#F5D87D';
      ctx.font = 'bold 13px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(issuedBarcodeCode, 624, 384);
      ctx.fillStyle = '#A9A18E';
      ctx.font = '12px sans-serif';
      ctx.fillText('KHUSUS ABSEN IN / OUT · SEGEL SHA-256', 624, 406);
      ctx.fillText(`VALID RADIUS ${activeCardLocation.radiusMeters} M · ANTI FAKE GPS`, 624, 426);

      const url = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = url;
      a.download = `Kartu_Barcode_${cardEmployee.nik}_${activeCardBranchCode}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);

      onLogBarcodeEvent({
        id: `bc-card-${Date.now()}`,
        nik: cardEmployee.nik,
        employeeName: cardEmployee.name,
        email: cardEmployee.email,
        action: 'Cetak Kartu',
        scannerLabel: `Kartu [${activeCardBranchCode}] ${activeCardLocation.name}`,
        barcodeCode: issuedBarcodeCode,
        status: 'Terverifikasi',
        timestamp: new Date().toISOString(),
      });
    } catch {
      setScanMessage({ type: 'err', text: 'Gagal mengunduh gambar kartu barcode lokasi.' });
    }
  };

  const today = todayISO();
  const todayBarcodeCount = attendance.filter(
    (a) => a.date === today && (a.method === 'barcode' || a.barcodeVerified)
  ).length;
  const taggedEmployeesCount = employees.filter(
    (e) => e.status === 'Aktif' && e.barcodeActive !== false && isLocationTaggedCode(e.barcodeCode)
  ).length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#D4AF37]/25 pb-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#F8F6F0]">
            Absen Barcode Lokasi Kantor
          </h1>
          <p className="mt-1 text-sm text-[#A9A18E]">
            Barcode dibuat oleh Admin dengan tag lokasi kantor masing-masing karyawan. Absen In / Out
            otomatis memverifikasi kesesuaian GPS dengan tag lokasi di dalam barcode.
          </p>
        </div>
        <div className="flex items-center gap-4 text-xs text-[#CFC8B8]">
          <span>
            Barcode Lokasi Aktif:{' '}
            <strong className="font-mono-tabular text-[#F5D87D]">
              {taggedEmployeesCount}/{employees.length}
            </strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Absen Barcode Hari Ini:{' '}
            <strong className="font-mono-tabular text-emerald-400">{todayBarcodeCount}</strong>
          </span>
        </div>
      </div>

      {/* Gentle banner if Google Sheets not connected */}
      {!sheetConnected && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
            <span>
              Google Sheets belum terhubung. Hubungkan agar barcode lokasi yang dibuat Admin dan log
              absen otomatis tersimpan di tab <strong>Karyawan</strong>, <strong>Absensi</strong>{' '}
              &amp; <strong>Log_Barcode</strong>.
            </span>
          </div>
          {isAdmin && (
            <button
              type="button"
              onClick={onGoToSheets}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#D4AF37] px-3 py-1.5 font-semibold text-[#0A0907] hover:brightness-105 whitespace-nowrap shrink-0"
            >
              <Table2 className="h-3.5 w-3.5" />
              Hubungkan Google Sheets
            </button>
          )}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* LEFT: Live Barcode Scanner (Strict Location-Tag GPS Validation) */}
        <section className="gold-surface-strong rounded-2xl p-6 lg:col-span-6">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-semibold text-[#F8F6F0]">
                Scanner Absen In / Out
              </h2>
              <p className="mt-0.5 text-xs text-[#A9A18E]">
                {sheetTitle
                  ? `Sumber data: ${sheetTitle}`
                  : 'Lokasi dibaca otomatis dari tag di dalam barcode'}
              </p>
            </div>
            <ScanBarcode className="h-7 w-7 text-[#D4AF37]" />
          </div>

          {/* Direction toggle */}
          <div className="mt-5 flex items-center gap-1 rounded-lg border border-[#D4AF37]/25 bg-[#0A0907] p-1">
            <button
              type="button"
              onClick={() => setDirection('in')}
              className={`flex-1 rounded-md px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                direction === 'in'
                  ? 'bg-[#D4AF37] text-[#0A0907]'
                  : 'text-[#CFC8B8] hover:text-[#F8F6F0]'
              }`}
            >
              Absen Masuk (IN)
            </button>
            <button
              type="button"
              onClick={() => setDirection('out')}
              className={`flex-1 rounded-md px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                direction === 'out'
                  ? 'bg-[#D4AF37] text-[#0A0907]'
                  : 'text-[#CFC8B8] hover:text-[#F8F6F0]'
              }`}
            >
              Absen Pulang (OUT)
            </button>
          </div>

          {/* Mandatory Live GPS Verification Strip */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#D4AF37]/25 bg-[#0A0907] p-3.5">
            <div className="flex min-w-0 items-start gap-2.5">
              <MapPin
                className={`mt-0.5 h-4 w-4 shrink-0 ${
                  liveDistanceToOwnTag
                    ? liveDistanceToOwnTag.inRadius
                      ? 'text-emerald-400'
                      : 'text-red-400'
                    : 'text-[#F2CA52]'
                }`}
              />
              <div className="min-w-0">
                <p className="text-xs font-medium text-[#F8F6F0]">
                  Verifikasi GPS terhadap Tag Barcode
                </p>
                {gpsFix ? (
                  <p className="mt-0.5 font-mono-tabular text-[11px] text-[#CFC8B8]">
                    {gpsFix.lat}, {gpsFix.lng} (±{gpsFix.accuracy}m)
                    {liveDistanceToOwnTag && (
                      <span
                        className={
                          liveDistanceToOwnTag.inRadius ? ' text-emerald-400' : ' text-red-400'
                        }
                      >
                        {' '}
                        · {formatDistance(liveDistanceToOwnTag.dist)} dari{' '}
                        {liveDistanceToOwnTag.loc.name} (maks {liveDistanceToOwnTag.loc.radiusMeters}
                        m)
                      </span>
                    )}
                  </p>
                ) : (
                  <p className="mt-0.5 text-[11px] text-[#A9A18E]">
                    GPS otomatis dibaca saat scan untuk mencocokkan tag lokasi kantor pada barcode.
                  </p>
                )}
                {gpsError && <p className="mt-1 text-[11px] text-red-400">{gpsError}</p>}
              </div>
            </div>
            <button
              type="button"
              onClick={() => refreshGps()}
              disabled={gpsLoading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4AF37]/40 px-3 py-1.5 text-[11px] font-medium text-[#F5D87D] hover:bg-white/5 whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <Navigation className={`h-3.5 w-3.5 ${gpsLoading ? 'animate-spin' : ''}`} />
              {gpsLoading ? 'Membaca...' : gpsFix ? 'Perbarui GPS' : 'Aktifkan GPS'}
            </button>
          </div>

          {/* Compact Anti-Manipulation & Anti-Fake-GPS Protection Summary */}
          <div className="mt-3 grid gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/[0.04] p-3 text-[11px] sm:grid-cols-2">
            <div className="flex items-start gap-2">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
              <span className="text-[#CFC8B8]">
                <strong className="text-[#F8F6F0]">Tag Maps Admin &amp; Segel SHA-256</strong>
                <br />
                QR yang diubah / radius palsu otomatis ditolak.
              </span>
            </div>
            <div className="flex items-start gap-2">
              <Navigation className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
              <span className="text-[#CFC8B8]">
                <strong className="text-[#F8F6F0]">GPS Live Ganda &amp; Cek Jam Server</strong>
                <br />
                Anti cache, deteksi lonjakan &amp; fake GPS.
              </span>
            </div>
            {lastSecurityBadge && (
              <div
                className={`sm:col-span-2 mt-1 flex flex-wrap items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-[10px] font-mono-tabular ${
                  lastSecurityBadge.riskLevel === 'Aman'
                    ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                    : lastSecurityBadge.riskLevel === 'Waspada'
                    ? 'border-amber-500/35 bg-amber-500/10 text-amber-300'
                    : 'border-red-500/35 bg-red-500/10 text-red-300'
                }`}
              >
                <span>Status Keamanan Scan Terakhir: {lastSecurityBadge.riskLevel}</span>
                <span>{lastSecurityBadge.summary}</span>
              </div>
            )}
          </div>

          {/* Camera Viewport */}
          <div className="mt-4 overflow-hidden rounded-xl border border-[#D4AF37]/30 bg-[#0A0907]">
            {cameraActive ? (
              <div className="relative aspect-[4/3] w-full bg-black">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  className="h-full w-full object-cover"
                />
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <div className="h-44 w-44 rounded-2xl border-2 border-[#F5D87D] shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]" />
                </div>
                <button
                  type="button"
                  onClick={stopCamera}
                  className="absolute bottom-3 left-1/2 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-lg bg-red-600/90 px-4 py-1.5 text-xs font-semibold text-white hover:bg-red-600 whitespace-nowrap"
                >
                  <CameraOff className="h-3.5 w-3.5" />
                  Matikan Kamera
                </button>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center px-4 py-8 text-center">
                <QrCode className="h-12 w-12 text-[#D4AF37]/75" />
                <p className="mt-2 text-xs font-medium text-[#F0E9D4]">
                  Pindai QR Code atau Barcode Lokasi terbitan Admin
                </p>
                <p className="mt-1 max-w-xs text-[11px] text-[#9C9482]">
                  {isAdmin
                    ? 'Arahkan kamera ke Kartu Barcode resmi. Koordinat diverifikasi langsung ke Maps Admin & GPS live ganda.'
                    : 'Wajib pindai Kartu Barcode resmi milik Anda dengan kamera. Sistem membaca GPS live ulang setiap kali scan.'}
                </p>
                <div className="mt-3 flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    onClick={startCamera}
                    disabled={processing}
                    className="gold-btn inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs whitespace-nowrap disabled:opacity-50"
                  >
                    <Camera className="h-3.5 w-3.5" />
                    Buka Kamera Scanner
                  </button>
                  {isAdmin && cardHasTaggedBarcode && issuedQrPayload && (
                    <button
                      type="button"
                      onClick={() =>
                        processBarcodeValue(issuedQrPayload, 'Uji Scan Kartu (Admin)')
                      }
                      disabled={processing}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4AF37]/40 bg-[#1B170E] px-3.5 py-2 text-xs font-medium text-[#F5D87D] hover:bg-[#262013] whitespace-nowrap disabled:opacity-45"
                    >
                      <ScanBarcode className="h-3.5 w-3.5" />
                      Uji Scan {issuedBarcodeCode}
                    </button>
                  )}
                </div>
                {verifyStage && (
                  <p className="mt-3 text-[11px] font-medium text-[#F5D87D]">{verifyStage}</p>
                )}
                {cameraError && (
                  <p className="mt-3 max-w-sm text-xs text-amber-300">{cameraError}</p>
                )}
              </div>
            )}
          </div>

          {/* USB Scanner / Manual Tagged Code Input */}
          <form onSubmit={handleManualSubmit} className="mt-4 space-y-2.5">
            <label htmlFor="bc-code-input" className="block text-xs text-[#CFC8B8]">
              Scan Alat USB Barcode / Masukkan Kode Barcode Lokasi
            </label>
            <div className="flex gap-2">
              <input
                id="bc-code-input"
                type="text"
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value)}
                placeholder="Contoh: SKB.CABANG.SKB-001"
                autoComplete="off"
                className="flex-1 rounded-lg border border-[#D4AF37]/30 bg-[#0A0907] px-3.5 py-2.5 font-mono-tabular text-sm text-[#F8F6F0] placeholder:text-[#787060] focus:border-[#F5D87D] focus:outline-none"
              />
              <button
                type="submit"
                disabled={processing}
                className="gold-btn inline-flex items-center gap-1.5 rounded-lg px-4 py-2.5 text-xs whitespace-nowrap shrink-0"
              >
                <ScanBarcode className="h-4 w-4" />
                {processing ? 'Verifikasi...' : direction === 'in' ? 'Masuk' : 'Pulang'}
              </button>
            </div>
          </form>

          {scanMessage && (
            <div
              className={`mt-4 flex items-start gap-2 rounded-lg border px-3.5 py-2.5 text-xs ${
                scanMessage.type === 'ok'
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                  : 'border-red-500/40 bg-red-500/10 text-red-300'
              }`}
            >
              {scanMessage.type === 'ok' ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              ) : (
                <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
              )}
              <span>{scanMessage.text}</span>
            </div>
          )}
        </section>

        {/* RIGHT: Admin Barcode Issuer / Karyawan Official Card + Scan Log */}
        <section className="space-y-6 lg:col-span-6">
          <div className="gold-surface rounded-2xl p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="flex items-center gap-2 font-display text-base font-semibold text-[#F5D87D]">
                  {isAdmin ? (
                    <>
                      <ShieldCheck className="h-4 w-4" />
                      Buat Barcode Lokasi (Admin)
                    </>
                  ) : (
                    <>
                      <Lock className="h-4 w-4" />
                      Kartu Barcode Lokasi Saya
                    </>
                  )}
                </h2>
                <p className="mt-0.5 text-xs text-[#A9A18E]">
                  {isAdmin
                    ? 'Pilih karyawan dan kantor penugasan untuk menerbitkan Barcode bertag lokasi.'
                    : 'Diterbitkan khusus oleh Admin sesuai lokasi kantor penugasan Anda.'}
                </p>
              </div>
              {sheetConnected && onRefreshFromSheet && (
                <button
                  type="button"
                  onClick={onRefreshFromSheet}
                  disabled={isSyncing}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4AF37]/30 px-2.5 py-1.5 text-xs text-[#CFC8B8] hover:bg-white/5 whitespace-nowrap shrink-0"
                >
                  <RefreshCw className={`h-3 w-3 ${isSyncing ? 'animate-spin' : ''}`} />
                  Tarik GSheet
                </button>
              )}
            </div>

            {/* Admin-only Issuer Controls */}
            {isAdmin && employees.length > 0 && (
              <div className="mt-4 grid gap-3 rounded-xl border border-[#D4AF37]/25 bg-[#0A0907] p-3.5 sm:grid-cols-2">
                <div>
                  <label htmlFor="bc-emp-picker" className="block text-[11px] text-[#CFC8B8]">
                    1. Pilih Karyawan
                  </label>
                  <select
                    id="bc-emp-picker"
                    value={cardEmployee?.id || ''}
                    onChange={(e) => setCardEmpId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#12100c] px-3 py-2 text-xs text-[#F8F6F0] focus:border-[#F5D87D] focus:outline-none"
                  >
                    {employees.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.nik} — {e.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="bc-issue-loc" className="block text-[11px] text-[#CFC8B8]">
                    2. Tag Lokasi Kantor
                  </label>
                  <select
                    id="bc-issue-loc"
                    value={issueLocation?.id || ''}
                    onChange={(e) => setIssueLocId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#D4AF37]/30 bg-[#12100c] px-3 py-2 text-xs text-[#F8F6F0] focus:border-[#F5D87D] focus:outline-none"
                  >
                    {mapLocations.length === 0 ? (
                      <option value="">-- Belum ada lokasi kantor dari Admin --</option>
                    ) : (
                      mapLocations.map((loc) => (
                        <option key={loc.id} value={loc.id}>
                          [{normalizeBranchCode(loc.branchCode, loc.name)}] {loc.name} (
                          {loc.radiusMeters}m)
                        </option>
                      ))
                    )}
                  </select>
                </div>
                {onIssueBarcode && cardEmployee && issueLocation && (
                  <div className="flex flex-wrap items-center justify-between gap-2 sm:col-span-2 pt-1">
                    <span className="font-mono-tabular text-[11px] text-[#A9A18E]">
                      Kode Barcode:{' '}
                      <strong className="text-[#F5D87D]">{issuedBarcodeCode}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={handleAdminIssueBarcode}
                      className="gold-btn inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs whitespace-nowrap shrink-0"
                    >
                      <QrCode className="h-3.5 w-3.5" />
                      {adminNeedsReissue
                        ? 'Buat & Simpan Barcode Lokasi'
                        : 'Perbarui Barcode Lokasi'}
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Empty / Not Yet Issued States */}
            {!cardEmployee ? (
              <div className="mt-4 rounded-xl border border-dashed border-[#D4AF37]/30 bg-[#0A0907] px-4 py-8 text-center">
                <QrCode className="mx-auto h-9 w-9 text-[#D4AF37]/60" />
                <p className="mt-2 text-sm font-medium text-[#F0E9D4]">
                  Data karyawan belum ditemukan
                </p>
                <p className="mt-1 text-xs text-[#A9A18E]">
                  {isAdmin
                    ? 'Tambahkan karyawan di menu Karyawan atau tarik dari Google Sheets agar Admin dapat membuat Barcode lokasi.'
                    : `Minta Admin mendaftarkan email ${currentUserEmail} di menu Karyawan dan menerbitkan Barcode lokasi Anda.`}
                </p>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={onGoToEmployees}
                    className="gold-btn mt-4 inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs whitespace-nowrap"
                  >
                    Buka Menu Karyawan
                  </button>
                )}
              </div>
            ) : !isAdmin && !cardHasTaggedBarcode ? (
              <div className="mt-4 rounded-xl border border-dashed border-amber-500/40 bg-amber-500/5 px-4 py-8 text-center">
                <Lock className="mx-auto h-9 w-9 text-amber-400/80" />
                <p className="mt-2 text-sm font-medium text-[#F8F6F0]">
                  Barcode Lokasi Belum Dibuat Admin
                </p>
                <p className="mt-1 max-w-sm mx-auto text-xs text-[#CBC3B0]">
                  Kartu Barcode absen In / Out berisi tag lokasi kantor ({cardEmployee.branch || 'kantor Anda'}) harus diterbitkan terlebih dahulu oleh Admin.
                </p>
              </div>
            ) : !activeCardLocation ? (
              <div className="mt-4 rounded-xl border border-dashed border-amber-500/40 bg-amber-500/5 px-4 py-8 text-center">
                <MapPin className="mx-auto h-9 w-9 text-amber-400/80" />
                <p className="mt-2 text-sm font-medium text-[#F8F6F0]">
                  Tag Lokasi Kantor Belum Diatur
                </p>
                <p className="mt-1 text-xs text-[#CBC3B0]">
                  Tambahkan titik kantor cabang di menu Map Tagging terlebih dahulu.
                </p>
              </div>
            ) : (
              /* Active Location-Tagged Card Preview */
              <div className="mt-4 rounded-2xl border border-[#D4AF37]/45 bg-[#0A0907] p-5">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="text-[11px] font-medium uppercase tracking-wider text-[#E8C352]">
                      {companyName}
                    </p>
                    <p className="truncate font-display text-xl font-bold text-[#F8F6F0]">
                      {cardEmployee.name}
                    </p>
                    <p className="font-mono-tabular text-xs font-semibold text-[#F5D87D]">
                      NIK: {cardEmployee.nik}
                    </p>
                    <p className="text-xs text-[#CFC8B8]">
                      {cardEmployee.division} · {cardEmployee.position}
                    </p>
                    <div className="mt-2 rounded-lg border border-[#D4AF37]/30 bg-[#15120B] px-2.5 py-2">
                      <p className="flex items-center gap-1.5 text-[11px] font-semibold text-[#F5D87D]">
                        <MapPin className="h-3.5 w-3.5 shrink-0" />
                        [{activeCardBranchCode}] {activeCardLocation.name}
                      </p>
                      <p className="mt-0.5 font-mono-tabular text-[10px] text-[#A9A18E]">
                        {activeCardLocation.lat.toFixed(5)}, {activeCardLocation.lng.toFixed(5)} ·
                        Radius {activeCardLocation.radiusMeters} m
                      </p>
                    </div>
                  </div>

                  {/* High-contrast white QR box (contains JSON location tag) */}
                  <div className="rounded-xl bg-white p-2 shadow-lg shrink-0">
                    <canvas ref={qrCanvasRef} className="block h-[132px] w-[132px]" />
                  </div>
                </div>

                {/* High-contrast Code128 linear barcode (SKB.BRANCH.NIK) */}
                <div className="mt-4 flex justify-center overflow-hidden rounded-xl bg-white px-3 py-2">
                  <svg ref={barcodeSvgRef} className="max-w-full" />
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5">
                  <span
                    className={`text-xs font-medium ${
                      adminNeedsReissue
                        ? 'text-amber-400'
                        : cardEmployee.status === 'Aktif' && cardEmployee.barcodeActive !== false
                        ? 'text-emerald-400'
                        : 'text-amber-400'
                    }`}
                  >
                    {adminNeedsReissue
                      ? 'Pratinjau · Klik "Buat & Simpan Barcode Lokasi" agar aktif'
                      : `Terbit & Aktif · Tag [${activeCardBranchCode}] · Segel SHA-256`}
                  </span>
                  <button
                    type="button"
                    onClick={handleDownloadCard}
                    disabled={isAdmin && adminNeedsReissue}
                    className="gold-btn inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs whitespace-nowrap shrink-0 disabled:opacity-45"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Unduh Kartu PNG
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Scan Activity Log (strictly scoped by role) */}
          {(() => {
            const visibleBarcodeLogs = isAdmin
              ? barcodeLogs
              : barcodeLogs.filter(
                  (l) =>
                    (l.email &&
                      currentUserEmail &&
                      l.email.toLowerCase() === currentUserEmail.toLowerCase()) ||
                    (ownEmployee?.nik && l.nik && l.nik.toUpperCase() === ownEmployee.nik.toUpperCase())
                );
            return (
              <div className="gold-surface rounded-2xl p-6">
                <h2 className="font-display text-base font-semibold text-[#F8F6F0]">
                  {isAdmin ? 'Riwayat Scan Barcode' : 'Riwayat Scan Saya'} (
                  {visibleBarcodeLogs.length})
                </h2>
                {visibleBarcodeLogs.length === 0 ? (
                  <p className="mt-3 text-xs text-[#9C9482]">
                    Belum ada riwayat pemindaian barcode lokasi.
                  </p>
                ) : (
                  <div className="mt-3 max-h-56 divide-y divide-[#D4AF37]/12 overflow-y-auto">
                    {visibleBarcodeLogs.slice(0, 12).map((log) => (
                      <div
                        key={log.id}
                        className="flex items-start justify-between gap-3 py-2.5 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-medium text-[#F8F6F0]">
                            {log.employeeName}{' '}
                            <span className="font-mono-tabular text-[#A9A18E]">· {log.nik}</span>
                          </p>
                          <p className="mt-0.5 text-[#A9A18E]">
                            {log.action} · {log.scannerLabel}
                          </p>
                          <p className="mt-0.5 font-mono-tabular text-[11px] text-[#E8C352]">
                            {log.barcodeCode}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p
                            className={
                              log.status === 'Terverifikasi' ? 'text-emerald-400' : 'text-red-400'
                            }
                          >
                            {log.status}
                          </p>
                          <p className="mt-0.5 font-mono-tabular text-[10px] text-[#9C9482]">
                            {formatDateTimeID(log.timestamp)}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}
        </section>
      </div>
    </div>
  );
}
