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
} from 'lucide-react';
import { api, getToken, setToken } from './api';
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
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold uppercase ${cls}`}>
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

  // New batch form
  const [newBatchSppg, setNewBatchSppg] = useState('');
  const [newBatchMenu, setNewBatchMenu] = useState('');
  const [newBatchPortions, setNewBatchPortions] = useState(200);
  const [newBatchNote, setNewBatchNote] = useState('');

  // Auth state
  const [user, setUser] = useState<UserInfo | null>(null);
  const [showLogin, setShowLogin] = useState(false);
  const [loginPhone, setLoginPhone] = useState('081200000000');
  const [loginPassword, setLoginPassword] = useState('admin123');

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
    <div className="min-h-screen bg-slate-50">
      {/* Header */}
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600 text-white">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-slate-900">MBG SafeTrace</h1>
              <p className="text-xs text-slate-500">
                Pelacakan Keamanan Pangan &amp; Deteksi Dini Keluhan (Pra-Pilot)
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
                onClick={() => setTab(id as Tab)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition ${
                  tab === id
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Icon className="h-4 w-4" />
                {label}
              </button>
            ))}
            {user ? (
              <div className="ml-2 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs">
                <UserCheck className="h-4 w-4 text-emerald-700" />
                <span className="font-semibold text-emerald-900">{user.role}</span>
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
                className="ml-2 inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                <LogIn className="h-3.5 w-3.5" />
                Login Petugas
              </button>
            )}
          </nav>
        </div>
      </header>

      {/* Disclaimer Banner */}
      <div className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-center text-xs text-amber-900">
        Alat bantu pencegahan &amp; deteksi dini. Bukan pengganti uji laboratorium, inspeksi sanitasi, maupun SOP resmi BGN/Kemenkes/BPOM.
      </div>

      {toast && (
        <div className="fixed bottom-5 right-5 z-50 rounded-lg bg-slate-900 px-4 py-3 text-sm font-medium text-white shadow-lg">
          {toast}
        </div>
      )}

      {showLogin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
            <h2 className="text-base font-bold text-slate-900">Login Akun RBAC (Demo)</h2>
            <p className="mt-1 text-xs text-slate-500">
              Pilih akun demo cepat atau masukkan nomor HP &amp; kata sandi.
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
                  className="rounded border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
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
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Kata Sandi</label>
                <input
                  type="password"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowLogin(false)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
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
          <div className="py-16 text-center text-sm text-slate-500">Memuat data MBG SafeTrace...</div>
        ) : (
          <>
            {/* TAB 1: DASHBOARD */}
            {tab === 'dashboard' && overview && (
              <div className="space-y-6">
                <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
                  {[
                    { label: 'SPPG Aktif', val: overview.total_sppg, color: 'text-slate-900' },
                    { label: 'Total Batch', val: overview.total_batches, color: 'text-slate-900' },
                    { label: 'Batch Berisiko', val: overview.flagged_batches, color: 'text-red-600' },
                    { label: 'Alert Terbuka', val: overview.open_alerts, color: 'text-amber-600' },
                    { label: 'Laporan Masuk', val: overview.total_reports, color: 'text-sky-700' },
                  ].map((card) => (
                    <div key={card.label} className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
                      <p className="text-xs font-medium text-slate-500">{card.label}</p>
                      <p className={`mt-1 text-2xl font-bold ${card.color}`}>{card.val}</p>
                    </div>
                  ))}
                </div>

                {/* Alerts Section */}
                <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
                  <div className="mb-4 flex items-center justify-between">
                    <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
                      <AlertTriangle className="h-5 w-5 text-amber-500" />
                      Alert Pelanggaran &amp; Klaster Keluhan
                    </h2>
                    <span className="text-xs text-slate-500">{alerts.length} total alert</span>
                  </div>
                  {alerts.length === 0 ? (
                    <p className="text-sm text-slate-500">Belum ada alert aktif.</p>
                  ) : (
                    <div className="space-y-3">
                      {alerts.map((a) => (
                        <div
                          key={a.id}
                          className="flex flex-col justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-4 sm:flex-row sm:items-center"
                        >
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <SeverityBadge severity={a.severity} />
                              <span className="rounded bg-slate-200 px-2 py-0.5 text-xs font-medium text-slate-700">
                                {a.kind === 'report_cluster' ? 'Klaster Laporan' : 'Pelanggaran Aturan'}
                              </span>
                              <span className="text-xs font-medium text-slate-600">
                                {a.sppg_name || 'SPPG'}
                              </span>
                            </div>
                            <p className="text-sm font-semibold text-slate-900">{a.title}</p>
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
                                className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40"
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

                {/* SPPG Compliance Table */}
                <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
                  <h2 className="mb-4 text-base font-semibold text-slate-900">Ringkasan Kepatuhan per SPPG</h2>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                        <tr>
                          <th className="py-2 pr-4">Kode</th>
                          <th className="py-2 pr-4">Nama SPPG</th>
                          <th className="py-2 pr-4">Wilayah</th>
                          <th className="py-2 pr-4">Batch</th>
                          <th className="py-2 pr-4">Berisiko</th>
                          <th className="py-2 pr-4">Alert Terbuka</th>
                          <th className="py-2">Kepatuhan</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {overview.sppg_summary.map((s) => (
                          <tr key={s.id}>
                            <td className="py-2.5 pr-4 font-mono text-xs">{s.code}</td>
                            <td className="py-2.5 pr-4 font-medium">{s.name}</td>
                            <td className="py-2.5 pr-4 text-slate-500">{s.regency}</td>
                            <td className="py-2.5 pr-4">{s.total_batches}</td>
                            <td className="py-2.5 pr-4 text-red-600">{s.flagged_batches}</td>
                            <td className="py-2.5 pr-4 text-amber-600">{s.open_alerts}</td>
                            <td className="py-2.5 font-semibold text-emerald-700">{s.compliance_pct}%</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              </div>
            )}

            {/* TAB 2: BATCH TRACKER & QR */}
            {tab === 'batches' && (
              <div className="grid gap-6 lg:grid-cols-12">
                {/* Left column: Create batch + Batch list */}
                <div className="space-y-6 lg:col-span-5">
                  <form
                    onSubmit={handleCreateBatch}
                    className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
                  >
                    <h2 className="flex items-center gap-2 text-base font-semibold">
                      <Plus className="h-4 w-4 text-emerald-600" />
                      Buat Batch Produksi Baru
                    </h2>
                    <div>
                      <label className="block text-xs font-medium text-slate-600">Dapur SPPG</label>
                      <select
                        value={newBatchSppg}
                        onChange={(e) => setNewBatchSppg(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      >
                        {sppgs.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600">Menu</label>
                      <select
                        value={newBatchMenu}
                        onChange={(e) => setNewBatchMenu(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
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
                        <label className="block text-xs font-medium text-slate-600">Jumlah Porsi</label>
                        <input
                          type="number"
                          min={1}
                          value={newBatchPortions}
                          onChange={(e) => setNewBatchPortions(Number(e.target.value))}
                          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-600">Catatan</label>
                        <input
                          type="text"
                          placeholder="mis. Kloter pagi"
                          value={newBatchNote}
                          onChange={(e) => setNewBatchNote(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                        />
                      </div>
                    </div>
                    <button
                      type="submit"
                      className="w-full rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
                    >
                      Buat Batch &amp; Generate QR
                    </button>
                  </form>

                  <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
                    <h3 className="mb-3 text-sm font-semibold text-slate-700">Daftar Batch ({batches.length})</h3>
                    <div className="space-y-2">
                      {batches.map((b) => (
                        <button
                          key={b.id}
                          onClick={() => setSelectedBatchId(b.id)}
                          className={`w-full rounded-lg border p-3 text-left transition ${
                            selectedBatch?.id === b.id
                              ? 'border-emerald-500 bg-emerald-50/60'
                              : 'border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-mono text-xs font-bold text-slate-800">{b.qr_code}</span>
                            {b.risk_flag ? (
                              <span className="rounded bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-700">
                                BERISIKO
                              </span>
                            ) : (
                              <span className="rounded bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-700">
                                {b.status}
                              </span>
                            )}
                          </div>
                          <p className="mt-1 text-sm font-medium text-slate-900">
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

                {/* Right column: Selected Batch Detail, QR, Timeline, Add Event */}
                <div className="space-y-6 lg:col-span-7">
                  {selectedBatch ? (
                    <>
                      <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-xs sm:flex-row">
                        <div className="space-y-1.5">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-sm font-bold text-emerald-700">
                              {selectedBatch.qr_code}
                            </span>
                            {selectedBatch.chain_valid && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">
                                <CheckCircle2 className="h-3.5 w-3.5" /> Rantai Hash Valid
                              </span>
                            )}
                          </div>
                          <h2 className="text-lg font-bold text-slate-900">
                            {selectedBatch.menu_name || selectedBatch.menu_note}
                          </h2>
                          <p className="text-sm text-slate-600">
                            {selectedBatch.sppg_name} · {selectedBatch.portions} porsi · Tipe:{' '}
                            <span className="font-medium uppercase">{selectedBatch.holding_type || 'hot'}</span>
                          </p>
                        </div>
                        <div className="flex flex-col items-center">
                          <img
                            src={`/v1/batches/${selectedBatch.id}/qr.png`}
                            alt={`QR ${selectedBatch.qr_code}`}
                            className="h-28 w-28 rounded-lg border border-slate-200 bg-white p-1"
                          />
                          <span className="mt-1 text-[11px] text-slate-500">Tempel di ompreng/wadah</span>
                        </div>
                      </div>

                      {/* Add Event Form */}
                      <form
                        onSubmit={handleAddEvent}
                        className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
                      >
                        <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-900">
                          <Thermometer className="h-4 w-4 text-emerald-600" />
                          Catat Event &amp; Suhu (Append-Only)
                        </h3>
                        <div className="grid gap-3 sm:grid-cols-3">
                          <div>
                            <label className="block text-xs font-medium text-slate-600">Tahap Event</label>
                            <select
                              value={evType}
                              onChange={(e) => setEvType(e.target.value)}
                              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                            >
                              {['COOKED', 'PACKED', 'DISPATCHED', 'RECEIVED', 'SERVED', 'NOTE'].map((t) => (
                                <option key={t} value={t}>
                                  {t}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-slate-600">Suhu (°C)</label>
                            <input
                              type="number"
                              step="0.1"
                              placeholder="mis. 68.5"
                              value={evTemp}
                              onChange={(e) => setEvTemp(e.target.value)}
                              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-slate-600">Catatan</label>
                            <input
                              type="text"
                              placeholder="Keterangan singkat"
                              value={evNote}
                              onChange={(e) => setEvNote(e.target.value)}
                              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                            />
                          </div>
                        </div>
                        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                          <label className="flex items-center gap-2 text-xs text-slate-600">
                            <span>Foto bukti (kamera/galeri):</span>
                            <input
                              type="file"
                              accept="image/*"
                              capture="environment"
                              onChange={(e) => setEvPhotoFile(e.target.files?.[0] || null)}
                              className="text-xs text-slate-600"
                            />
                          </label>
                          <button
                            type="submit"
                            className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                          >
                            Simpan Event
                          </button>
                        </div>
                      </form>

                      {/* Timeline */}
                      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
                        <h3 className="mb-4 text-sm font-semibold text-slate-900">Jejak Event &amp; Integritas</h3>
                        {selectedBatch.events.length === 0 ? (
                          <p className="text-sm text-slate-500">Belum ada event tercatat untuk batch ini.</p>
                        ) : (
                          <ol className="space-y-4 border-l-2 border-emerald-200 pl-4">
                            {selectedBatch.events.map((ev) => (
                              <li key={ev.id} className="relative">
                                <span className="absolute -left-[21px] top-1 h-3 w-3 rounded-full bg-emerald-600 ring-4 ring-white" />
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="text-sm font-bold text-slate-900">{ev.event_type}</span>
                                  <span className="text-xs text-slate-500">
                                    {new Date(ev.server_time).toLocaleString('id-ID')}
                                  </span>
                                </div>
                                <div className="mt-1 flex flex-wrap gap-3 text-xs text-slate-600">
                                  {ev.temperature_c !== null && ev.temperature_c !== undefined && (
                                    <span className="font-medium text-sky-700">Suhu: {ev.temperature_c}°C</span>
                                  )}
                                  {ev.photo_key && (
                                    <span className="text-emerald-700">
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
                                <p className="mt-1 font-mono text-[10px] text-slate-400">
                                  SHA-256: {ev.hash.slice(0, 24)}...
                                </p>
                              </li>
                            ))}
                          </ol>
                        )}
                      </div>
                    </>
                  ) : (
                    <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
                      Pilih batch di sebelah kiri untuk melihat QR dan timeline.
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 3: PUBLIC REPORT FORM */}
            {tab === 'report' && (
              <div className="mx-auto max-w-2xl rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
                <h2 className="text-lg font-bold text-slate-900">Form Laporan Keluhan Penerima MBG</h2>
                <p className="mt-1 text-xs text-slate-500">
                  Tanpa login. Jika laporan untuk satu dapur SPPG melonjak dalam 24 jam, sistem otomatis memicu alert klaster ke pengawas.
                </p>

                <form onSubmit={handleSubmitReport} className="mt-5 space-y-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-medium text-slate-700">Dapur SPPG</label>
                      <select
                        value={repSppg}
                        onChange={(e) => {
                          setRepSppg(e.target.value);
                          setRepSchool('');
                        }}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      >
                        {sppgs.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700">Sekolah (Opsional)</label>
                      <select
                        value={repSchool}
                        onChange={(e) => setRepSchool(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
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
                      <label className="block text-xs font-medium text-slate-700">Menu yang Dikonsumsi</label>
                      <input
                        type="text"
                        placeholder="mis. Nasi rendang telur"
                        value={repMenu}
                        onChange={(e) => setRepMenu(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700">Perkiraan Jumlah Terdampak</label>
                      <input
                        type="number"
                        min={0}
                        value={repAffected}
                        onChange={(e) => setRepAffected(Number(e.target.value))}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700">Gejala / Kondisi Makanan</label>
                    <div className="mt-2 grid grid-cols-2 gap-2">
                      {SYMPTOM_OPTIONS.map((sym) => {
                        const checked = repSymptoms.includes(sym);
                        return (
                          <label
                            key={sym}
                            className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-xs ${
                              checked
                                ? 'border-emerald-500 bg-emerald-50 text-emerald-900'
                                : 'border-slate-200 text-slate-700'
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
                    <label className="block text-xs font-medium text-slate-700">Keterangan Tambahan</label>
                    <textarea
                      rows={3}
                      placeholder="Ceritakan kronologi singkat (jangan cantumkan nama lengkap anak)"
                      value={repText}
                      onChange={(e) => setRepText(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700">Foto Makanan / Kemasan (Opsional)</label>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => setRepFile(e.target.files?.[0] || null)}
                      className="mt-1 block w-full text-xs text-slate-600"
                    />
                  </div>

                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2">
                    <label className="block text-xs font-medium text-slate-700">
                      Kontak Pelapor (Opsional, dienkripsi &amp; dipisah sesuai UU PDP)
                    </label>
                    <input
                      type="text"
                      placeholder="No. WhatsApp untuk tindak lanjut Dinkes/KPPG"
                      value={repContact}
                      onChange={(e) => setRepContact(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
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
                    className="w-full rounded-lg bg-red-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-red-700"
                  >
                    Kirim Laporan Keluhan
                  </button>
                </form>
              </div>
            )}

            {/* TAB 4: RULE ENGINE */}
            {tab === 'rules' && (
              <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
                <div className="mb-4">
                  <h2 className="text-base font-semibold text-slate-900">Konfigurasi Rule Engine</h2>
                  <p className="text-xs text-slate-500">
                    Nilai awal adalah contoh; sesuaikan dengan SOP resmi BGN &amp; Kemenkes.
                  </p>
                </div>
                <div className="divide-y divide-slate-100">
                  {rules.map((r) => (
                    <div key={r.id} className="flex flex-col justify-between gap-3 py-3 sm:flex-row sm:items-center">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-sm font-bold text-slate-900">{r.code}</span>
                          <SeverityBadge severity={r.severity} />
                        </div>
                        <p className="text-xs text-slate-600">{r.description}</p>
                        <p className="mt-1 font-mono text-xs text-slate-500">
                          Params: {JSON.stringify(r.params)}
                        </p>
                      </div>
                      <button
                        onClick={() => handleToggleRule(r)}
                        className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                          r.enabled
                            ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                            : 'bg-slate-200 text-slate-600 hover:bg-slate-300'
                        }`}
                      >
                        {r.enabled ? 'Aktif' : 'Nonaktif'}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
