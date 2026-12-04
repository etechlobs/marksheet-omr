import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Download,
  Search,
  Trash2,
  X,
  PauseCircle,
  RefreshCw,
} from 'lucide-react';
import { auth } from '../firebase.ts';
import {
  deleteTeacherRecord,
  fetchAdminOverviewData,
  subscribeAllTeachers,
  updateTeacherRecord,
} from '../services/firestoreService.ts';
import {
  ACADEMIC_CLASSES,
  ACADEMIC_SUBJECTS,
  type AcademicClass,
  type AcademicSubject,
  type AdminOverview,
  type AuthUser,
  type TeacherRecord,
  type TeacherStatus,
} from '../types.ts';
import { CLASS_LABELS, SUBJECT_LABELS, UI_TEXT, type Language } from '../i18n.ts';
import { AdminOmrPaperBuilder } from './AdminOmrPaperBuilder.tsx';

interface AdminDashboardProps {
  user: AuthUser;
  lang: Language;
  onChangeLang: (lang: Language) => void;
  onSignOut: () => void;
}

type AdminSection = 'pending' | 'directory' | 'activity' | 'builder';

export function AdminDashboard({
  user,
  lang,
  onChangeLang,
  onSignOut,
}: AdminDashboardProps) {
  const t = UI_TEXT[lang];
  const isRtl = lang === 'ur';

  const [section, setSection] = useState<AdminSection>('pending');
  const [teachers, setTeachers] = useState<TeacherRecord[]>([]);
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [downloadingZip, setDownloadingZip] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const overviewData = await fetchAdminOverviewData();
      setOverview(overviewData);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load dashboard.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setLoading(true);
    const unsub = subscribeAllTeachers(
      (list) => {
        setTeachers(list);
        setLoading(false);
      },
      (err) => {
        setErrorMsg(err.message);
        setLoading(false);
      }
    );
    void loadData();
    return () => unsub();
  }, [loadData]);

  const updateTeacher = async (
    id: string,
    patch: {
      status?: TeacherStatus;
      assignedClass?: AcademicClass;
      assignedSubject?: AcademicSubject;
    }
  ) => {
    setBusyId(id);
    setErrorMsg(null);
    try {
      await updateTeacherRecord(id, patch);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Update failed.');
    } finally {
      setBusyId(null);
    }
  };

  const deleteTeacher = async (id: string) => {
    setBusyId(id);
    setErrorMsg(null);
    try {
      await deleteTeacherRecord(id);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDownloadProjectZip = async () => {
    setDownloadingZip(true);
    setErrorMsg(null);
    try {
      const idToken = await auth.currentUser?.getIdToken();
      if (!idToken) {
        throw new Error('Authentication session expired. Please sign in again.');
      }
      const res = await fetch('/api/admin/export-source-zip', {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (!res.ok) {
        const errJson = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errJson.error || 'Failed to generate project ZIP.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'marksheet-omr-firebase-project.zip';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to download ZIP.');
    } finally {
      setDownloadingZip(false);
    }
  };

  const pendingTeachers = useMemo(
    () => teachers.filter((item) => item.status === 'pending'),
    [teachers]
  );

  const filteredTeachers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return teachers;
    return teachers.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.email.toLowerCase().includes(q) ||
        item.assignedClass.toLowerCase().includes(q) ||
        item.assignedSubject.toLowerCase().includes(q)
    );
  }, [teachers, searchQuery]);

  const statusText = (status: TeacherStatus) => {
    if (status === 'pending') return t.statusPending;
    if (status === 'approved') return t.statusApproved;
    if (status === 'rejected') return t.statusRejected;
    return t.statusSuspended;
  };

  const statusColorClass = (status: TeacherStatus) => {
    if (status === 'approved') return 'text-emerald-700';
    if (status === 'pending') return 'text-amber-700';
    return 'text-red-700';
  };

  return (
    <div dir={isRtl ? 'rtl' : 'ltr'} className="flex-1 bg-slate-50 text-slate-900">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="no-print bg-white border-b border-slate-200 px-6 py-3.5">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-8">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            {t.brand}
          </span>

          <nav className="hidden md:flex items-center gap-6">
            <button
              type="button"
              onClick={() => setSection('pending')}
              className={`text-sm font-medium pb-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                section === 'pending'
                  ? 'border-blue-700 text-slate-900'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.pendingApprovals} ({pendingTeachers.length})
            </button>
            <button
              type="button"
              onClick={() => setSection('directory')}
              className={`text-sm font-medium pb-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                section === 'directory'
                  ? 'border-blue-700 text-slate-900'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.teacherDirectory}
            </button>
            <button
              type="button"
              onClick={() => setSection('activity')}
              className={`text-sm font-medium pb-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                section === 'activity'
                  ? 'border-blue-700 text-slate-900'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.examActivity}
            </button>
            <button
              type="button"
              onClick={() => setSection('builder')}
              className={`text-sm font-medium pb-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                section === 'builder'
                  ? 'border-blue-700 text-slate-900'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              {lang === 'ur' ? 'OMR و پیپر میکر' : 'OMR & Paper Maker'}
            </button>
          </nav>

          <button
            type="button"
            onClick={onSignOut}
            className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {t.signOut}
          </button>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-6 py-8">
        {/* Workspace Context & Toolbar */}
        <div className="no-print flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-6 border-b border-slate-200">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900">
              {lang === 'ur' ? 'ایڈمن کنٹرول پینل' : 'Admin Control Console'}
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              <span>{user.name}</span>
              <span aria-hidden="true"> · </span>
              <span>{user.email}</span>
              <span aria-hidden="true"> · </span>
              <span>Admin</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setSection('builder')}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {lang === 'ur' ? 'OMR شیٹ اور پیپر بنائیں' : 'Create OMR Sheet & Paper'}
            </button>

            <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
              <button
                type="button"
                onClick={() => onChangeLang('en')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  lang === 'en' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                English
              </button>
              <button
                type="button"
                onClick={() => onChangeLang('ur')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  lang === 'ur' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                اردو
              </button>
            </div>

            <button
              type="button"
              onClick={handleDownloadProjectZip}
              disabled={downloadingZip}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              {downloadingZip
                ? lang === 'ur'
                  ? 'تیار ہو رہی ہے...'
                  : 'Preparing ZIP...'
                : lang === 'ur'
                  ? 'پروجیکٹ ZIP ڈاؤن لوڈ کریں'
                  : 'Download Project ZIP'}
            </button>

            <button
              type="button"
              onClick={loadData}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              {lang === 'ur' ? 'ری فریش' : 'Refresh'}
            </button>
          </div>
        </div>

        {/* Mobile / Narrow-Viewport Section Switcher */}
        <div className="no-print flex flex-wrap items-center gap-1.5 pt-4 md:hidden">
          <button
            type="button"
            onClick={() => setSection('pending')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${
              section === 'pending'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-300'
            }`}
          >
            {t.pendingApprovals} ({pendingTeachers.length})
          </button>
          <button
            type="button"
            onClick={() => setSection('directory')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${
              section === 'directory'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-300'
            }`}
          >
            {t.teacherDirectory}
          </button>
          <button
            type="button"
            onClick={() => setSection('activity')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${
              section === 'activity'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-300'
            }`}
          >
            {t.examActivity}
          </button>
          <button
            type="button"
            onClick={() => setSection('builder')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${
              section === 'builder'
                ? 'bg-blue-700 text-white border-blue-700'
                : 'bg-white text-slate-700 border-slate-300'
            }`}
          >
            {lang === 'ur' ? 'OMR و پیپر میکر' : 'OMR & Paper Maker'}
          </button>
        </div>

        {/* Summary Metrics Strip */}
        <div className="no-print grid grid-cols-2 sm:grid-cols-4 gap-4 py-6 border-b border-slate-200">
          <button
            type="button"
            onClick={() => setSection('pending')}
            className="text-left bg-white border border-slate-200 hover:border-slate-300 rounded-xl p-4 transition-colors cursor-pointer"
          >
            <p className="text-xs text-slate-500">{t.pendingApprovals}</p>
            <p className="mt-1 font-mono text-2xl font-semibold text-amber-700 tabular-nums">
              {overview?.pendingTeachers ?? 0}
            </p>
          </button>
          <button
            type="button"
            onClick={() => setSection('directory')}
            className="text-left bg-white border border-slate-200 hover:border-slate-300 rounded-xl p-4 transition-colors cursor-pointer"
          >
            <p className="text-xs text-slate-500">{t.statusApproved}</p>
            <p className="mt-1 font-mono text-2xl font-semibold text-emerald-700 tabular-nums">
              {overview?.approvedTeachers ?? 0}
            </p>
          </button>
          <button
            type="button"
            onClick={() => setSection('activity')}
            className="text-left bg-white border border-slate-200 hover:border-slate-300 rounded-xl p-4 transition-colors cursor-pointer"
          >
            <p className="text-xs text-slate-500">
              {lang === 'ur' ? 'کل امتحانات' : 'Total Exams'}
            </p>
            <p className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
              {overview?.totalExams ?? 0}
            </p>
          </button>
          <button
            type="button"
            onClick={() => setSection('activity')}
            className="text-left bg-white border border-slate-200 hover:border-slate-300 rounded-xl p-4 transition-colors cursor-pointer"
          >
            <p className="text-xs text-slate-500">
              {lang === 'ur' ? 'چیک شدہ پیپرز' : 'Graded Sheets'}
            </p>
            <p className="mt-1 font-mono text-2xl font-semibold text-blue-700 tabular-nums">
              {overview?.totalGradedSheets ?? 0}
            </p>
          </button>
        </div>

        {errorMsg && (
          <div className="mt-6 p-3.5 rounded-lg border border-red-200 bg-red-50 text-red-800 text-xs">
            {errorMsg}
          </div>
        )}

        {/* SECTION 1: PENDING APPROVALS */}
        {section === 'pending' && (
          <section className="mt-6 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">{t.pendingApprovals}</h2>
              <span className="text-xs text-slate-500 tabular-nums">
                {pendingTeachers.length} {lang === 'ur' ? 'درخواستیں' : 'requests'}
              </span>
            </div>

            {loading ? (
              <div className="p-8 text-center text-sm text-slate-500">Loading...</div>
            ) : pendingTeachers.length === 0 ? (
              <div className="p-10 text-center">
                <p className="text-sm font-medium text-slate-700">
                  {lang === 'ur'
                    ? 'کوئی زیر التواء ٹیچر اکاؤنٹ موجود نہیں ہے۔'
                    : 'No pending teacher approvals right now.'}
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  {lang === 'ur'
                    ? 'جب کوئی نیا ٹیچر سائن اپ کرے گا تو یہاں اپروول کے لیے نظر آئے گا۔'
                    : 'New teacher registrations from the sign-up page will appear here for review.'}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <th className="py-3 px-6">{t.fullName}</th>
                      <th className="py-3 px-4">{t.email}</th>
                      <th className="py-3 px-4">{t.assignedClass}</th>
                      <th className="py-3 px-4">{t.assignedSubject}</th>
                      <th className="py-3 px-4">Registered</th>
                      <th className="py-3 px-6 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-sm">
                    {pendingTeachers.map((teacher) => (
                      <tr key={teacher.id} className="hover:bg-slate-50/70">
                        <td className="py-3.5 px-6 font-medium text-slate-900">
                          {teacher.name}
                        </td>
                        <td className="py-3.5 px-4 text-slate-600 text-xs">{teacher.email}</td>
                        <td className="py-3.5 px-4 text-slate-800 text-xs font-medium">
                          {CLASS_LABELS[teacher.assignedClass][lang]}
                        </td>
                        <td className="py-3.5 px-4 text-slate-800 text-xs font-medium">
                          {SUBJECT_LABELS[teacher.assignedSubject][lang]}
                        </td>
                        <td className="py-3.5 px-4 text-slate-500 text-xs tabular-nums">
                          {new Date(teacher.createdAt).toLocaleDateString()}
                        </td>
                        <td className="py-3.5 px-6 text-right">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              disabled={busyId === teacher.id}
                              onClick={() => updateTeacher(teacher.id, { status: 'approved' })}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                              {t.approve}
                            </button>
                            <button
                              type="button"
                              disabled={busyId === teacher.id}
                              onClick={() => updateTeacher(teacher.id, { status: 'rejected' })}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-red-700 bg-white border border-red-300 hover:bg-red-50 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                              {t.reject}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {/* SECTION 2: TEACHER DIRECTORY */}
        {section === 'directory' && (
          <section className="mt-6 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-slate-900">{t.teacherDirectory}</h2>
              <div className="relative w-full sm:w-64">
                <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={lang === 'ur' ? 'تلاش کریں...' : 'Search teacher, class, subject...'}
                  className="w-full ps-9 pe-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                />
              </div>
            </div>

            {filteredTeachers.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                No teacher accounts found.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <th className="py-3 px-6">{t.fullName}</th>
                      <th className="py-3 px-4">{t.email}</th>
                      <th className="py-3 px-4">{t.assignedClass}</th>
                      <th className="py-3 px-4">{t.assignedSubject}</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-6 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-sm">
                    {filteredTeachers.map((teacher) => (
                      <tr key={teacher.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-6 font-medium text-slate-900">
                          {teacher.name}
                        </td>
                        <td className="py-3 px-4 text-slate-600 text-xs">{teacher.email}</td>
                        <td className="py-3 px-4">
                          <select
                            disabled={busyId === teacher.id}
                            value={teacher.assignedClass}
                            onChange={(e) =>
                              updateTeacher(teacher.id, {
                                assignedClass: e.target.value as AcademicClass,
                              })
                            }
                            className="px-2.5 py-1 text-xs border border-slate-300 rounded-md bg-white text-slate-800"
                          >
                            {ACADEMIC_CLASSES.map((cls) => (
                              <option key={cls} value={cls}>
                                {CLASS_LABELS[cls][lang]}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-3 px-4">
                          <select
                            disabled={busyId === teacher.id}
                            value={teacher.assignedSubject}
                            onChange={(e) =>
                              updateTeacher(teacher.id, {
                                assignedSubject: e.target.value as AcademicSubject,
                              })
                            }
                            className="px-2.5 py-1 text-xs border border-slate-300 rounded-md bg-white text-slate-800"
                          >
                            {ACADEMIC_SUBJECTS.map((subj) => (
                              <option key={subj} value={subj}>
                                {SUBJECT_LABELS[subj][lang]}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`text-xs font-semibold ${statusColorClass(teacher.status)}`}
                          >
                            {statusText(teacher.status)}
                          </span>
                        </td>
                        <td className="py-3 px-6 text-right">
                          <div className="inline-flex items-center gap-2">
                            {teacher.status !== 'approved' ? (
                              <button
                                type="button"
                                disabled={busyId === teacher.id}
                                onClick={() => updateTeacher(teacher.id, { status: 'approved' })}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-emerald-700 border border-emerald-300 bg-white hover:bg-emerald-50 rounded-md cursor-pointer whitespace-nowrap"
                              >
                                <Check className="w-3.5 h-3.5" />
                                {teacher.status === 'pending' ? t.approve : t.reactivate}
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={busyId === teacher.id}
                                onClick={() => updateTeacher(teacher.id, { status: 'suspended' })}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-amber-700 border border-amber-300 bg-white hover:bg-amber-50 rounded-md cursor-pointer whitespace-nowrap"
                              >
                                <PauseCircle className="w-3.5 h-3.5" />
                                {t.suspend}
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={busyId === teacher.id}
                              onClick={() => deleteTeacher(teacher.id)}
                              className="p-1.5 text-slate-500 hover:text-red-700 rounded-md hover:bg-red-50 transition-colors cursor-pointer"
                              title={t.delete}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {/* SECTION 3: EXAM ACTIVITY */}
        {section === 'activity' && (
          <section className="mt-6 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h2 className="text-base font-semibold text-slate-900">{t.examActivity}</h2>
            </div>

            {!overview || overview.exams.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                No exams have been created by teachers yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <th className="py-3 px-6">Exam Title</th>
                      <th className="py-3 px-4">Teacher</th>
                      <th className="py-3 px-4">{t.assignedClass}</th>
                      <th className="py-3 px-4">{t.assignedSubject}</th>
                      <th className="py-3 px-4 text-right">{t.totalMcqs}</th>
                      <th className="py-3 px-4 text-right">Graded Papers</th>
                      <th className="py-3 px-6 text-right">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-sm">
                    {overview.exams.map((exam) => (
                      <tr key={exam.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-6 font-medium text-slate-900">{exam.title}</td>
                        <td className="py-3 px-4 text-slate-700 text-xs">{exam.teacherName}</td>
                        <td className="py-3 px-4 text-slate-700 text-xs">
                          {CLASS_LABELS[exam.assignedClass][lang]}
                        </td>
                        <td className="py-3 px-4 text-slate-700 text-xs">
                          {SUBJECT_LABELS[exam.assignedSubject][lang]}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-xs">
                          {exam.totalQuestions}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-xs font-semibold text-blue-700">
                          {exam.gradedCount}
                        </td>
                        <td className="py-3 px-6 text-right text-xs text-slate-500 tabular-nums">
                          {new Date(exam.createdAt).toLocaleDateString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {/* SECTION 4: OMR & QUESTION PAPER BUILDER */}
        {section === 'builder' && <AdminOmrPaperBuilder lang={lang} />}
      </main>
    </div>
  );
}
