import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  QrCode,
  ShieldCheck,
  Sliders,
  Thermometer,
  MessageSquareWarning,
  Plus,
  LogIn,
  LogOut,
  UserCheck,
  Database,
  Activity,
  Lock,
  Sparkles,
  ArrowRight,
  MapPin,
  Camera,
} from 'lucide-react';
import { api, getToken, setToken } from './api';
import { QrScannerModal } from './components/QrScannerModal';
import { ComplianceGauge, TemperatureChainChart } from './components/VisualCharts';
import type { AlertItem, Batch, MenuItem, OverviewData, RuleItem, SPPG, School, UserInfo } from './types';

type Tab = 'dashboard' | 'batches' | 'report' | 'rules';

const SYMPTOM_OPTIONS = [
  'Mual / muntah',
  'Sakit perut / kram',
  'Diare',
  'Pusing',
  'Makanan berbau asam / basi',
  'Perubahan warna / tekstur',
];

function SeverityBadge({ severity }: { severity: string }) {
  const cls =
    severity === 'critical'
      ? 'bg-red-100 text-red-800 border-red-200'
      : severity === 'warning'
      ? 'bg-amber-100 text-amber-800 border-amber-200'
      : 'bg-sky-100 text-sky-800 border-sky-200';
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold uppercase ${cls}`}>
      {severity}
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
  const [toast, setToast] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  // Auth state
  const [user, setUser] = useState<UserInfo | null>(null);
  const [showLogin, setShowLogin] = useState(false);
  const [showQrScanner, setShowQrScanner] = useState(false);
  const [loginPhone, setLoginPhone] = useState('081200000000');
  const [loginPassword, setLoginPassword] = useState('admin123');

  // New batch form
  const [newBatchSppg, setNewBatchSppg] = useState('');
  const [newBatchMenu, setNewBatchMenu] = useState('');
  const [newBatchPortions, setNewBatchPortions] = useState(200);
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
  const [repAffected, setRepAffected] = useState(1);
  const [repText, setRepText] = useState('');
  const [repContact, setRepContact] = useState('');
  const [repConsent, setRepConsent] = useState(false);
  const [repFile, setRepFile] = useState<File | null>(null);

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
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
      if (!repSppg && sp.length > 0) setRepSppg(sp[0].id);
      if (!selectedBatchId && ba.length > 0) setSelectedBatchId(ba[0].id);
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

  const selectedBatch = batches.find((b) => b.id === selectedBatchId) || batches[0] || null;
  const featuredTempBatch = batches.find((b) => b.risk_flag && b.events.length > 0) || batches[0] || null;

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await api.login(loginPhone, loginPassword);
      setToken(res.access_token);
      setUser(res.user);
      setShowLogin(false);
      notify(`Masuk sebagai ${res.user.name} (${res.user.role})`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Login gagal');
    }
  };

  const handleLogout = () => {
    setToken(null);
    setUser(null);
    notify('Keluar dari sesi akun');
  };

  const handleQrDetected = async (qrCode: string) => {
    setShowQrScanner(false);
    try {
      const found = await api.getBatchByQr(qrCode);
      setSelectedBatchId(found.id);
      setTab('batches');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      notify(`Batch ${found.qr_code} ditemukan`);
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
      notify(`Batch ${created.qr_code} berhasil dibuat`);
      await refreshAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal membuat batch');
    }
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
      notify(`Event ${evType} dicatat & dievaluasi oleh Rule Engine`);
      await refreshAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menambah event');
    }
  };

  const handleAlertStatus = async (id: string, status: string) => {
    try {
      await api.updateAlertStatus(id, status);
      notify(`Status alert diubah menjadi ${status}`);
      await refreshAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal mengubah status alert');
    }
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
      notify('Laporan berhasil dikirim. Sistem mengevaluasi potensi klaster.');
      await refreshAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal mengirim laporan');
    }
  };

  const handleToggleRule = async (rule: RuleItem) => {
    try {
      await api.updateRule(rule.code, { enabled: !rule.enabled });
      notify(`Aturan ${rule.code} ${!rule.enabled ? 'diaktifkan' : 'dinonaktifkan'}`);
      await refreshAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal memperbarui aturan');
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-emerald-50/40">
      {/* Top Simulation / Dummy Data Notice */}
      <div className="border-b border-indigo-200/80 bg-gradient-to-r from-slate-900 via-indigo-950 to-emerald-950 px-4 py-2 text-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/20 px-2.5 py-0.5 font-semibold text-amber-300 ring-1 ring-amber-400/40">
              <Database className="h-3.5 w-3.5" />
              DATA DUMMY SIMULASI PRA-PILOT
            </span>
            <span className="text-slate-200">
              SPPG, sekolah, &amp; batch awal adalah data simulasi demonstrasi. Semua input baru (QR, suhu, laporan, &amp; alert) tersimpan live ke database.
            </span>
          </div>
          <span className="hidden items-center gap-1.5 text-emerald-300 sm:inline-flex">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
            </span>
            API &amp; Rule Engine Aktif
          </span>
        </div>
      </div>

      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-700 text-white shadow-md shadow-emerald-600/20">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-extrabold tracking-tight text-slate-900">MBG SafeTrace</h1>
                <span className="rounded-md bg-emerald-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-emerald-800">
                  Pra-Pilot MVP
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Pelacakan Keamanan Pangan (QR/Waktu/Suhu) &amp; Deteksi Dini Klaster
              </p>
            </div>
          </div>

          <nav className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'dashboard', label: 'Dashboard Pengawas', icon: ClipboardList },
              { id: 'batches', label: 'Pelacak Batch & QR', icon: QrCode },
              { id: 'report', label: 'Form Laporan Publik', icon: MessageSquareWarning },
              { id: 'rules', label: 'Rule Engine', icon: Sliders },
            ].map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                onClick={() => {
                  setTab(id as Tab);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-semibold transition-all duration-200 ${
                  tab === id
                    ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/25'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="h-4 w-4" />
                {label}
              </button>
            ))}
            {user ? (
              <div className="ml-1 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs">
                <UserCheck className="h-4 w-4 text-emerald-700" />
                <span className="font-bold text-emerald-900">{user.role}</span>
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
                className="ml-1 inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 shadow-xs transition hover:border-emerald-400 hover:bg-emerald-50/50"
              >
                <LogIn className="h-3.5 w-3.5 text-emerald-600" />
                Login Petugas
              </button>
            )}
          </nav>
        </div>
      </header>

      {/* Disclaimer Banner */}
      <div className="border-b border-amber-200/80 bg-amber-50/90 px-4 py-2 text-center text-xs text-amber-900">
        <strong>Catatan Penting:</strong> Proyek independen (bukan produk resmi BGN). Sistem ini adalah <em>alat bantu pencegahan &amp; deteksi dini</em>, bukan pengganti uji laboratorium, inspeksi sanitasi, maupun SOP resmi BGN/Kemenkes/BPOM.
      </div>

      {toast && (
        <div className="animate-fade-up fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-sm font-medium text-white shadow-xl ring-1 ring-white/10">
          <Sparkles className="h-4 w-4 text-emerald-400" />
          {toast}
        </div>
      )}

      {showQrScanner && (
        <QrScannerModal
          onDetected={handleQrDetected}
          onClose={() => setShowQrScanner(false)}
        />
      )}

      {showLogin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="animate-fade-up w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">Login Akun RBAC (Simulasi)</h2>
              <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[10px] font-bold text-indigo-700">
                AKUN DEMO
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Pilih peran simulasi di bawah atau masukkan kredensial uji coba.
            </p>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {[
                { label: 'Admin', phone: '081200000000', pw: 'admin123' },
                { label: 'Pengawas Dinkes', phone: '081200000002', pw: 'demo123' },
                { label: 'Petugas Dapur', phone: '081200000001', pw: 'demo123' },
              ].map((acc) => (
                <button
                  key={acc.phone}
                  type="button"
                  onClick={() => {
                    setLoginPhone(acc.phone);
                    setLoginPassword(acc.pw);
                  }}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-emerald-400 hover:bg-emerald-50"
                >
                  {acc.label}
                </button>
              ))}
            </div>
            <form onSubmit={handleLogin} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700">No. HP</label>
                <input
                  type="text"
                  value={loginPhone}
                  onChange={(e) => setLoginPhone(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Kata Sandi</label>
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
                  className="rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-emerald-700"
                >
                  Masuk
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {loading ? (
          <div className="flex flex-col items-center justify-center gap-3 py-20 text-sm text-slate-500">
            <div className="h-8 w-8 animate-spin rounded-full border-4 border-emerald-200 border-t-emerald-600" />
            Memuat data MBG SafeTrace...
          </div>
        ) : (
          <>
            {/* TAB 1: DASHBOARD */}
            {tab === 'dashboard' && overview && (
              <div className="animate-fade-up space-y-6">
                {/* Visual Hero Showcase */}
                <section className="overflow-hidden rounded-2xl border border-emerald-200/70 bg-gradient-to-br from-slate-900 via-emerald-950 to-teal-900 text-white shadow-xl">
                  <div className="grid items-center gap-6 p-6 lg:grid-cols-12 lg:p-8">
                    <div className="space-y-4 lg:col-span-7">
                      <div className="inline-flex items-center gap-2 rounded-full bg-emerald-500/20 px-3 py-1 text-xs font-semibold text-emerald-200 ring-1 ring-emerald-400/30">
                        <Activity className="h-3.5 w-3.5" />
                        Pemantauan Keamanan Pangan MBG Real-Time (Simulasi)
                      </div>
                      <h2 className="text-2xl font-extrabold leading-tight sm:text-3xl">
                        Cegah Risiko Keracunan Sebelum Makanan Disajikan di Sekolah
                      </h2>
                      <p className="max-w-2xl text-sm text-slate-300">
                        Pantau jejak waktu masak-ke-saji, suhu penyajian, bukti foto termometer, dan deteksi dini lonjakan keluhan per dapur SPPG dalam satu panel terpadu.
                      </p>
                      <div className="flex flex-wrap gap-3 pt-1">
                        <button
                          onClick={() => setTab('batches')}
                          className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-bold text-white shadow-lg shadow-emerald-500/30 transition hover:-translate-y-0.5 hover:bg-emerald-400"
                        >
                          <QrCode className="h-4 w-4" />
                          Buat Batch &amp; Scan QR
                          <ArrowRight className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => setTab('report')}
                          className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-4 py-2.5 text-sm font-semibold text-white ring-1 ring-white/25 backdrop-blur-xs transition hover:bg-white/20"
                        >
                          <MessageSquareWarning className="h-4 w-4 text-amber-300" />
                          Uji Form Laporan Publik
                        </button>
                      </div>
                    </div>
                    <div className="lg:col-span-5">
                      <div className="animate-float overflow-hidden rounded-2xl border border-white/15 bg-white/5 p-2 shadow-2xl">
                        <img
                          src="/images/hero-dashboard.jpg"
                          alt="Ilustrasi Inspeksi Keamanan Pangan & QR SPPG"
                          className="h-52 w-full rounded-xl object-cover sm:h-60"
                        />
                      </div>
                    </div>
                  </div>
                </section>

                {/* KPI Cards */}
                <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
                  {[
                    {
                      label: 'SPPG Terpantau',
                      val: overview.total_sppg,
                      color: 'text-slate-900',
                      bg: 'bg-slate-100 text-slate-700',
                      icon: MapPin,
                    },
                    {
                      label: 'Total Batch',
                      val: overview.total_batches,
                      color: 'text-emerald-700',
                      bg: 'bg-emerald-100 text-emerald-700',
                      icon: QrCode,
                    },
                    {
                      label: 'Batch Berisiko',
                      val: overview.flagged_batches,
                      color: 'text-red-600',
                      bg: 'bg-red-100 text-red-700',
                      icon: AlertTriangle,
                    },
                    {
                      label: 'Alert Terbuka',
                      val: overview.open_alerts,
                      color: 'text-amber-600',
                      bg: 'bg-amber-100 text-amber-700',
                      icon: Activity,
                    },
                    {
                      label: 'Laporan Masuk',
                      val: overview.total_reports,
                      color: 'text-sky-700',
                      bg: 'bg-sky-100 text-sky-700',
                      icon: MessageSquareWarning,
                    },
                  ].map((card) => {
                    const Icon = card.icon;
                    return (
                      <div
                        key={card.label}
                        className="group rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md"
                      >
                        <div className="flex items-center justify-between">
                          <span className={`inline-flex rounded-xl p-2 ${card.bg}`}>
                            <Icon className="h-4 w-4" />
                          </span>
                          <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-600">
                            Simulasi
                          </span>
                        </div>
                        <p className={`mt-3 text-3xl font-extrabold ${card.color}`}>{card.val}</p>
                        <p className="mt-0.5 text-xs font-medium text-slate-500">{card.label}</p>
                      </div>
                    );
                  })}
                </div>

                {/* Visual Analytics Row: SPPG Gauges + Temperature Curve */}
                <div className="grid gap-6 lg:grid-cols-12">
                  {/* SPPG Compliance Gauges */}
                  <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-6">
                    <div className="mb-4 flex items-center justify-between">
                      <div>
                        <h2 className="text-base font-bold text-slate-900">Kepatuhan Dapur SPPG</h2>
                        <p className="text-xs text-slate-500">Data dummy simulasi per wilayah operasional</p>
                      </div>
                      <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600">
                        {overview.sppg_summary.length} Dapur
                      </span>
                    </div>
                    <div className="space-y-3">
                      {overview.sppg_summary.map((s) => (
                        <div
                          key={s.id}
                          className="flex items-center justify-between gap-4 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 transition hover:border-emerald-300 hover:bg-white"
                        >
                          <div className="flex items-center gap-3.5">
                            <ComplianceGauge pct={s.compliance_pct} size={68} />
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="font-mono text-[11px] font-bold text-slate-500">{s.code}</span>
                                {s.open_alerts > 0 && (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-bold text-red-700">
                                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-600" />
                                    {s.open_alerts} Alert
                                  </span>
                                )}
                              </div>
                              <p className="text-sm font-bold text-slate-900">{s.name}</p>
                              <p className="text-xs text-slate-500">
                                {s.regency} · {s.total_batches} batch · {s.total_reports} laporan
                              </p>
                            </div>
                          </div>
                          <button
                            onClick={() => setTab('batches')}
                            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                          >
                            Lihat Batch
                          </button>
                        </div>
                      ))}
                    </div>
                  </section>

                  {/* Featured Temperature Chart */}
                  <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-6">
                    <div className="mb-3 flex items-center justify-between">
                      <div>
                        <h2 className="text-base font-bold text-slate-900">
                          Monitor Suhu Batch ({featuredTempBatch?.qr_code || '-'})
                        </h2>
                        <p className="text-xs text-slate-500">
                          {featuredTempBatch?.menu_name || 'Sampel pemantauan suhu dari dapur ke sekolah'}
                        </p>
                      </div>
                      {featuredTempBatch?.risk_flag && (
                        <span className="rounded-full bg-red-100 px-2.5 py-1 text-[11px] font-bold text-red-700">
                          Terdeteksi Pelanggaran Suhu/Waktu
                        </span>
                      )}
                    </div>
                    {featuredTempBatch ? (
                      <TemperatureChainChart
                        events={featuredTempBatch.events}
                        holdingType={featuredTempBatch.holding_type}
                      />
                    ) : null}
                  </section>
                </div>

                {/* Visual Workflow Banner */}
                <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-base font-bold text-slate-900">Visual Alur Pengawasan Lapangan</h2>
                      <p className="text-xs text-slate-500">
                        4 titik kendali kritis dengan stempel waktu server &amp; rantai hash SHA-256 tahan-ubah
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
                      <Lock className="h-3.5 w-3.5" /> Append-Only Audit Log
                    </span>
                  </div>
                  <div className="grid items-center gap-6 lg:grid-cols-12">
                    <div className="overflow-hidden rounded-xl border border-slate-100 bg-slate-50 lg:col-span-6">
                      <img
                        src="/images/alur-safetrace.jpg"
                        alt="Infografik Alur 4 Tahap MBG SafeTrace"
                        className="h-56 w-full object-contain p-2"
                      />
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2 lg:col-span-6">
                      {[
                        { step: '01', title: 'Dapur SPPG (COOKED & PACKED)', desc: 'Generate QR per batch, catat suhu inti & foto termometer.' },
                        { step: '02', title: 'Pengiriman (DISPATCHED)', desc: 'Kurir scan QR keberangkatan; timer batas 4 jam berjalan.' },
                        { step: '03', title: 'Sekolah (RECEIVED & SERVED)', desc: 'Guru/penerima verifikasi kedatangan & jam penyajian.' },
                        { step: '04', title: 'Deteksi Klaster Dini', desc: 'Lonjakan keluhan memicu alert pengawas & menautkan batch terkait.' },
                      ].map((item) => (
                        <div
                          key={item.step}
                          className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 transition hover:border-emerald-300 hover:bg-emerald-50/30"
                        >
                          <span className="font-mono text-xs font-extrabold text-emerald-600">TAHAP {item.step}</span>
                          <h3 className="mt-1 text-xs font-bold text-slate-900">{item.title}</h3>
                          <p className="mt-1 text-xs text-slate-600">{item.desc}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                </section>

                {/* Alerts Section */}
                <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                  <div className="mb-4 flex items-center justify-between">
                    <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                      <AlertTriangle className="h-5 w-5 text-amber-500" />
                      Alert Pelanggaran &amp; Klaster Keluhan
                    </h2>
                    <span className="text-xs font-medium text-slate-500">{alerts.length} total alert</span>
                  </div>
                  {alerts.length === 0 ? (
                    <p className="text-sm text-slate-500">Belum ada alert aktif.</p>
                  ) : (
                    <div className="space-y-3">
                      {alerts.map((a) => (
                        <div
                          key={a.id}
                          className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/80 p-4 transition hover:bg-white hover:shadow-xs sm:flex-row sm:items-center"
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
                              <span className="rounded-md bg-slate-200 px-2 py-0.5 text-xs font-semibold text-slate-700">
                                {a.kind === 'report_cluster' ? 'Klaster Laporan' : 'Pelanggaran Aturan'}
                              </span>
                              <span className="text-xs font-semibold text-slate-700">
                                {a.sppg_name || 'SPPG'}
                              </span>
                            </div>
                            <p className="text-sm font-bold text-slate-900">{a.title}</p>
                            <p className="text-xs text-slate-500">
                              Status: <strong className="uppercase">{a.status}</strong> ·{' '}
                              {new Date(a.created_at).toLocaleString('id-ID')}
                            </p>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {['acknowledged', 'investigating', 'resolved'].map((st) => (
                              <button
                                key={st}
                                disabled={a.status === st}
                                onClick={() => handleAlertStatus(a.id, st)}
                                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-emerald-500 hover:bg-emerald-50 disabled:opacity-40"
                              >
                                {st}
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

            {/* TAB 2: BATCH TRACKER & QR */}
            {tab === 'batches' && (
              <div className="animate-fade-up grid gap-6 lg:grid-cols-12">
                {/* Left column */}
                <div className="space-y-6 lg:col-span-5">
                  <button
                    type="button"
                    onClick={() => setShowQrScanner(true)}
                    className="flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-emerald-400 bg-emerald-50/70 px-4 py-3.5 text-sm font-bold text-emerald-800 shadow-xs transition hover:bg-emerald-100/80"
                  >
                    <Camera className="h-5 w-5 text-emerald-600" />
                    Scan QR Ompreng via Kamera / Cari Kode
                  </button>
                  <form
                    onSubmit={handleCreateBatch}
                    className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
                  >
                    <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                      <Plus className="h-4 w-4 text-emerald-600" />
                      Buat Batch Produksi Baru
                    </h2>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600">Dapur SPPG</label>
                      <select
                        value={newBatchSppg}
                        onChange={(e) => setNewBatchSppg(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                      >
                        {sppgs.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600">Menu</label>
                      <select
                        value={newBatchMenu}
                        onChange={(e) => setNewBatchMenu(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                      >
                        {menus.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name} (Risiko {m.risk_level}, {m.holding_type})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-600">Jumlah Porsi</label>
                        <input
                          type="number"
                          min={1}
                          value={newBatchPortions}
                          onChange={(e) => setNewBatchPortions(Number(e.target.value))}
                          className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600">Catatan</label>
                        <input
                          type="text"
                          placeholder="mis. Kloter pagi"
                          value={newBatchNote}
                          onChange={(e) => setNewBatchNote(e.target.value)}
                          className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                        />
                      </div>
                    </div>
                    <button
                      type="submit"
                      className="w-full rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700"
                    >
                      Buat Batch &amp; Generate QR
                    </button>
                  </form>

                  <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
                    <div className="mb-3 flex items-center justify-between">
                      <h3 className="text-sm font-bold text-slate-800">Daftar Batch ({batches.length})</h3>
                      <span className="rounded bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-600">
                        Termasuk Data Dummy
                      </span>
                    </div>
                    <div className="space-y-2">
                      {batches.map((b) => (
                        <button
                          key={b.id}
                          onClick={() => setSelectedBatchId(b.id)}
                          className={`w-full rounded-xl border p-3.5 text-left transition-all ${
                            selectedBatch?.id === b.id
                              ? 'border-emerald-500 bg-emerald-50/70 shadow-xs'
                              : 'border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-mono text-xs font-bold text-slate-800">{b.qr_code}</span>
                            {b.risk_flag ? (
                              <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-[11px] font-bold text-red-700">
                                BERISIKO
                              </span>
                            ) : (
                              <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                                {b.status}
                              </span>
                            )}
                          </div>
                          <p className="mt-1 text-sm font-semibold text-slate-900">
                            {b.menu_name || b.menu_note || 'Menu MBG'}
                          </p>
                          <p className="text-xs text-slate-500">
                            {b.sppg_name} · {b.portions} porsi · {b.events.length} event
                          </p>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Right column */}
                <div className="space-y-6 lg:col-span-7">
                  {selectedBatch ? (
                    <>
                      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:flex-row">
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-lg bg-emerald-50 px-2.5 py-1 font-mono text-sm font-extrabold text-emerald-700">
                              {selectedBatch.qr_code}
                            </span>
                            {selectedBatch.chain_valid && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
                                <CheckCircle2 className="h-3.5 w-3.5" /> Rantai Hash Valid
                              </span>
                            )}
                          </div>
                          <h2 className="text-xl font-extrabold text-slate-900">
                            {selectedBatch.menu_name || selectedBatch.menu_note}
                          </h2>
                          <p className="text-sm text-slate-600">
                            {selectedBatch.sppg_name} · <strong>{selectedBatch.portions} porsi</strong> · Tipe:{' '}
                            <span className="font-bold uppercase">{selectedBatch.holding_type || 'hot'}</span>
                          </p>
                        </div>
                        <div className="flex flex-col items-center">
                          <div className="relative overflow-hidden rounded-xl border-2 border-emerald-500/40 bg-white p-1.5 shadow-sm">
                            <img
                              src={`/v1/batches/${selectedBatch.id}/qr.png`}
                              alt={`QR ${selectedBatch.qr_code}`}
                              className="h-28 w-28"
                            />
                            <div className="animate-scan pointer-events-none absolute left-1 right-1 h-0.5 bg-emerald-500/80 shadow-[0_0_8px_#10b981]" />
                          </div>
                          <span className="mt-1.5 text-[11px] font-medium text-slate-500">QR Siap Tempel di Ompreng</span>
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
                        className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
                      >
                        <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900">
                          <Thermometer className="h-4 w-4 text-emerald-600" />
                          Catat Event &amp; Suhu (Append-Only)
                        </h3>
                        <div className="grid gap-3 sm:grid-cols-3">
                          <div>
                            <label className="block text-xs font-semibold text-slate-600">Tahap Event</label>
                            <select
                              value={evType}
                              onChange={(e) => setEvType(e.target.value)}
                              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                            >
                              {['COOKED', 'PACKED', 'DISPATCHED', 'RECEIVED', 'SERVED', 'NOTE'].map((t) => (
                                <option key={t} value={t}>
                                  {t}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-600">Suhu (°C)</label>
                            <input
                              type="number"
                              step="0.1"
                              placeholder="mis. 68.5"
                              value={evTemp}
                              onChange={(e) => setEvTemp(e.target.value)}
                              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-600">Catatan</label>
                            <input
                              type="text"
                              placeholder="Keterangan singkat"
                              value={evNote}
                              onChange={(e) => setEvNote(e.target.value)}
                              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                            />
                          </div>
                        </div>
                        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                          <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 hover:border-emerald-400">
                            <Camera className="h-4 w-4 text-emerald-600" />
                            <span>{evPhotoFile ? evPhotoFile.name : 'Unggah foto termometer / wadah'}</span>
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
                            className="rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-slate-800"
                          >
                            Simpan Event
                          </button>
                        </div>
                      </form>

                      {/* Timeline */}
                      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                        <h3 className="mb-4 text-sm font-bold text-slate-900">Jejak Event &amp; Integritas SHA-256</h3>
                        {selectedBatch.events.length === 0 ? (
                          <p className="text-sm text-slate-500">Belum ada event tercatat untuk batch ini.</p>
                        ) : (
                          <ol className="space-y-4 border-l-2 border-emerald-200 pl-4">
                            {selectedBatch.events.map((ev) => (
                              <li key={ev.id} className="relative rounded-xl border border-slate-100 bg-slate-50/70 p-3">
                                <span className="absolute -left-[23px] top-4 h-3.5 w-3.5 rounded-full bg-emerald-600 ring-4 ring-white" />
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="text-sm font-extrabold text-slate-900">{ev.event_type}</span>
                                  <span className="text-xs text-slate-500">
                                    {new Date(ev.server_time).toLocaleString('id-ID')}
                                  </span>
                                </div>
                                <div className="mt-1.5 flex flex-wrap gap-3 text-xs text-slate-600">
                                  {ev.temperature_c !== null && ev.temperature_c !== undefined && (
                                    <span className="rounded bg-sky-50 px-2 py-0.5 font-bold text-sky-700">
                                      Suhu: {ev.temperature_c}°C
                                    </span>
                                  )}
                                  {ev.photo_key && (
                                    <span className="font-medium text-emerald-700">
                                      {ev.photo_key.startsWith('/uploads/') ? (
                                        <a href={ev.photo_key} target="_blank" rel="noreferrer" className="underline">
                                          Lihat Foto Bukti
                                        </a>
                                      ) : (
                                        `Foto: ${ev.photo_key}`
                                      )}
                                    </span>
                                  )}
                                  {ev.note && <span>Catatan: {ev.note}</span>}
                                </div>
                                <p className="mt-1.5 font-mono text-[10px] text-slate-400">
                                  SHA-256: {ev.hash.slice(0, 28)}...
                                </p>
                              </li>
                            ))}
                          </ol>
                        )}
                      </div>
                    </>
                  ) : (
                    <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
                      Pilih batch di sebelah kiri untuk melihat QR dan timeline.
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 3: PUBLIC REPORT FORM */}
            {tab === 'report' && (
              <div className="animate-fade-up grid items-start gap-6 lg:grid-cols-12">
                {/* Left visual & privacy info */}
                <div className="space-y-4 lg:col-span-5">
                  <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
                    <img
                      src="/images/report-illustration.jpg"
                      alt="Ilustrasi Pelaporan Cepat Sekolah & Orang Tua"
                      className="h-56 w-full rounded-xl object-cover"
                    />
                    <div className="mt-4 space-y-2">
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                        Tanpa Login · Deteksi Klaster 24 Jam
                      </span>
                      <h3 className="text-base font-bold text-slate-900">
                        Suara Sekolah &amp; Penerima Menjadi Peringatan Dini
                      </h3>
                      <p className="text-xs leading-relaxed text-slate-600">
                        Guru, petugas sekolah, maupun orang tua bisa melaporkan keluhan makanan secara cepat. Jika terdapat lonjakan laporan pada satu dapur SPPG dalam jendela waktu tertentu, pengawas Dinkes &amp; KPPG langsung menerima alert klaster beserta batch terkait.
                      </p>
                    </div>
                  </div>
                  <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs text-emerald-950">
                    <div className="flex items-center gap-2 font-bold">
                      <Lock className="h-4 w-4 text-emerald-700" />
                      Perlindungan Privasi (UU PDP No. 27/2022)
                    </div>
                    <p className="mt-1 text-emerald-900/80">
                      Sistem tidak menyimpan nama anak. Kontak pelapor bersifat opsional, dienkripsi di tingkat aplikasi (Fernet), dan dipisahkan dari isi laporan.
                    </p>
                  </div>
                </div>

                {/* Right form */}
                <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-7">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-lg font-bold text-slate-900">Form Laporan Keluhan Penerima MBG</h2>
                    <span className="rounded bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
                      SIMULASI AKTIF
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    Coba kirim 3 laporan pada SPPG yang sama untuk melihat Rule Engine memicu Alert Klaster otomatis di Dashboard.
                  </p>

                  <form onSubmit={handleSubmitReport} className="mt-5 space-y-4">
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700">Dapur SPPG</label>
                        <select
                          value={repSppg}
                          onChange={(e) => {
                            setRepSppg(e.target.value);
                            setRepSchool('');
                          }}
                          className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                        >
                          {sppgs.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700">Sekolah (Opsional)</label>
                        <select
                          value={repSchool}
                          onChange={(e) => setRepSchool(e.target.value)}
                          className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                        >
                          <option value="">-- Pilih Sekolah --</option>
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
                        <label className="block text-xs font-semibold text-slate-700">Menu yang Dikonsumsi</label>
                        <input
                          type="text"
                          placeholder="mis. Nasi rendang telur"
                          value={repMenu}
                          onChange={(e) => setRepMenu(e.target.value)}
                          className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700">Perkiraan Jumlah Terdampak</label>
                        <input
                          type="number"
                          min={0}
                          value={repAffected}
                          onChange={(e) => setRepAffected(Number(e.target.value))}
                          className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700">Gejala / Kondisi Makanan</label>
                      <div className="mt-2 grid grid-cols-2 gap-2">
                        {SYMPTOM_OPTIONS.map((sym) => {
                          const checked = repSymptoms.includes(sym);
                          return (
                            <label
                              key={sym}
                              className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-xs transition ${
                                checked
                                  ? 'border-emerald-500 bg-emerald-50 font-semibold text-emerald-900'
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
                      <label className="block text-xs font-semibold text-slate-700">Keterangan Tambahan</label>
                      <textarea
                        rows={3}
                        placeholder="Ceritakan kronologi singkat (jangan cantumkan nama lengkap anak)"
                        value={repText}
                        onChange={(e) => setRepText(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700">Foto Makanan / Kemasan (Opsional)</label>
                      <label className="mt-1 inline-flex w-full cursor-pointer items-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3.5 py-2.5 text-xs font-medium text-slate-700 transition hover:border-emerald-400">
                        <Camera className="h-4 w-4 text-emerald-600" />
                        <span>{repFile ? repFile.name : 'Pilih atau ambil foto makanan / kemasan'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => setRepFile(e.target.files?.[0] || null)}
                          className="hidden"
                        />
                      </label>
                    </div>

                    <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                      <label className="block text-xs font-semibold text-slate-700">
                        Kontak Pelapor (Opsional, dienkripsi &amp; dipisah sesuai UU PDP)
                      </label>
                      <input
                        type="text"
                        placeholder="No. WhatsApp untuk tindak lanjut Dinkes/KPPG"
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
                        Saya menyetujui kontak saya disimpan terenkripsi untuk keperluan verifikasi petugas pengawas.
                      </label>
                    </div>

                    <button
                      type="submit"
                      className="w-full rounded-xl bg-red-600 px-4 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-red-700"
                    >
                      Kirim Laporan Keluhan
                    </button>
                  </form>
                </div>
              </div>
            )}

            {/* TAB 4: RULE ENGINE */}
            {tab === 'rules' && (
              <div className="animate-fade-up rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold text-slate-900">Konfigurasi Rule Engine</h2>
                    <p className="text-xs text-slate-500">
                      Nilai awal adalah <strong>contoh simulasi pra-pilot</strong>; sesuaikan dengan SOP resmi BGN &amp; Kemenkes sebelum implementasi lapangan.
                    </p>
                  </div>
                  <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-800">
                    Parameter Contoh
                  </span>
                </div>
                <div className="grid gap-3 md:grid-cols-2">
                  {rules.map((r) => (
                    <div
                      key={r.id}
                      className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 transition hover:bg-white hover:shadow-xs"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-sm font-extrabold text-slate-900">{r.code}</span>
                          <SeverityBadge severity={r.severity} />
                        </div>
                        <p className="mt-1.5 text-xs text-slate-600">{r.description}</p>
                        <p className="mt-2 rounded-lg bg-slate-900/5 px-2.5 py-1.5 font-mono text-xs text-slate-700">
                          {JSON.stringify(r.params)}
                        </p>
                      </div>
                      <div className="flex justify-end">
                        <button
                          onClick={() => handleToggleRule(r)}
                          className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${
                            r.enabled
                              ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                              : 'bg-slate-200 text-slate-600 hover:bg-slate-300'
                          }`}
                        >
                          {r.enabled ? 'Aktif (Klik untuk Nonaktif)' : 'Nonaktif (Klik untuk Aktif)'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </main>

      <footer className="mt-10 border-t border-slate-200 bg-white/80 py-6 text-center text-xs text-slate-500">
        <div className="mx-auto max-w-7xl px-4">
          <p className="font-semibold text-slate-700">
            MBG SafeTrace — Platform Terbuka Pelacakan Keamanan Pangan &amp; Deteksi Dini (Pra-Pilot)
          </p>
          <p className="mt-1">
            Data awal yang ditampilkan adalah <strong>data dummy simulasi</strong>. Lisensi Apache-2.0 ·{' '}
            <a
              href="https://github.com/angganzcool/mbg-safetrace"
              target="_blank"
              rel="noreferrer"
              className="font-semibold text-emerald-700 underline"
            >
              GitHub Repository
            </a>{' '}
            ·{' '}
            <a
              href="https://www.linkedin.com/in/anggan/"
              target="_blank"
              rel="noreferrer"
              className="font-semibold text-emerald-700 underline"
            >
              Kontak (Anggan Wicaksono)
            </a>
          </p>
        </div>
      </footer>
    </div>
  );
}
