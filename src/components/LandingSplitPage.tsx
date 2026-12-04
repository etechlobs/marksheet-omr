import { useState, type FormEvent } from 'react';
import { signInWithPopup, type User as FirebaseUser } from 'firebase/auth';
import {
  CheckCircle2,
  FileCheck2,
  Lock,
  ShieldCheck,
  UserPlus,
  AlertCircle,
  Clock,
  RefreshCw,
  LogOut,
} from 'lucide-react';
import { auth, googleProvider } from '../firebase.ts';
import { registerTeacherProfile } from '../services/firestoreService.ts';
import {
  ACADEMIC_CLASSES,
  ACADEMIC_SUBJECTS,
  type AcademicClass,
  type AcademicSubject,
  type TeacherRecord,
} from '../types.ts';
import { CLASS_LABELS, SUBJECT_LABELS, UI_TEXT, type Language } from '../i18n.ts';
import type { LoginRoleIntent } from '../App.tsx';

interface LandingSplitPageProps {
  lang: Language;
  onChangeLang: (lang: Language) => void;
  fbUser: FirebaseUser | null;
  isAdminUser: boolean;
  teacherProfile: TeacherRecord | null;
  roleIntent: LoginRoleIntent;
  onSetRoleIntent: (intent: LoginRoleIntent) => void;
  onProfileCreated: (profile: TeacherRecord) => void;
  onRefreshProfile: () => Promise<void>;
  onSignOut: () => Promise<void>;
}

type AuthTab = 'teacher-login' | 'admin-login' | 'teacher-signup';

export function LandingSplitPage({
  lang,
  onChangeLang,
  fbUser,
  isAdminUser,
  teacherProfile,
  roleIntent,
  onSetRoleIntent,
  onProfileCreated,
  onRefreshProfile,
  onSignOut,
}: LandingSplitPageProps) {
  const t = UI_TEXT[lang];
  const isRtl = lang === 'ur';

  const [activeTab, setActiveTab] = useState<AuthTab>(
    roleIntent === 'admin' ? 'admin-login' : 'teacher-login'
  );
  const [imgError, setImgError] = useState(false);

  // Teacher registration completion form (after Google Sign-In)
  const [signupName, setSignupName] = useState(fbUser?.displayName || '');
  const [signupClass, setSignupClass] = useState<AcademicClass>('9th Class');
  const [signupSubject, setSignupSubject] = useState<AcademicSubject>('Physics');

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const switchTab = (tab: AuthTab) => {
    setActiveTab(tab);
    setErrorMsg(null);
    setSuccessMsg(null);
  };

  const handleGoogleSignIn = async (intent: 'admin' | 'teacher') => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setLoading(true);
    try {
      onSetRoleIntent(intent);
      const cred = await signInWithPopup(auth, googleProvider);
      if (cred.user && !signupName) {
        setSignupName(cred.user.displayName || '');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Google Sign-In failed.';
      if (!msg.includes('popup-closed-by-user')) {
        setErrorMsg(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleCompleteTeacherSignup = async (e: FormEvent) => {
    e.preventDefault();
    if (!fbUser || !fbUser.email) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    setLoading(true);
    try {
      const created = await registerTeacherProfile({
        uid: fbUser.uid,
        email: fbUser.email,
        name: signupName || fbUser.displayName || 'Teacher',
        assignedClass: signupClass,
        assignedSubject: signupSubject,
      });
      onProfileCreated(created);
      setSuccessMsg(
        lang === 'ur'
          ? 'آپ کا ٹیچر اکاؤنٹ جمع ہو گیا ہے اور ایڈمن کی منظوری کا انتظار ہے۔'
          : 'Teacher registration submitted! Waiting for Admin approval.'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save registration.');
    } finally {
      setLoading(false);
    }
  };

  const needsTeacherRegistration = Boolean(fbUser && !teacherProfile);
  const hasNonApprovedTeacherProfile = Boolean(
    fbUser && teacherProfile && teacherProfile.status !== 'approved'
  );
  const adminDeniedForNonAdmin = Boolean(
    fbUser && !isAdminUser && roleIntent === 'admin'
  );

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className="flex-1 bg-slate-50 text-slate-900 grid grid-cols-1 lg:grid-cols-2"
    >
      {/* LEFT HALF: Complete Software Details */}
      <section className="bg-white border-b lg:border-b-0 lg:border-e border-slate-200 px-6 py-8 sm:px-10 lg:px-14 lg:py-10 flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between gap-4 pb-6 border-b border-slate-200">
            <span className="font-display text-xl font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
              {t.brand}
            </span>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0">
              <button
                type="button"
                onClick={() => onChangeLang('en')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  lang === 'en'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                English
              </button>
              <button
                type="button"
                onClick={() => onChangeLang('ur')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  lang === 'ur'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                اردو
              </button>
            </div>
          </div>

          <div className="mt-7">
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 leading-tight">
              {t.heroTitle}
            </h1>
            <p className="mt-3 text-sm sm:text-base text-slate-600 leading-relaxed">
              {t.heroSubtitle}
            </p>
          </div>

          {!imgError && (
            <div className="mt-6 rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
              <img
                src="/src/assets/images/omr_bubble_sheet_desk_1796180678581.jpg"
                alt="Single-page 4-option MCQ bubble sheet and answer key"
                referrerPolicy="no-referrer"
                onError={() => setImgError(true)}
                className="w-full h-44 sm:h-52 object-cover"
              />
            </div>
          )}

          <div className="mt-7">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
              {t.howItWorks}
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="p-4 rounded-lg border border-slate-200 bg-slate-50/70">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <UserPlus className="w-4 h-4 text-blue-700 shrink-0" />
                  <span>{t.step1Title}</span>
                </div>
                <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">{t.step1Desc}</p>
              </div>

              <div className="p-4 rounded-lg border border-slate-200 bg-slate-50/70">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <ShieldCheck className="w-4 h-4 text-blue-700 shrink-0" />
                  <span>{t.step2Title}</span>
                </div>
                <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">{t.step2Desc}</p>
              </div>

              <div className="p-4 rounded-lg border border-slate-200 bg-slate-50/70">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <FileCheck2 className="w-4 h-4 text-blue-700 shrink-0" />
                  <span>{t.step3Title}</span>
                </div>
                <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">{t.step3Desc}</p>
              </div>

              <div className="p-4 rounded-lg border border-slate-200 bg-slate-50/70">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <CheckCircle2 className="w-4 h-4 text-blue-700 shrink-0" />
                  <span>{t.step4Title}</span>
                </div>
                <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">{t.step4Desc}</p>
              </div>
            </div>
          </div>
        </div>

        <div className="mt-6 pt-5 border-t border-slate-200 flex items-start gap-3">
          <Lock className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
          <div className="text-xs text-slate-600 leading-relaxed">
            <span className="font-semibold text-slate-900">{t.subjectLockTitle}: </span>
            {t.subjectLockDesc}
            <div className="mt-2 text-slate-500">
              <span>9th Class</span>
              <span aria-hidden="true"> · </span>
              <span>10th Class</span>
              <span aria-hidden="true"> · </span>
              <span>1st Year</span>
              <span aria-hidden="true"> · </span>
              <span>2nd Year</span>
              <span aria-hidden="true"> — </span>
              <span>Physics, Chemistry, Biology, Math & more</span>
            </div>
          </div>
        </div>
      </section>

      {/* RIGHT HALF: Admin & Teacher Login / Sign Up (Firebase Google Auth + Approval Gate) */}
      <section className="px-6 py-10 sm:px-12 lg:px-16 flex flex-col justify-center items-center bg-slate-50">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
          {!fbUser && (
            <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg mb-6">
              <button
                type="button"
                onClick={() => switchTab('teacher-login')}
                className={`py-2 px-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap truncate cursor-pointer ${
                  activeTab === 'teacher-login'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.teacherLoginTab}
              </button>
              <button
                type="button"
                onClick={() => switchTab('admin-login')}
                className={`py-2 px-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap truncate cursor-pointer ${
                  activeTab === 'admin-login'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.adminLoginTab}
              </button>
              <button
                type="button"
                onClick={() => switchTab('teacher-signup')}
                className={`py-2 px-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap truncate cursor-pointer ${
                  activeTab === 'teacher-signup'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.teacherSignupTab}
              </button>
            </div>
          )}

          {errorMsg && (
            <div className="mb-5 p-3.5 rounded-lg border border-red-200 bg-red-50 text-red-800 text-xs flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
              <span className="leading-relaxed">{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="mb-5 p-3.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 text-xs flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
              <span className="leading-relaxed">{successMsg}</span>
            </div>
          )}

          {/* SIGNED-IN STATE: Admin Denied Check */}
          {adminDeniedForNonAdmin && (
            <div className="space-y-4">
              <div className="p-4 rounded-lg border border-red-200 bg-red-50 text-xs text-red-800 space-y-1.5">
                <p className="font-semibold">
                  {lang === 'ur' ? 'ایڈمن رسائی دستیاب نہیں' : 'Admin Access Restricted'}
                </p>
                <p>
                  {lang === 'ur'
                    ? `${fbUser?.email} ایڈمن اکاؤنٹ نہیں ہے۔ براہ کرم ایڈمن کے گوگل اکاؤنٹ سے لاگ ان کریں یا ٹیچر کے طور پر رجسٹر ہوں۔`
                    : `${fbUser?.email} does not have Admin permissions. Please sign in with the primary Admin Google account or continue as a Teacher.`}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onSetRoleIntent('teacher')}
                  className="flex-1 py-2.5 px-4 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
                >
                  {lang === 'ur' ? 'ٹیچر کے طور پر جاری رکھیں' : 'Continue as Teacher'}
                </button>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="inline-flex items-center gap-1.5 py-2.5 px-4 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  {t.signOut}
                </button>
              </div>
            </div>
          )}

          {/* SIGNED-IN STATE: Teacher Registration Completion Form */}
          {!adminDeniedForNonAdmin && needsTeacherRegistration && (
            <form onSubmit={handleCompleteTeacherSignup} className="space-y-4">
              <div>
                <h2 className="font-display text-xl font-semibold text-slate-900">
                  {lang === 'ur' ? 'ٹیچر پروفائل مکمل کریں' : 'Complete Teacher Registration'}
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  {lang === 'ur'
                    ? `لاگ ان ای میل: ${fbUser?.email} — اپنی کلاس اور سبجیکٹ منتخب کریں۔`
                    : `Signed in as ${fbUser?.email}. Select your Class & Subject for Admin approval.`}
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {t.fullName}
                </label>
                <input
                  type="text"
                  required
                  value={signupName}
                  onChange={(e) => setSignupName(e.target.value)}
                  placeholder="Prof. Tariq Mahmood"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    {t.assignedClass}
                  </label>
                  <select
                    value={signupClass}
                    onChange={(e) => setSignupClass(e.target.value as AcademicClass)}
                    className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
                  >
                    {ACADEMIC_CLASSES.map((cls) => (
                      <option key={cls} value={cls}>
                        {CLASS_LABELS[cls][lang]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    {t.assignedSubject}
                  </label>
                  <select
                    value={signupSubject}
                    onChange={(e) => setSignupSubject(e.target.value as AcademicSubject)}
                    className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
                  >
                    {ACADEMIC_SUBJECTS.map((subj) => (
                      <option key={subj} value={subj}>
                        {SUBJECT_LABELS[subj][lang]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="submit"
                  disabled={loading}
                  className="flex-1 py-2.5 px-4 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                >
                  {loading ? '...' : t.createTeacherAccount}
                </button>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="py-2.5 px-3.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
                >
                  {t.signOut}
                </button>
              </div>
            </form>
          )}

          {/* SIGNED-IN STATE: Pending / Rejected / Suspended Teacher Gate */}
          {!adminDeniedForNonAdmin && hasNonApprovedTeacherProfile && teacherProfile && (
            <div className="space-y-4">
              <div className="flex items-start gap-3">
                <Clock className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <h2 className="font-display text-lg font-semibold text-slate-900">
                    {teacherProfile.status === 'pending'
                      ? t.statusPending
                      : teacherProfile.status === 'rejected'
                        ? t.statusRejected
                        : t.statusSuspended}
                  </h2>
                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                    {teacherProfile.status === 'pending'
                      ? lang === 'ur'
                        ? 'آپ کی ٹیچر درخواست ایڈمن کے پاس منظوری کے لیے موجود ہے۔ منظوری کے بعد آپ پیپر چیکنگ شروع کر سکیں گے۔'
                        : 'Your teacher account is waiting for Admin approval. Once approved, click Refresh Status below.'
                      : lang === 'ur'
                        ? 'آپ کا ٹیچر اکاؤنٹ فی الحال فعال نہیں ہے۔ براہ کرم ایڈمن سے رابطہ کریں۔'
                        : 'Your teacher account is currently not active. Please contact your institution Admin.'}
                  </p>
                </div>
              </div>

              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 space-y-1">
                <div>
                  <span className="text-slate-500">{t.fullName}:</span>{' '}
                  <span className="font-semibold">{teacherProfile.name}</span>
                </div>
                <div>
                  <span className="text-slate-500">{t.email}:</span>{' '}
                  <span className="font-medium">{teacherProfile.email}</span>
                </div>
                <div>
                  <span className="text-slate-500">{t.lockedScope}:</span>{' '}
                  <span className="font-semibold text-blue-700">
                    {CLASS_LABELS[teacherProfile.assignedClass][lang]} ·{' '}
                    {SUBJECT_LABELS[teacherProfile.assignedSubject][lang]}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onRefreshProfile}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-4 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  {lang === 'ur' ? 'اسٹیٹس چیک کریں' : 'Refresh Status'}
                </button>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="inline-flex items-center gap-1.5 py-2.5 px-4 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  {t.signOut}
                </button>
              </div>
            </div>
          )}

          {/* SIGNED-OUT STATE: TAB 1 & TAB 3 TEACHER GOOGLE SIGN-IN / SIGN-UP */}
          {!fbUser && (activeTab === 'teacher-login' || activeTab === 'teacher-signup') && (
            <div className="space-y-5">
              <div>
                <h2 className="font-display text-xl font-semibold text-slate-900">
                  {activeTab === 'teacher-signup' ? t.teacherSignupTab : t.teacherLoginTab}
                </h2>
                <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
                  {activeTab === 'teacher-signup'
                    ? lang === 'ur'
                      ? 'اپنے گوگل اکاؤنٹ سے سائن اپ کریں اور اپنی کلاس و سبجیکٹ منتخب کر کے ایڈمن اپروول کے لیے بھیجیں۔'
                      : 'Sign up with your Google account, choose your Class & Subject, and submit for Admin approval.'
                    : lang === 'ur'
                      ? 'اپروو شدہ ٹیچر اپنے مختص سبجیکٹ اور کلاس کے پیپرز چیک کرنے کے لیے گوگل اکاؤنٹ سے لاگ ان کریں۔'
                      : 'Sign in with Google to upload Answer Keys and grade student MCQ sheets for your assigned Class & Subject.'}
                </p>
              </div>

              <button
                type="button"
                disabled={loading}
                onClick={() => handleGoogleSignIn('teacher')}
                className="w-full py-3 px-4 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer flex items-center justify-center gap-2.5"
              >
                <span>
                  {loading
                    ? '...'
                    : activeTab === 'teacher-signup'
                      ? lang === 'ur'
                        ? 'گوگل سے نیا ٹیچر اکاؤنٹ بنائیں'
                        : 'Continue with Google to Register'
                      : lang === 'ur'
                        ? 'گوگل سے ٹیچر لاگ ان کریں'
                        : 'Sign in with Google (Teacher)'}
                </span>
              </button>

              <p className="text-[11px] text-slate-500 text-center leading-relaxed">
                {lang === 'ur'
                  ? 'تمام ڈیٹا اور تصاویر محفوظ طریقے سے Cloud Firestore میں محفوظ ہوتی ہیں۔'
                  : 'All teacher accounts, answer keys, and graded sheets are securely saved in Cloud Firestore.'}
              </p>
            </div>
          )}

          {/* SIGNED-OUT STATE: TAB 2 ADMIN GOOGLE SIGN-IN */}
          {!fbUser && activeTab === 'admin-login' && (
            <div className="space-y-5">
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="w-5 h-5 text-blue-700 shrink-0 mt-0.5" />
                <div>
                  <h2 className="font-display text-xl font-semibold text-slate-900">
                    {t.adminLoginTab}
                  </h2>
                  <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                    {lang === 'ur'
                      ? 'ایڈمن اپنے گوگل اکاؤنٹ سے لاگ ان کر کے نئے ٹیچر اکاؤنٹس کو اپروو، OMR شیٹس تیار اور نگرانی کر سکتا ہے۔'
                      : 'Sign in with the Admin Google account to approve teacher registrations, create OMR sheets, and export project archives.'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={loading}
                onClick={() => handleGoogleSignIn('admin')}
                className="w-full py-3 px-4 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
              >
                {loading
                  ? '...'
                  : lang === 'ur'
                    ? 'گوگل سے ایڈمن لاگ ان کریں'
                    : 'Sign in with Google (Admin)'}
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
