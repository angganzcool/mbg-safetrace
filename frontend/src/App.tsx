import { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Camera,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock,
  Eye,
  FileText,
  Info,
  Lock,
  LogIn,
  LogOut,
  MapPin,
  MessageSquareWarning,
  Play,
  Plus,
  Printer,
  QrCode,
  ShieldCheck,
  Sliders,
  Smartphone,
  Sparkles,
  Thermometer,
  UserCheck,
  X,
} from 'lucide-react';
import { api, getToken, setToken } from './api';
import { QrScannerModal } from './components/QrScannerModal';
import { ComplianceGauge, TemperatureChainChart } from './components/VisualCharts';
import type {
  AlertItem,
  Batch,
  MenuItem,
  OverviewData,
  RuleItem,
  SPPG,
  School,
  UserInfo,
} from './types';

type Tab = 'dashboard' | 'batches' | 'report' | 'rules';

const SYMPTOM_OPTIONS = [
  'Mual / muntah',
  'Sakit perut / kram',
  'Diare',
  'Pusing',
  'Makanan berbau asam / basi',
  'Perubahan warna / tekstur',
];

const SEVERITY_LABELS: Record<string, string> = {
  critical: 'Kritis',
  warning: 'Peringatan',
  info: 'Info SOP',
};

const ALERT_STATUS_LABELS: Record<string, string> = {
  open: 'Terbuka',
  acknowledged: 'Diterima',
  investigating: 'Investigasi',
  resolved: 'Selesai',
  false_alarm: 'Bukan Insiden',
};

const BATCH_STATUS_META: Record<string, { label: string; cls: string }> = {
  open: { label: 'Produksi Dapur', cls: 'bg-sky-100 text-sky-800 border-sky-200' },
  in_transit: { label: 'Dalam Pengiriman', cls: 'bg-amber-100 text-amber-800 border-amber-200' },
  served: { label: 'Sudah Disajikan', cls: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  closed: { label: 'Selesai', cls: 'bg-slate-100 text-slate-700 border-slate-200' },
  flagged: { label: 'Berisiko Tinggi', cls: 'bg-red-100 text-red-800 border-red-200' },
};

const EVENT_STAGE_META: Record<string, { label: string; desc: string }> = {
  COOKED: { label: 'Masak Selesai (COOKED)', desc: 'Pengukuran suhu inti masakan di dapur SPPG' },
  PACKED: { label: 'Pengemasan (PACKED)', desc: 'Pemorsian ke dalam wadah ompreng tertutup' },
  DISPATCHED: { label: 'Keberangkatan (DISPATCHED)', desc: 'Scan QR oleh armada distribusi menuju sekolah' },
  RECEIVED: { label: 'Diterima Sekolah (RECEIVED)', desc: 'Verifikasi kedatangan oleh petugas/guru sekolah' },
  SERVED: { label: 'Disajikan (SERVED)', desc: 'Makanan dibagikan kepada siswa penerima manfaat' },
  NOTE: { label: 'Catatan Audit (NOTE)', desc: 'Koreksi atau catatan pengawasan tambahan' },
};

const RULE_TITLES: Record<string, string> = {
  MAX_COOK_TO_SERVE: 'Batas Waktu Masak hingga Penyajian',
  HOT_HOLD_TEMP: 'Standar Suhu Tahan Makanan Panas',
  COLD_HOLD_TEMP: 'Standar Suhu Rantai Makanan Dingin',
  MISSING_DISPATCH: 'Peringatan Keterlambatan Pengiriman',
  NO_PHOTO_EVIDENCE: 'Kewajiban Bukti Foto Tahap Kritis',
  REPORT_CLUSTER: 'Deteksi Dini Klaster Keluhan SPPG',
};

function formatRuleParams(code: string, params: Record<string, unknown>): string[] {
  const pills: string[] = [];
  if (params.max_hours !== undefined) pills.push(`Maksimal ${params.max_hours} Jam (Risiko tinggi: -1 Jam)`);
  if (params.min_c !== undefined) pills.push(`Suhu Min. ${params.min_c}°C`);
  if (params.max_c !== undefined) pills.push(`Suhu Maks. ${params.max_c}°C`);
  if (params.grace_min !== undefined) pills.push(`Toleransi ${params.grace_min} Menit`);
  if (params.max_minutes !== undefined) pills.push(`Batas Tunggu ${params.max_minutes} Menit`);
  if (Array.isArray(params.events)) pills.push(`Wajib pada: ${params.events.join(', ')}`);
  if (params.min_reports !== undefined && params.window_hours !== undefined) {
    pills.push(`≥ ${params.min_reports} Laporan dalam ${params.window_hours} Jam`);
  }
  if (pills.length === 0) pills.push(`${code}: Aktif`);
  return pills;
}

function resolvePhotoUrl(photoKey: string): string {
  if (photoKey.startsWith('/uploads/') || photoKey.startsWith('http')) {
    return photoKey;
  }
  if (photoKey.includes('packed')) {
    return '/images/evidence-ompreng.svg';
  }
  return '/images/evidence-thermometer.svg';
}

function SeverityBadge({ severity }: { severity: string }) {
  const cls =
    severity === 'critical'
      ? 'bg-red-100 text-red-800 border-red-200'
      : severity === 'warning'
      ? 'bg-amber-100 text-amber-800 border-amber-200'
      : 'bg-sky-100 text-sky-800 border-sky-200';
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${cls}`}>
      {SEVERITY_LABELS[severity] || severity}
    </span>
  );
}

export default function App() {
  const [tab, setTab] = useState<Tab>('dashboard');
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [sppgs, setSppgs] = useState<SPPG[]>([]);
  const [schools, setSchools] = useState<School[]>([]);
  const [menus, setMenus] = useState<MenuItem[]>([]);
  const [rules, setRules] = useState<RuleItem[]>([]);
  const [selectedBatchId, setSelectedBatchId] = useState<string | null>(null);
  const [chartBatchId, setChartBatchId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [showPresenterDock, setShowPresenterDock] = useState(false);
  const [previewPhoto, setPreviewPhoto] = useState<{
    url: string;
    title: string;
    hash: string;
    temp?: number | null;
  } | null>(null);

  // Auth state
  const [user, setUser] = useState<UserInfo | null>(null);
  const [showLogin, setShowLogin] = useState(false);
  const [showQrScanner, setShowQrScanner] = useState(false);
  const [loginPhone, setLoginPhone] = useState('081200000000');
  const [loginPassword, setLoginPassword] = useState('admin123');

  // New batch form
  const [newBatchSppg, setNewBatchSppg] = useState('');
  const [newBatchMenu, setNewBatchMenu] = useState('');
  const [newBatchPortions, setNewBatchPortions] = useState(250);
  const [newBatchNote, setNewBatchNote] = useState('');

  // New event form
  const [evType, setEvType] = useState('COOKED');
  const [evTemp, setEvTemp] = useState('');
  const [evNote, setEvNote] = useState('');
  const [evPhotoFile, setEvPhotoFile] = useState<File | null>(null);

  // Public report form
  const [repSppg, setRepSppg] = useState('');
  const [repSchool, setRepSchool] = useState('');
  const [repMenu, setRepMenu] = useState('');
  const [repSymptoms, setRepSymptoms] = useState<string[]>([]);
  const [repAffected, setRepAffected] = useState(2);
  const [repText, setRepText] = useState('');
  const [repContact, setRepContact] = useState('');
  const [repConsent, setRepConsent] = useState(false);
  const [repFile, setRepFile] = useState<File | null>(null);

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4200);
  };

  const switchTab = (next: Tab) => {
    setTab(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const refreshAll = async () => {
    try {
      const [ov, al, ba, sp, sc, mn, ru] = await Promise.all([
        api.getOverview(),
        api.getAlerts(),
        api.getBatches(),
        api.getSppgs(),
        api.getSchools(),
        api.getMenus(),
        api.getRules(),
      ]);
      setOverview(ov);
      setAlerts(al);
      setBatches(ba);
      setSppgs(sp);
      setSchools(sc);
      setMenus(mn);
      setRules(ru);
      if (!newBatchSppg && sp.length > 0) setNewBatchSppg(sp[0].id);
      if (!newBatchMenu && mn.length > 0) setNewBatchMenu(mn[0].id);
      if (!repSppg && sp.length > 0) {
        const tebet = sp.find((x) => x.code.includes('JKT')) || sp[0];
        setRepSppg(tebet.id);
      }
      if (!selectedBatchId && ba.length > 0) {
        const risky = ba.find((x) => x.risk_flag) || ba[0];
        setSelectedBatchId(risky.id);
      }
      if (!chartBatchId && ba.length > 0) {
        const risky = ba.find((x) => x.risk_flag && x.events.length > 0) || ba[0];
        setChartBatchId(risky.id);
      }
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Gagal memuat data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (getToken()) {
      api.me().then(setUser).catch(() => setToken(null));
    }
    refreshAll();
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPreviewPhoto(null);
        setShowLogin(false);
        setShowQrScanner(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const selectedBatch = batches.find((b) => b.id === selectedBatchId) || batches[0] || null;
  const featuredTempBatch =
    batches.find((b) => b.id === chartBatchId) ||
    batches.find((b) => b.risk_flag && b.events.length > 0) ||
    batches[0] ||
    null;

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await api.login(loginPhone, loginPassword);
      setToken(res.access_token);
      setUser(res.user);
      setShowLogin(false);
      notify(`Masuk sebagai ${res.user.name}`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Login gagal');
    }
  };

  const handleLogout = () => {
    setToken(null);
    setUser(null);
    notify('Keluar dari sesi akun petugas');
  };

  const handleQrDetected = async (qrCode: string) => {
    setShowQrScanner(false);
    try {
      const found = await api.getBatchByQr(qrCode);
      setSelectedBatchId(found.id);
      switchTab('batches');
      notify(`QR ${found.qr_code} terverifikasi`);
    } catch (err) {
      notify(err instanceof Error ? err.message : `QR ${qrCode} tidak ditemukan`);
    }
  };

  const handleCreateBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const targetSchools = schools
        .filter((s) => s.sppg_id === newBatchSppg)
        .slice(0, 1)
        .map((s) => ({ school_id: s.id, portions: newBatchPortions }));
      const created = await api.createBatch({
        sppg_id: newBatchSppg,
        menu_item_id: newBatchMenu || undefined,
        menu_note: newBatchNote || undefined,
        portions: Number(newBatchPortions),
        schools: targetSchools,
      });
      setSelectedBatchId(created.id);
      setNewBatchNote('');
      notify(`Batch baru ${created.qr_code} & label QR berhasil dibuat`);
      await refreshAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal membuat batch');
    }
  };

  const handleQuickFillNextEvent = () => {
    if (!selectedBatch) return;
    const order = ['COOKED', 'PACKED', 'DISPATCHED', 'RECEIVED', 'SERVED'];
    const existing = new Set(selectedBatch.events.map((e) => e.event_type));
    const nextStage = order.find((s) => !existing.has(s as never)) || 'NOTE';
    const isCold = selectedBatch.holding_type === 'cold';
    const sampleTemp = isCold ? '4.1' : nextStage === 'COOKED' ? '78.0' : '65.5';
    setEvType(nextStage);
    setEvTemp(sampleTemp);
    setEvNote(
      nextStage === 'RECEIVED'
        ? 'Ompreng diterima tim sekolah dalam kondisi tersegel baik'
        : nextStage === 'SERVED'
        ? 'Disajikan tepat waktu kepada siswa, suhu aman sesuai SOP'
        : 'Pemeriksaan QC lapangan sesuai standar'
    );
    notify(`Contoh data tahap ${nextStage} diisi otomatis`);
  };

  const handleAddEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBatch) return;
    try {
      let photoKey: string | undefined;
      if (evPhotoFile) {
        const up = await api.uploadBatchEventPhoto(selectedBatch.id, evPhotoFile);
        photoKey = up.photo_key;
      }
      await api.addBatchEvent(selectedBatch.id, {
        event_type: evType,
        temperature_c: evTemp ? Number(evTemp) : undefined,
        photo_key: photoKey,
        note: evNote || undefined,
      });
      setEvTemp('');
      setEvNote('');
      setEvPhotoFile(null);
      notify(`Tahap ${evType} tercatat dalam rantai hash SHA-256`);
      await refreshAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menambah event');
    }
  };

  const handleAlertStatus = async (id: string, status: string) => {
    try {
      await api.updateAlertStatus(id, status);
      notify(`Status tindak lanjut diperbarui: ${ALERT_STATUS_LABELS[status] || status}`);
      await refreshAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal mengubah status alert');
    }
  };

  const handleQuickFillReport = () => {
    const targetSppg = sppgs.find((s) => s.code.includes('JKT')) || sppgs[0];
    if (targetSppg) {
      setRepSppg(targetSppg.id);
      const targetSchool = schools.find((sc) => sc.sppg_id === targetSppg.id);
      setRepSchool(targetSchool?.id || '');
    }
    setRepMenu('Nasi Rendang Telur + Sayur Lodeh Santan');
    setRepSymptoms(['Makanan berbau asam / basi', 'Mual / muntah']);
    setRepAffected(3);
    setRepText(
      'Saat jam makan siang dimulai, beberapa porsi sayur lodeh beraroma asam sehingga pembagian langsung dihentikan sementara oleh guru piket.'
    );
    notify('Contoh laporan keluhan sekolah berhasil diisi');
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const created = await api.submitReport({
        sppg_id: repSppg || undefined,
        school_id: repSchool || undefined,
        menu_note: repMenu || undefined,
        symptoms: repSymptoms,
        affected_est: Number(repAffected),
        free_text: repText || undefined,
        contact: repContact || undefined,
        consent_given: repConsent,
      });
      if (repFile) {
        await api.uploadReportPhoto(created.id, repFile);
      }
      setRepMenu('');
      setRepSymptoms([]);
      setRepAffected(1);
      setRepText('');
      setRepContact('');
      setRepConsent(false);
      setRepFile(null);
      notify('Laporan diterima & dievaluasi otomatis oleh detektor klaster 24 jam.');
      await refreshAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal mengirim laporan');
    }
  };

  const handleToggleRule = async (rule: RuleItem) => {
    try {
      await api.updateRule(rule.code, { enabled: !rule.enabled });
      notify(`Aturan ${RULE_TITLES[rule.code] || rule.code} ${!rule.enabled ? 'diaktifkan' : 'dinonaktifkan'}`);
      await refreshAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Perubahan aturan memerlukan login Admin');
    }
  };

  return (
    <div className="bg-grid-subtle min-h-screen bg-slate-50 text-slate-900">
      {/* Compact Top Status & Presentation Mode Bar */}
      <div className="border-b border-slate-800 bg-slate-950 px-4 py-1.5 text-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-0.5 font-bold text-emerald-300 ring-1 ring-emerald-400/30">
              <span className="relative flex h-1.5 w-1.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-400" />
              </span>
              DEMO INTERAKTIF · PRA-PILOT
            </span>
            <span className="text-slate-300">
              Menampilkan data simulasi SPPG. Seluruh pembuatan QR, input suhu, &amp; laporan baru bekerja <strong>live</strong>.
            </span>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setShowPresenterDock((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-bold transition ${
                showPresenterDock
                  ? 'bg-amber-400 text-slate-950'
                  : 'bg-white/10 text-amber-300 hover:bg-white/20'
              }`}
            >
              <Play className="h-3 w-3 fill-current" />
              {showPresenterDock ? 'Tutup Panduan Presentasi' : 'Alur Presentasi (4 Langkah)'}
            </button>
          </div>
        </div>
      </div>

      {/* Sticky Glass Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <button
            type="button"
            onClick={() => switchTab('dashboard')}
            className="flex items-center gap-3 text-left"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-700 text-white shadow-md shadow-emerald-600/20">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-base font-extrabold tracking-tight text-slate-900 sm:text-lg">
                  MBG SafeTrace
                </span>
                <span className="rounded-md bg-emerald-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-700 ring-1 ring-emerald-200">
                  v0.1.0-pilot
                </span>
              </div>
              <p className="text-[11px] font-medium text-slate-500">
                Sistem Kendali Mutu Pangan &amp; Peringatan Dini Klaster MBG
              </p>
            </div>
          </button>

          <nav className="flex flex-wrap items-center gap-1.5">
            {[
              {
                id: 'dashboard',
                label: 'Dashboard Pengawas',
                icon: ClipboardList,
                badge: overview?.open_alerts ? `${overview.open_alerts}` : undefined,
                badgeAlert: true,
              },
              {
                id: 'batches',
                label: 'Pelacak Batch & QR',
                icon: QrCode,
                badge: batches.length ? `${batches.length}` : undefined,
                badgeAlert: false,
              },
              { id: 'report', label: 'Form Laporan Sekolah', icon: MessageSquareWarning },
              { id: 'rules', label: 'SOP & Rule Engine', icon: Sliders },
            ].map(({ id, label, icon: Icon, badge, badgeAlert }) => {
              const active = tab === id;
              return (
                <button
                  key={id}
                  onClick={() => switchTab(id as Tab)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition-all duration-200 sm:text-sm ${
                    active
                      ? 'bg-slate-900 text-white shadow-md shadow-slate-900/15'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Icon className={`h-4 w-4 ${active ? 'text-emerald-400' : ''}`} />
                  <span>{label}</span>
                  {badge && (
                    <span
                      className={`ml-0.5 rounded-full px-1.5 py-0.2 text-[10px] font-extrabold ${
                        badgeAlert
                          ? active
                            ? 'bg-red-500 text-white'
                            : 'bg-red-100 text-red-700'
                          : active
                          ? 'bg-white/20 text-white'
                          : 'bg-slate-200/80 text-slate-700'
                      }`}
                    >
                      {badge}
                    </span>
                  )}
                </button>
              );
            })}

            {user ? (
              <div className="ml-1 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs">
                <UserCheck className="h-4 w-4 text-emerald-700" />
                <span className="font-bold text-emerald-900">{user.name.split(' ')[0]}</span>
                <span className="rounded bg-emerald-200/70 px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-emerald-900">
                  {user.role}
                </span>
                <button
                  onClick={handleLogout}
                  title="Keluar"
                  className="rounded p-0.5 text-slate-500 hover:bg-emerald-100 hover:text-slate-800"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <button
                onClick={() => setShowLogin(true)}
                className="ml-1 inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 shadow-2xs transition hover:border-emerald-500 hover:bg-emerald-50/50"
              >
                <LogIn className="h-3.5 w-3.5 text-emerald-600" />
                Login Peran
              </button>
            )}
          </nav>
        </div>

        {/* Collapsible Guided Presentation Dock */}
        {showPresenterDock && (
          <div className="animate-fade-up border-t border-emerald-200/80 bg-gradient-to-r from-emerald-50/90 via-teal-50/80 to-slate-50 px-4 py-3">
            <div className="mx-auto max-w-7xl">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-extrabold uppercase tracking-wider text-emerald-900">
                  Skenario Demo Presentasi Cepat (Klik Berurutan 1 → 4)
                </span>
                <button
                  onClick={() => setShowPresenterDock(false)}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-800"
                >
                  Sembunyikan
                </button>
              </div>
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  {
                    step: '1',
                    title: 'Dashboard Kepatuhan Wilayah',
                    desc: 'Tunjukkan perbandingan dapur patuh vs dapur berisiko secara real-time.',
                    action: () => switchTab('dashboard'),
                  },
                  {
                    step: '2',
                    title: 'Audit QR & Pelanggaran Suhu',
                    desc: 'Buka batch MBG-JKT02-001 (suhu turun ke 48.5°C) & stiker QR cetak.',
                    action: () => {
                      const risky = batches.find((b) => b.qr_code === 'MBG-JKT02-001') || batches.find((b) => b.risk_flag);
                      if (risky) setSelectedBatchId(risky.id);
                      switchTab('batches');
                    },
                  },
                  {
                    step: '3',
                    title: 'Simulasi Laporan & Klaster',
                    desc: 'Isi otomatis keluhan sekolah tanpa login (UU PDP) untuk memicu alert klaster.',
                    action: () => {
                      handleQuickFillReport();
                      switchTab('report');
                    },
                  },
                  {
                    step: '4',
                    title: 'SOP Dinamis & Tanpa Alat Mahal',
                    desc: 'Tunjukkan aturan BGN/Kemenkes & kesiapan dapur modal HP + termometer.',
                    action: () => switchTab('rules'),
                  },
                ].map((item) => (
                  <button
                    key={item.step}
                    type="button"
                    onClick={item.action}
                    className="group flex flex-col justify-between rounded-xl border border-emerald-200/90 bg-white p-3 text-left shadow-2xs transition hover:-translate-y-0.5 hover:border-emerald-500 hover:shadow-md"
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-emerald-600 text-[11px] font-extrabold text-white">
                          {item.step}
                        </span>
                        <ArrowRight className="h-3.5 w-3.5 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-emerald-600" />
                      </div>
                      <p className="mt-1.5 text-xs font-extrabold text-slate-900">{item.title}</p>
                      <p className="mt-0.5 text-[11px] leading-snug text-slate-500">{item.desc}</p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </header>

      {/* Toast Notification */}
      {toast && (
        <div className="animate-fade-up fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white shadow-xl ring-1 ring-white/10">
          <Sparkles className="h-4 w-4 text-emerald-400" />
          {toast}
        </div>
      )}

      {/* Photo Evidence Lightbox Modal */}
      {previewPhoto && (
        <div
          onClick={() => setPreviewPhoto(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-fade-up w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">{previewPhoto.title}</h3>
                <p className="font-mono text-[10px] text-slate-500">
                  SHA-256: {previewPhoto.hash.slice(0, 32)}...
                </p>
              </div>
              <button
                onClick={() => setPreviewPhoto(null)}
                aria-label="Tutup pratinjau foto"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="bg-slate-900 p-4">
              <img
                src={previewPhoto.url}
                alt={previewPhoto.title}
                className="max-h-80 w-full rounded-xl object-contain"
              />
            </div>
            <div className="flex items-center justify-between bg-slate-50 px-5 py-3 text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700">
                <CheckCircle2 className="h-4 w-4" />
                Terkunci di Log Append-Only
              </span>
              {previewPhoto.temp !== null && previewPhoto.temp !== undefined && (
                <span className="rounded-md bg-white px-2.5 py-1 font-mono font-bold text-slate-800 ring-1 ring-slate-200">
                  Suhu Tercatat: {previewPhoto.temp}°C
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* QR Scanner Modal */}
      {showQrScanner && (
        <QrScannerModal
          onDetected={handleQrDetected}
          onClose={() => setShowQrScanner(false)}
          demoBatches={batches.map((b) => ({
            qr_code: b.qr_code,
            label: b.menu_name || b.qr_code,
            risky: b.risk_flag,
          }))}
        />
      )}

      {/* RBAC Login Modal */}
      {showLogin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="animate-fade-up w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-extrabold text-slate-900">Simulasi Peran Pengguna (RBAC)</h2>
              <button
                onClick={() => setShowLogin(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Pilih peran untuk menguji hak akses petugas dapur, pengawas Dinkes/KPPG, atau administrator.
            </p>
            <div className="mt-3 grid grid-cols-3 gap-2">
              {[
                { label: 'Admin Sistem', role: 'Kelola SOP', phone: '081200000000', pw: 'admin123' },
                { label: 'Pengawas', role: 'Audit & Alert', phone: '081200000002', pw: 'demo123' },
                { label: 'Petugas SPPG', role: 'Input QR/Suhu', phone: '081200000001', pw: 'demo123' },
              ].map((acc) => {
                const selected = loginPhone === acc.phone;
                return (
                  <button
                    key={acc.phone}
                    type="button"
                    onClick={() => {
                      setLoginPhone(acc.phone);
                      setLoginPassword(acc.pw);
                    }}
                    className={`rounded-xl border p-2.5 text-left transition ${
                      selected
                        ? 'border-emerald-500 bg-emerald-50 ring-2 ring-emerald-500/20'
                        : 'border-slate-200 bg-slate-50 hover:border-emerald-300'
                    }`}
                  >
                    <p className="text-xs font-extrabold text-slate-900">{acc.label}</p>
                    <p className="mt-0.5 text-[10px] font-medium text-slate-500">{acc.role}</p>
                  </button>
                );
              })}
            </div>
            <form onSubmit={handleLogin} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700">Nomor HP Terdaftar</label>
                <input
                  type="text"
                  value={loginPhone}
                  onChange={(e) => setLoginPhone(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm focus:border-emerald-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Kata Sandi</label>
                <input
                  type="password"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowLogin(false)}
                  className="rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-emerald-700"
                >
                  Masuk Sekarang
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {loading ? (
          <div className="flex flex-col items-center justify-center gap-3 py-24 text-sm font-medium text-slate-500">
            <div className="h-9 w-9 animate-spin rounded-full border-4 border-emerald-200 border-t-emerald-600" />
            Menyiapkan panel kendali MBG SafeTrace...
          </div>
        ) : (
          <>
            {/* TAB 1: EXECUTIVE DASHBOARD */}
            {tab === 'dashboard' && overview && (
              <div className="animate-fade-up space-y-6">
                {/* Executive Hero Showcase */}
                <section className="relative overflow-hidden rounded-3xl border border-emerald-800/40 bg-gradient-to-br from-slate-950 via-emerald-950 to-teal-900 text-white shadow-xl">
                  <div className="grid items-center gap-6 p-6 lg:grid-cols-12 lg:p-8">
                    <div className="space-y-4 lg:col-span-7">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-400/15 px-3 py-1 text-xs font-bold text-emerald-200 ring-1 ring-emerald-400/30">
                          <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                          Bukti Kepatuhan SOP Digital SPPG
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-slate-200">
                          Tanpa Investasi Alat IoT Mahal
                        </span>
                      </div>

                      <h2 className="text-2xl font-extrabold leading-tight tracking-tight sm:text-3xl lg:text-[34px]">
                        Cegah Risiko Keracunan Sebelum Makanan Disajikan di Sekolah
                      </h2>

                      <p className="max-w-2xl text-sm leading-relaxed text-slate-300">
                        Setiap batch produksi diberi <strong>QR unik</strong> untuk melacak jeda waktu masak-ke-saji, suhu penyajian, dan bukti foto termometer dengan <strong>log tahan-ubah SHA-256</strong>—dilengkapi deteksi dini klaster keluhan sekolah.
                      </p>

                      {/* 3 Executive Value Highlights */}
                      <div className="grid grid-cols-3 gap-2.5 pt-1 sm:max-w-xl">
                        {[
                          { val: '< 30 dtk', lbl: 'Input per tahap via HP' },
                          { val: 'SHA-256', lbl: 'Audit log anti-manipulasi' },
                          { val: '24 Jam', lbl: 'Deteksi dini klaster SPPG' },
                        ].map((m) => (
                          <div
                            key={m.val}
                            className="rounded-xl border border-white/10 bg-white/5 px-3 py-2 backdrop-blur-xs"
                          >
                            <p className="font-mono text-sm font-extrabold text-emerald-300">{m.val}</p>
                            <p className="text-[11px] text-slate-300">{m.lbl}</p>
                          </div>
                        ))}
                      </div>

                      <div className="flex flex-wrap gap-3 pt-1">
                        <button
                          onClick={() => switchTab('batches')}
                          className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-extrabold text-white shadow-lg shadow-emerald-500/30 transition hover:-translate-y-0.5 hover:bg-emerald-400"
                        >
                          <QrCode className="h-4 w-4" />
                          Audit Batch &amp; Label QR
                          <ArrowRight className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => {
                            handleQuickFillReport();
                            switchTab('report');
                          }}
                          className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-4 py-2.5 text-sm font-bold text-white ring-1 ring-white/25 backdrop-blur-xs transition hover:bg-white/20"
                        >
                          <MessageSquareWarning className="h-4 w-4 text-amber-300" />
                          Simulasi Laporan Sekolah
                        </button>
                      </div>
                    </div>

                    <div className="lg:col-span-5">
                      <div className="relative">
                        <div className="animate-float overflow-hidden rounded-2xl border border-white/15 bg-white/5 p-2 shadow-2xl">
                          <img
                            src="/images/hero-dashboard.jpg"
                            alt="Ilustrasi Inspeksi Keamanan Pangan & QR SPPG"
                            className="h-52 w-full rounded-xl object-cover sm:h-64"
                          />
                        </div>
                        <div className="mt-3 flex items-center justify-between rounded-xl border border-white/15 bg-slate-900/90 px-3.5 py-2.5 text-xs backdrop-blur-md">
                          <div className="flex items-center gap-2">
                            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                            <span className="font-semibold text-slate-100">
                              Integritas Rantai Hash Terverifikasi
                            </span>
                          </div>
                          <span className="rounded bg-emerald-500/20 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-300">
                            SOP ≥ 60°C
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                </section>

                {/* 5 Executive KPI Cards */}
                <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
                  {[
                    {
                      label: 'SPPG Terpantau',
                      val: overview.total_sppg,
                      sub: 'Dapur operasional aktif',
                      tag: 'Multi-Wilayah',
                      accent: 'border-t-slate-700',
                      color: 'text-slate-900',
                      bg: 'bg-slate-100 text-slate-700',
                      icon: MapPin,
                    },
                    {
                      label: 'Total Batch QR',
                      val: overview.total_batches,
                      sub: '100% berstempel SHA-256',
                      tag: 'Terlacak Penuh',
                      accent: 'border-t-emerald-600',
                      color: 'text-emerald-700',
                      bg: 'bg-emerald-100 text-emerald-700',
                      icon: QrCode,
                    },
                    {
                      label: 'Batch Berisiko',
                      val: overview.flagged_batches,
                      sub: 'Melanggar batas suhu/waktu',
                      tag: overview.flagged_batches > 0 ? 'Perlu Evaluasi' : 'Nihil Risiko',
                      accent: 'border-t-red-600',
                      color: 'text-red-600',
                      bg: 'bg-red-100 text-red-700',
                      icon: AlertTriangle,
                    },
                    {
                      label: 'Alert Aktif',
                      val: overview.open_alerts,
                      sub: 'Notifikasi pengawas & dapur',
                      tag: 'Real-Time',
                      accent: 'border-t-amber-500',
                      color: 'text-amber-600',
                      bg: 'bg-amber-100 text-amber-700',
                      icon: Activity,
                    },
                    {
                      label: 'Laporan Sekolah',
                      val: overview.total_reports,
                      sub: 'Kontak terenkripsi UU PDP',
                      tag: 'Jendela 24 Jam',
                      accent: 'border-t-sky-600',
                      color: 'text-sky-700',
                      bg: 'bg-sky-100 text-sky-700',
                      icon: MessageSquareWarning,
                    },
                  ].map((card) => {
                    const Icon = card.icon;
                    return (
                      <div
                        key={card.label}
                        className={`group rounded-2xl border border-slate-200/90 border-t-4 ${card.accent} bg-white p-4 shadow-2xs transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className={`inline-flex rounded-xl p-2 ${card.bg}`}>
                            <Icon className="h-4 w-4" />
                          </span>
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                            {card.tag}
                          </span>
                        </div>
                        <p className={`mt-3 text-3xl font-extrabold tracking-tight ${card.color}`}>
                          {card.val}
                        </p>
                        <p className="mt-0.5 text-xs font-bold text-slate-800">{card.label}</p>
                        <p className="mt-0.5 text-[11px] text-slate-500">{card.sub}</p>
                      </div>
                    );
                  })}
                </div>

                {/* Analytics Row: SPPG Compliance Gauges + Interactive Temperature Curve */}
                <div className="grid gap-6 lg:grid-cols-12">
                  {/* SPPG Compliance Gauges */}
                  <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs lg:col-span-6">
                    <div className="mb-4 flex items-center justify-between">
                      <div>
                        <h2 className="text-base font-extrabold text-slate-900">
                          Indeks Kepatuhan SOP per Dapur SPPG
                        </h2>
                        <p className="text-xs text-slate-500">
                          Persentase batch yang memenuhi standar suhu &amp; batas waktu saji
                        </p>
                      </div>
                      <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-800 ring-1 ring-emerald-200">
                        {overview.sppg_summary.length} Unit SPPG
                      </span>
                    </div>

                    <div className="space-y-3">
                      {overview.sppg_summary.map((s) => {
                        const sppgBatch = batches.find((b) => b.sppg_id === s.id);
                        return (
                          <div
                            key={s.id}
                            className={`flex items-center justify-between gap-4 rounded-xl border p-3.5 transition ${
                              s.open_alerts > 0
                                ? 'border-red-200/80 bg-red-50/30 hover:bg-red-50/60'
                                : 'border-slate-200/80 bg-slate-50/60 hover:border-emerald-300 hover:bg-white'
                            }`}
                          >
                            <div className="flex items-center gap-3.5">
                              <ComplianceGauge pct={s.compliance_pct} size={70} />
                              <div>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-mono text-[11px] font-bold text-slate-500">
                                    {s.code}
                                  </span>
                                  {s.open_alerts > 0 ? (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-extrabold text-red-700">
                                      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-600" />
                                      {s.open_alerts} Alert Aktif
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                                      Patuh SOP
                                    </span>
                                  )}
                                </div>
                                <p className="mt-0.5 text-sm font-extrabold text-slate-900">{s.name}</p>
                                <p className="text-xs text-slate-500">
                                  {s.regency} · <strong>{s.total_batches}</strong> batch ·{' '}
                                  <strong>{s.total_reports}</strong> laporan sekolah
                                </p>
                              </div>
                            </div>
                            <button
                              onClick={() => {
                                if (sppgBatch) setSelectedBatchId(sppgBatch.id);
                                switchTab('batches');
                              }}
                              className="shrink-0 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 shadow-2xs transition hover:border-emerald-500 hover:text-emerald-700"
                            >
                              Audit Batch →
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </section>

                  {/* Interactive Temperature Curve Card */}
                  <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs lg:col-span-6">
                    <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h2 className="text-base font-extrabold text-slate-900">
                          Telemetry Suhu Rantai Distribusi
                        </h2>
                        <p className="text-xs text-slate-500">
                          {featuredTempBatch?.menu_name || 'Pilih batch untuk melihat profil suhu'} ·{' '}
                          <span className="font-semibold text-slate-700">
                            {featuredTempBatch?.sppg_name}
                          </span>
                        </p>
                      </div>
                      {featuredTempBatch?.risk_flag ? (
                        <span className="rounded-full bg-red-100 px-2.5 py-1 text-[11px] font-extrabold text-red-700">
                          Pelanggaran Suhu / Waktu
                        </span>
                      ) : (
                        <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] font-extrabold text-emerald-800">
                          Memenuhi Standar SOP
                        </span>
                      )}
                    </div>

                    {/* Quick Batch Switcher Pills */}
                    {batches.length > 1 && (
                      <div className="mb-3 flex flex-wrap gap-1.5">
                        {batches
                          .filter((b) => b.events.length > 0)
                          .slice(0, 4)
                          .map((b) => {
                            const active = featuredTempBatch?.id === b.id;
                            return (
                              <button
                                key={b.id}
                                type="button"
                                onClick={() => setChartBatchId(b.id)}
                                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 font-mono text-[11px] font-bold transition ${
                                  active
                                    ? 'border-slate-900 bg-slate-900 text-white'
                                    : b.risk_flag
                                    ? 'border-red-200 bg-red-50/70 text-red-700 hover:bg-red-100'
                                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                                }`}
                              >
                                {b.qr_code}
                                {b.holding_type === 'cold' ? ' (Dingin)' : b.risk_flag ? ' (!)' : ''}
                              </button>
                            );
                          })}
                      </div>
                    )}

                    {featuredTempBatch ? (
                      <TemperatureChainChart
                        events={featuredTempBatch.events}
                        holdingType={featuredTempBatch.holding_type}
                      />
                    ) : null}
                  </section>
                </div>

                {/* Visual Workflow Infographic */}
                <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-base font-extrabold text-slate-900">
                        Arsitektur Pengawasan 4 Titik Kendali Kritis (HACCP-Lite)
                      </h2>
                      <p className="text-xs text-slate-500">
                        Dirancang praktis untuk petugas dapur SPPG tanpa menghambat kecepatan produksi harian
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-800 ring-1 ring-emerald-200">
                      <Lock className="h-3.5 w-3.5" /> Rantai Hash SHA-256 Tanpa Blockchain
                    </span>
                  </div>
                  <div className="grid items-center gap-6 lg:grid-cols-12">
                    <div className="lg:col-span-6">
                      <img
                        src="/images/alur-safetrace.jpg"
                        alt="Infografik Alur 4 Tahap MBG SafeTrace"
                        className="h-56 w-full rounded-xl object-contain"
                      />
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2 lg:col-span-6">
                      {[
                        {
                          step: '01',
                          title: 'Masak & QC Dapur (COOKED)',
                          desc: 'Cetak QR per batch, ukur suhu inti masakan (≥ 60°C), dan lampirkan foto termometer.',
                        },
                        {
                          step: '02',
                          title: 'Kemas & Kirim (DISPATCHED)',
                          desc: 'Segel ompreng terpasang QR; kurir memindai keberangkatan & arloji batas saji berjalan.',
                        },
                        {
                          step: '03',
                          title: 'Verifikasi Sekolah (SERVED)',
                          desc: 'Pihak sekolah memindai QR saat tiba & disajikan untuk memastikan makanan masih layak.',
                        },
                        {
                          step: '04',
                          title: 'Deteksi Dini Klaster 24 Jam',
                          desc: 'Laporan gejala dari sekolah otomatis dikelompokkan per SPPG untuk mencegah kasus meluas.',
                        },
                      ].map((item) => (
                        <div
                          key={item.step}
                          className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 transition hover:border-emerald-300 hover:bg-emerald-50/30"
                        >
                          <span className="font-mono text-[11px] font-extrabold text-emerald-600">
                            TITIK KENDALI {item.step}
                          </span>
                          <h3 className="mt-1 text-xs font-extrabold text-slate-900">{item.title}</h3>
                          <p className="mt-1 text-xs leading-relaxed text-slate-600">{item.desc}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                </section>

                {/* Active Alerts Management */}
                <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                    <h2 className="flex items-center gap-2 text-base font-extrabold text-slate-900">
                      <AlertTriangle className="h-5 w-5 text-amber-500" />
                      Pusat Tindak Lanjut Alert &amp; Klaster Keluhan
                    </h2>
                    <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-600">
                      {alerts.length} Riwayat Alert
                    </span>
                  </div>
                  {alerts.length === 0 ? (
                    <p className="text-sm text-slate-500">Seluruh batch beroperasi normal tanpa pelanggaran.</p>
                  ) : (
                    <div className="space-y-3">
                      {alerts.map((a) => (
                        <div
                          key={a.id}
                          className={`flex flex-col justify-between gap-3 rounded-xl border p-4 transition sm:flex-row sm:items-center ${
                            a.status === 'open'
                              ? 'border-red-200/80 bg-red-50/30'
                              : 'border-slate-200 bg-slate-50/70'
                          }`}
                        >
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              {a.status === 'open' && (
                                <span className="relative flex h-2.5 w-2.5">
                                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-400 opacity-75" />
                                  <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-red-600" />
                                </span>
                              )}
                              <SeverityBadge severity={a.severity} />
                              <span className="rounded-md bg-slate-200/80 px-2 py-0.5 text-[11px] font-bold text-slate-700">
                                {a.kind === 'report_cluster' ? 'Klaster Laporan Sekolah' : 'Pelanggaran SOP Batch'}
                              </span>
                              <span className="text-xs font-bold text-slate-800">
                                {a.sppg_name || 'Unit SPPG'}
                              </span>
                            </div>
                            <p className="text-sm font-extrabold text-slate-900">{a.title}</p>
                            <p className="text-xs text-slate-500">
                              Status:{' '}
                              <strong className="text-slate-700">
                                {ALERT_STATUS_LABELS[a.status] || a.status}
                              </strong>{' '}
                              · {new Date(a.created_at).toLocaleString('id-ID')}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            {a.batch_id && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedBatchId(a.batch_id!);
                                  switchTab('batches');
                                }}
                                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-emerald-700 hover:border-emerald-500 hover:bg-emerald-50"
                              >
                                Buka Batch →
                              </button>
                            )}
                            {[
                              { key: 'acknowledged', label: 'Terima' },
                              { key: 'investigating', label: 'Investigasi' },
                              { key: 'resolved', label: 'Selesaikan' },
                            ].map((act) => (
                              <button
                                key={act.key}
                                disabled={a.status === act.key}
                                onClick={() => handleAlertStatus(a.id, act.key)}
                                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 transition hover:border-slate-900 hover:bg-slate-900 hover:text-white disabled:opacity-40"
                              >
                                {act.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            )}

            {/* TAB 2: BATCH TRACKER & PRINTABLE QR LABEL */}
            {tab === 'batches' && (
              <div className="animate-fade-up grid gap-6 lg:grid-cols-12">
                {/* Left column */}
                <div className="space-y-6 lg:col-span-5">
                  <button
                    type="button"
                    onClick={() => setShowQrScanner(true)}
                    className="flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-emerald-500/70 bg-emerald-50/80 px-4 py-3.5 text-sm font-extrabold text-emerald-900 shadow-2xs transition hover:bg-emerald-100"
                  >
                    <Camera className="h-5 w-5 text-emerald-600" />
                    Scan QR Ompreng via Kamera / Pilih Cepat
                  </button>

                  <form
                    onSubmit={handleCreateBatch}
                    className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs"
                  >
                    <h2 className="flex items-center gap-2 text-base font-extrabold text-slate-900">
                      <Plus className="h-4 w-4 text-emerald-600" />
                      Registrasi Batch Produksi Baru
                    </h2>
                    <div>
                      <label className="block text-xs font-bold text-slate-600">Dapur SPPG</label>
                      <select
                        value={newBatchSppg}
                        onChange={(e) => setNewBatchSppg(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-medium"
                      >
                        {sppgs.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name} ({s.code})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-600">Menu &amp; Kategori Risiko</label>
                      <select
                        value={newBatchMenu}
                        onChange={(e) => setNewBatchMenu(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-medium"
                      >
                        {menus.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name} (Risiko {m.risk_level} · {m.holding_type.toUpperCase()})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-bold text-slate-600">Jumlah Porsi</label>
                        <input
                          type="number"
                          min={1}
                          value={newBatchPortions}
                          onChange={(e) => setNewBatchPortions(Number(e.target.value))}
                          className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-600">Kloter / Catatan</label>
                        <input
                          type="text"
                          placeholder="mis. Kloter Pagi SD"
                          value={newBatchNote}
                          onChange={(e) => setNewBatchNote(e.target.value)}
                          className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                        />
                      </div>
                    </div>
                    <button
                      type="submit"
                      className="w-full rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-extrabold text-white shadow-sm transition hover:bg-emerald-700"
                    >
                      Terbitkan Batch &amp; Stiker QR
                    </button>
                  </form>

                  <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
                    <div className="mb-3 flex items-center justify-between">
                      <h3 className="text-sm font-extrabold text-slate-900">
                        Daftar Batch Produksi ({batches.length})
                      </h3>
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-bold text-slate-600">
                        Pilih untuk Audit
                      </span>
                    </div>
                    <div className="space-y-2">
                      {batches.map((b) => {
                        const statusInfo = b.risk_flag
                          ? BATCH_STATUS_META.flagged
                          : BATCH_STATUS_META[b.status] || BATCH_STATUS_META.open;
                        return (
                          <button
                            key={b.id}
                            onClick={() => setSelectedBatchId(b.id)}
                            className={`w-full rounded-xl border p-3.5 text-left transition-all ${
                              selectedBatch?.id === b.id
                                ? 'border-emerald-600 bg-emerald-50/70 ring-2 ring-emerald-500/15'
                                : 'border-slate-200 hover:bg-slate-50'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono text-xs font-extrabold text-slate-900">
                                {b.qr_code}
                              </span>
                              <span
                                className={`rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold ${statusInfo.cls}`}
                              >
                                {statusInfo.label}
                              </span>
                            </div>
                            <p className="mt-1 text-sm font-bold text-slate-900">
                              {b.menu_name || b.menu_note || 'Menu MBG'}
                            </p>
                            <p className="mt-0.5 text-xs text-slate-500">
                              {b.sppg_name} · <strong>{b.portions}</strong> porsi · {b.events.length} titik kendali
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Right column */}
                <div className="space-y-6 lg:col-span-7">
                  {selectedBatch ? (
                    <>
                      {/* Printable Physical QR Label Card */}
                      <div
                        id="printable-qr-card"
                        className="flex flex-col justify-between gap-5 rounded-2xl border-2 border-slate-200 bg-white p-5 shadow-2xs sm:flex-row sm:items-center"
                      >
                        <div className="space-y-2.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-lg bg-slate-900 px-2.5 py-1 font-mono text-xs font-extrabold text-white">
                              {selectedBatch.qr_code}
                            </span>
                            {selectedBatch.chain_valid && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
                                <CheckCircle2 className="h-3.5 w-3.5" /> SHA-256 Valid
                              </span>
                            )}
                            <span
                              className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${
                                (selectedBatch.risk_flag
                                  ? BATCH_STATUS_META.flagged
                                  : BATCH_STATUS_META[selectedBatch.status] || BATCH_STATUS_META.open
                                ).cls
                              }`}
                            >
                              {
                                (selectedBatch.risk_flag
                                  ? BATCH_STATUS_META.flagged
                                  : BATCH_STATUS_META[selectedBatch.status] || BATCH_STATUS_META.open
                                ).label
                              }
                            </span>
                          </div>

                          <h2 className="text-xl font-extrabold leading-snug text-slate-900">
                            {selectedBatch.menu_name || selectedBatch.menu_note}
                          </h2>

                          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
                            <span>
                              Dapur: <strong className="text-slate-900">{selectedBatch.sppg_name}</strong>
                            </span>
                            <span>
                              Kuantitas: <strong className="text-slate-900">{selectedBatch.portions} Porsi</strong>
                            </span>
                            <span>
                              Rantai Suhu:{' '}
                              <strong className="uppercase text-slate-900">
                                {selectedBatch.holding_type === 'cold' ? 'Dingin (≤ 5°C)' : 'Panas (≥ 60°C)'}
                              </strong>
                            </span>
                          </div>

                          <div className="pt-1">
                            <button
                              type="button"
                              onClick={() => window.print()}
                              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 transition hover:border-slate-900 hover:bg-slate-900 hover:text-white"
                            >
                              <Printer className="h-3.5 w-3.5" />
                              Cetak Stiker Label QR
                            </button>
                          </div>
                        </div>

                        <div className="flex shrink-0 flex-col items-center rounded-2xl border border-slate-200 bg-slate-50 p-3">
                          <span className="mb-1 font-mono text-[9px] font-bold uppercase tracking-wider text-slate-500">
                            LABEL OMPRENG MBG
                          </span>
                          <div className="rounded-xl border border-slate-200 bg-white p-1.5 shadow-2xs">
                            <img
                              src={`/v1/batches/${selectedBatch.id}/qr.png`}
                              alt={`QR ${selectedBatch.qr_code}`}
                              className="h-28 w-28"
                            />
                          </div>
                          <span className="mt-1.5 font-mono text-[10px] font-bold text-slate-700">
                            {selectedBatch.production_date}
                          </span>
                        </div>
                      </div>

                      {/* Temperature Chart */}
                      <TemperatureChainChart
                        events={selectedBatch.events}
                        holdingType={selectedBatch.holding_type}
                      />

                      {/* Add Event Form */}
                      <form
                        onSubmit={handleAddEvent}
                        className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs"
                      >
                        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                          <h3 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
                            <Thermometer className="h-4 w-4 text-emerald-600" />
                            Catat Titik Kendali &amp; Suhu Baru (Append-Only)
                          </h3>
                          <button
                            type="button"
                            onClick={handleQuickFillNextEvent}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-800 ring-1 ring-emerald-200 hover:bg-emerald-100"
                          >
                            <Sparkles className="h-3 w-3" />
                            Isi Contoh Tahap Berikutnya
                          </button>
                        </div>

                        <div className="grid gap-3 sm:grid-cols-3">
                          <div>
                            <label className="block text-xs font-bold text-slate-600">Tahap Kendali</label>
                            <select
                              value={evType}
                              onChange={(e) => setEvType(e.target.value)}
                              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-medium"
                            >
                              {['COOKED', 'PACKED', 'DISPATCHED', 'RECEIVED', 'SERVED', 'NOTE'].map((t) => (
                                <option key={t} value={t}>
                                  {t}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-xs font-bold text-slate-600">Suhu Terukur (°C)</label>
                            <input
                              type="number"
                              step="0.1"
                              placeholder="mis. 68.5"
                              value={evTemp}
                              onChange={(e) => setEvTemp(e.target.value)}
                              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-bold text-slate-600">Catatan Petugas</label>
                            <input
                              type="text"
                              placeholder="Keterangan inspeksi"
                              value={evNote}
                              onChange={(e) => setEvNote(e.target.value)}
                              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                            />
                          </div>
                        </div>

                        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                          <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:border-emerald-500">
                            <Camera className="h-4 w-4 text-emerald-600" />
                            <span>
                              {evPhotoFile
                                ? `${evPhotoFile.name} (Auto-kompres)`
                                : 'Lampirkan foto termometer / segel wadah'}
                            </span>
                            <input
                              type="file"
                              accept="image/*"
                              capture="environment"
                              onChange={(e) => setEvPhotoFile(e.target.files?.[0] || null)}
                              className="hidden"
                            />
                          </label>
                          <button
                            type="submit"
                            className="rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-extrabold text-white shadow-sm transition hover:bg-slate-800"
                          >
                            Kunci ke Rantai Hash
                          </button>
                        </div>
                      </form>

                      {/* Color-Coded SHA-256 Audit Timeline */}
                      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
                        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <h3 className="text-sm font-extrabold text-slate-900">
                              Jejak Audit Kronologis &amp; Rantai Hash SHA-256
                            </h3>
                            <p className="text-xs text-slate-500">
                              Data bersifat <em>append-only</em>; perubahan satu angka akan memutus validitas hash berikutnya
                            </p>
                          </div>
                          <span className="rounded-full bg-slate-100 px-2.5 py-1 font-mono text-[11px] font-bold text-slate-700">
                            {selectedBatch.events.length} Blok Event
                          </span>
                        </div>

                        {selectedBatch.events.length === 0 ? (
                          <p className="text-sm text-slate-500">Belum ada event tercatat untuk batch ini.</p>
                        ) : (
                          <ol className="space-y-3.5 border-l-2 border-slate-200 pl-5">
                            {selectedBatch.events.map((ev, idx) => {
                              const isCold = selectedBatch.holding_type === 'cold';
                              const threshold = isCold ? 5 : 60;
                              const hasTemp = ev.temperature_c !== null && ev.temperature_c !== undefined;
                              const tempVal = hasTemp ? Number(ev.temperature_c) : null;
                              const tempViolated =
                                tempVal !== null && (isCold ? tempVal > threshold : tempVal < threshold);
                              const stageMeta = EVENT_STAGE_META[ev.event_type] || {
                                label: ev.event_type,
                                desc: '',
                              };

                              return (
                                <li
                                  key={ev.id}
                                  className={`relative rounded-xl border p-3.5 transition ${
                                    tempViolated
                                      ? 'border-red-200 bg-red-50/40'
                                      : 'border-slate-200/80 bg-slate-50/60'
                                  }`}
                                >
                                  <span
                                    className={`absolute -left-[27px] top-4 flex h-4 w-4 items-center justify-center rounded-full ring-4 ring-white ${
                                      tempViolated ? 'bg-red-600' : 'bg-emerald-600'
                                    }`}
                                  >
                                    <span className="h-1.5 w-1.5 rounded-full bg-white" />
                                  </span>

                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex items-center gap-2">
                                      <span className="rounded bg-slate-200/80 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-700">
                                        #{idx + 1}
                                      </span>
                                      <span className="text-sm font-extrabold text-slate-900">
                                        {stageMeta.label}
                                      </span>
                                    </div>
                                    <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
                                      <Clock className="h-3 w-3" />
                                      {new Date(ev.server_time).toLocaleString('id-ID')}
                                    </span>
                                  </div>

                                  <div className="mt-2 flex flex-wrap items-center gap-2.5 text-xs">
                                    {tempVal !== null && (
                                      <span
                                        className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-mono font-bold ${
                                          tempViolated
                                            ? 'bg-red-100 text-red-800 ring-1 ring-red-200'
                                            : 'bg-emerald-100 text-emerald-800 ring-1 ring-emerald-200'
                                        }`}
                                      >
                                        <Thermometer className="h-3.5 w-3.5" />
                                        {tempVal.toFixed(1)}°C {tempViolated ? '(Di Bawah SOP)' : '(Aman)'}
                                      </span>
                                    )}

                                    {ev.photo_key && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setPreviewPhoto({
                                            url: resolvePhotoUrl(ev.photo_key!),
                                            title: `Bukti QC — ${stageMeta.label} (${selectedBatch.qr_code})`,
                                            hash: ev.hash,
                                            temp: tempVal,
                                          })
                                        }
                                        className="inline-flex items-center gap-1.5 rounded-md border border-emerald-200 bg-white px-2.5 py-0.5 font-semibold text-emerald-800 shadow-2xs transition hover:bg-emerald-50"
                                      >
                                        <Eye className="h-3.5 w-3.5 text-emerald-600" />
                                        Lihat Foto Bukti QC
                                      </button>
                                    )}

                                    {ev.note && <span className="text-slate-600">“{ev.note}”</span>}
                                  </div>

                                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 pt-1.5 font-mono text-[10px] text-slate-400">
                                    <span>Hash: {ev.hash.slice(0, 32)}...</span>
                                    <span>Prev: {ev.prev_hash ? `${ev.prev_hash.slice(0, 14)}...` : 'GENESIS'}</span>
                                  </div>
                                </li>
                              );
                            })}
                          </ol>
                        )}
                      </div>
                    </>
                  ) : (
                    <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
                      Pilih batch di sebelah kiri untuk melihat stiker QR dan jejak audit.
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 3: PUBLIC REPORT FORM (STICKY SIDEBAR + 1-CLICK DEMO FILL) */}
            {tab === 'report' && (
              <div className="animate-fade-up grid items-start gap-6 lg:grid-cols-12">
                {/* Sticky Left Visual & Privacy Info */}
                <div className="space-y-4 lg:sticky lg:top-24 lg:col-span-5">
                  <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
                    <img
                      src="/images/report-illustration.jpg"
                      alt="Ilustrasi Pelaporan Cepat Sekolah & Orang Tua"
                      className="h-56 w-full rounded-xl object-cover"
                    />
                    <div className="mt-4 space-y-2">
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                        Tanpa Login · Deteksi Klaster 24 Jam
                      </span>
                      <h3 className="text-base font-extrabold text-slate-900">
                        Kanal Peringatan Dini dari Sekolah ke Pengawas
                      </h3>
                      <p className="text-xs leading-relaxed text-slate-600">
                        Guru UKS, kepala sekolah, maupun orang tua dapat melaporkan kejanggalan aroma/rasa atau gejala siswa dalam hitungan detik. Bila muncul <strong>≥ 3 laporan</strong> pada SPPG yang sama dalam 24 jam, sistem otomatis menerbitkan <strong>Alert Klaster Kritis</strong> dan menautkan batch hari tersebut.
                      </p>
                    </div>
                  </div>

                  <div className="rounded-2xl border border-emerald-200 bg-emerald-50/80 p-4 text-xs text-emerald-950">
                    <div className="flex items-center gap-2 font-extrabold">
                      <Lock className="h-4 w-4 text-emerald-700" />
                      Arsitektur Privasi (UU PDP No. 27 Tahun 2022)
                    </div>
                    <ul className="mt-2 space-y-1 text-emerald-900/85">
                      <li className="flex items-center gap-1.5">
                        <Check className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
                        Tidak mengumpulkan atau menyimpan nama siswa/anak.
                      </li>
                      <li className="flex items-center gap-1.5">
                        <Check className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
                        Kontak pelapor dienkripsi (Fernet) di tabel terpisah.
                      </li>
                      <li className="flex items-center gap-1.5">
                        <Check className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
                        Akses dekripsi khusus pengawas tercatat di log audit.
                      </li>
                    </ul>
                  </div>
                </div>

                {/* Right Form */}
                <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs lg:col-span-7">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-lg font-extrabold text-slate-900">
                        Form Pelaporan Keamanan Pangan Sekolah
                      </h2>
                      <p className="mt-0.5 text-xs text-slate-500">
                        Kirim laporan pada SPPG yang sama hingga 3 kali untuk mendemonstrasikan Alert Klaster otomatis.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleQuickFillReport}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-50 px-3 py-1.5 text-xs font-extrabold text-emerald-800 ring-1 ring-emerald-200 transition hover:bg-emerald-100"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      Isi Contoh Cepat
                    </button>
                  </div>

                  <form onSubmit={handleSubmitReport} className="mt-5 space-y-4">
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <label className="block text-xs font-bold text-slate-700">Dapur SPPG Penyedia</label>
                        <select
                          value={repSppg}
                          onChange={(e) => {
                            setRepSppg(e.target.value);
                            setRepSchool('');
                          }}
                          className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-medium"
                        >
                          {sppgs.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-700">Lokasi Sekolah</label>
                        <select
                          value={repSchool}
                          onChange={(e) => setRepSchool(e.target.value)}
                          className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-medium"
                        >
                          <option value="">-- Pilih Sekolah Penerima --</option>
                          {schools
                            .filter((sc) => !repSppg || sc.sppg_id === repSppg)
                            .map((sc) => (
                              <option key={sc.id} value={sc.id}>
                                {sc.name}
                              </option>
                            ))}
                        </select>
                      </div>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <label className="block text-xs font-bold text-slate-700">Menu Makanan Terkait</label>
                        <input
                          type="text"
                          placeholder="mis. Nasi rendang telur + sayur lodeh"
                          value={repMenu}
                          onChange={(e) => setRepMenu(e.target.value)}
                          className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-700">
                          Perkiraan Porsi / Siswa Terdampak
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={repAffected}
                          onChange={(e) => setRepAffected(Number(e.target.value))}
                          className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700">
                        Indikasi Fisik Makanan / Gejala yang Dialami
                      </label>
                      <div className="mt-2 grid grid-cols-2 gap-2">
                        {SYMPTOM_OPTIONS.map((sym) => {
                          const checked = repSymptoms.includes(sym);
                          return (
                            <label
                              key={sym}
                              className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2.5 text-xs transition ${
                                checked
                                  ? 'border-emerald-600 bg-emerald-50 font-bold text-emerald-900'
                                  : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  setRepSymptoms((prev) =>
                                    checked ? prev.filter((x) => x !== sym) : [...prev, sym]
                                  )
                                }
                              />
                              {sym}
                            </label>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700">Kronologi Singkat</label>
                      <textarea
                        rows={3}
                        placeholder="Jelaskan temuan di sekolah (mohon tidak mencantumkan nama lengkap anak)"
                        value={repText}
                        onChange={(e) => setRepText(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700">
                        Foto Makanan / Ompreng (Opsional · Auto-Kompres)
                      </label>
                      <label className="mt-1 inline-flex w-full cursor-pointer items-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3.5 py-2.5 text-xs font-semibold text-slate-700 transition hover:border-emerald-500">
                        <Camera className="h-4 w-4 text-emerald-600" />
                        <span>{repFile ? repFile.name : 'Pilih atau ambil foto bukti kondisi makanan'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => setRepFile(e.target.files?.[0] || null)}
                          className="hidden"
                        />
                      </label>
                    </div>

                    <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                      <label className="block text-xs font-bold text-slate-700">
                        Kontak Verifikasi Pelapor (Opsional — Terenkripsi Fernet)
                      </label>
                      <input
                        type="text"
                        placeholder="No. WhatsApp guru/pelapor untuk tindak lanjut pengawas"
                        value={repContact}
                        onChange={(e) => setRepContact(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                      />
                      <label className="flex items-center gap-2 text-xs text-slate-600">
                        <input
                          type="checkbox"
                          checked={repConsent}
                          onChange={(e) => setRepConsent(e.target.checked)}
                        />
                        Saya menyetujui nomor kontak disimpan terenkripsi khusus untuk verifikasi resmi Dinkes/KPPG.
                      </label>
                    </div>

                    <button
                      type="submit"
                      className="w-full rounded-xl bg-slate-900 px-4 py-3 text-sm font-extrabold text-white shadow-md transition hover:bg-emerald-700"
                    >
                      Kirim Laporan ke Sistem Deteksi Dini
                    </button>
                  </form>
                </div>
              </div>
            )}

            {/* TAB 4: EXECUTIVE RULE ENGINE & HARDWARE-LIGHT DEPLOYMENT READINESS */}
            {tab === 'rules' && (
              <div className="animate-fade-up space-y-6">
                {/* Hardware-Light Readiness Showcase for SPPG Presentations */}
                <section className="rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-950 via-slate-900 to-teal-950 p-6 text-white shadow-lg">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <span className="rounded-full bg-emerald-400/20 px-3 py-0.5 text-[11px] font-bold text-emerald-300 ring-1 ring-emerald-400/30">
                        Skema Implementasi Efisien
                      </span>
                      <h2 className="mt-2 text-xl font-extrabold">
                        Siap Diterapkan di Dapur SPPG Tanpa Beli Perangkat IoT Mahal
                      </h2>
                      <p className="mt-1 text-xs text-slate-300">
                        Memanfaatkan peralatan standar yang sudah ada di dapur sehingga SPPG dapat mulai dalam 1 hari.
                      </p>
                    </div>
                  </div>

                  <div className="mt-5 grid gap-4 md:grid-cols-3">
                    {[
                      {
                        icon: Smartphone,
                        title: '1. Smartphone Petugas & Sekolah',
                        cost: 'Rp0 (Perangkat Eksisting)',
                        desc: 'Berjalan langsung di browser HP (HTTPS) untuk buat batch, foto bukti, dan scan QR tanpa instal aplikasi berat.',
                      },
                      {
                        icon: Thermometer,
                        title: '2. Termometer Pangan Digital',
                        cost: 'Standar SOP Dapur (~Rp100rb)',
                        desc: 'Petugas mengukur suhu inti masakan & memotret layar termometer sebagai bukti kepatuhan objektif.',
                      },
                      {
                        icon: FileText,
                        title: '3. Stiker QR Batch Harian',
                        cost: 'Kertas Biasa / Thermal Opsional',
                        desc: 'Cukup beberapa lembar QR per hari untuk ditempel di wadah distribusi besar/tanda terima sekolah.',
                      },
                    ].map((eq) => {
                      const Icon = eq.icon;
                      return (
                        <div
                          key={eq.title}
                          className="rounded-xl border border-white/10 bg-white/5 p-4 backdrop-blur-xs"
                        >
                          <div className="flex items-center justify-between">
                            <span className="inline-flex rounded-lg bg-emerald-500/20 p-2 text-emerald-300">
                              <Icon className="h-4 w-4" />
                            </span>
                            <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[10px] font-bold text-emerald-200">
                              {eq.cost}
                            </span>
                          </div>
                          <h3 className="mt-3 text-sm font-extrabold text-white">{eq.title}</h3>
                          <p className="mt-1 text-xs leading-relaxed text-slate-300">{eq.desc}</p>
                        </div>
                      );
                    })}
                  </div>
                </section>

                {/* Executive SOP Rule Cards */}
                <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
                  <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-base font-extrabold text-slate-900">
                        Parameter SOP &amp; Mesin Aturan Otomatis (Rule Engine)
                      </h2>
                      <p className="text-xs text-slate-500">
                        Ambang batas di bawah merupakan parameter simulasi pra-pilot dan dapat disesuaikan mengikuti pedoman resmi BGN/Kemenkes tanpa <em>deploy</em> ulang.
                      </p>
                    </div>
                    <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-amber-800 ring-1 ring-amber-200">
                      Konfigurasi Dinamis
                    </span>
                  </div>

                  <div className="grid gap-4 md:grid-cols-2">
                    {rules.map((r) => {
                      const paramPills = formatRuleParams(r.code, r.params);
                      return (
                        <div
                          key={r.id}
                          className={`flex flex-col justify-between gap-4 rounded-2xl border p-4 transition ${
                            r.enabled
                              ? 'border-slate-200 bg-slate-50/60 hover:border-emerald-300 hover:bg-white'
                              : 'border-slate-200/70 bg-slate-100/60 opacity-75'
                          }`}
                        >
                          <div>
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <h3 className="text-sm font-extrabold text-slate-900">
                                  {RULE_TITLES[r.code] || r.code}
                                </h3>
                                <span className="font-mono text-[10px] font-semibold text-slate-400">
                                  KODE: {r.code}
                                </span>
                              </div>
                              <SeverityBadge severity={r.severity} />
                            </div>

                            <p className="mt-2 text-xs leading-relaxed text-slate-600">{r.description}</p>

                            <div className="mt-3 flex flex-wrap gap-1.5">
                              {paramPills.map((pill) => (
                                <span
                                  key={pill}
                                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-mono text-[11px] font-bold text-slate-700"
                                >
                                  {pill}
                                </span>
                              ))}
                            </div>
                          </div>

                          <div className="flex items-center justify-between border-t border-slate-200/70 pt-3">
                            <span className="text-xs font-semibold text-slate-500">
                              Status Evaluasi: <strong className="text-slate-800">{r.enabled ? 'Aktif' : 'Nonaktif'}</strong>
                            </span>
                            <button
                              type="button"
                              onClick={() => handleToggleRule(r)}
                              role="switch"
                              aria-checked={r.enabled}
                              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ${
                                r.enabled ? 'bg-emerald-600' : 'bg-slate-300'
                              }`}
                            >
                              <span
                                className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition duration-200 ${
                                  r.enabled ? 'translate-x-5' : 'translate-x-0'
                                }`}
                              />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              </div>
            )}

            {/* Subtle Regulatory Disclaimer Strip */}
            <div className="mt-8 flex items-start gap-2.5 rounded-2xl border border-amber-200/80 bg-amber-50/70 px-4 py-3 text-xs text-amber-950">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <p>
                <strong>Pernyataan Posisi Sistem:</strong> MBG SafeTrace merupakan inisiatif teknologi independen (bukan produk resmi Badan Gizi Nasional). Platform ini berfungsi sebagai <em>alat bantu kepatuhan SOP harian dan peringatan dini</em>, serta tidak menggantikan uji laboratorium mikrobiologi maupun inspeksi resmi BGN/Kemenkes/BPOM.
              </p>
            </div>
          </>
        )}
      </main>

      <footer className="mt-8 border-t border-slate-200 bg-white py-6 text-xs text-slate-500">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-3 px-4 sm:flex-row sm:px-6">
          <div>
            <p className="font-bold text-slate-800">
              MBG SafeTrace — Platform Pelacakan Keamanan Pangan &amp; Deteksi Dini Klaster
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Mode Presentasi Pra-Pilot · Lisensi Terbuka Apache-2.0
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4 font-semibold text-emerald-700">
            <a
              href="https://github.com/angganzcool/mbg-safetrace"
              target="_blank"
              rel="noreferrer"
              className="hover:underline"
            >
              GitHub Repository
            </a>
            <a
              href="https://github.com/angganzcool/mbg-safetrace/blob/main/docs/PILOT_PROPOSAL.md"
              target="_blank"
              rel="noreferrer"
              className="hover:underline"
            >
              Proposal Pilot 30 Hari
            </a>
            <a
              href="https://www.linkedin.com/in/anggan/"
              target="_blank"
              rel="noreferrer"
              className="hover:underline"
            >
              Kontak: Anggan Wicaksono
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
