import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, signOut, type User as FirebaseUser } from 'firebase/auth';
import { auth } from './firebase.ts';
import {
  checkIsAdmin,
  fetchTeacherProfile,
} from './services/firestoreService.ts';
import type { AuthUser, TeacherRecord } from './types.ts';
import type { Language } from './i18n.ts';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { LandingSplitPage } from './components/LandingSplitPage.tsx';
import { AdminDashboard } from './components/AdminDashboard.tsx';
import { TeacherDashboard } from './components/TeacherDashboard.tsx';

export type LoginRoleIntent = 'auto' | 'admin' | 'teacher';

export default function App() {
  const [lang, setLang] = useState<Language>('en');
  const [authReady, setAuthReady] = useState(false);
  const [fbUser, setFbUser] = useState<FirebaseUser | null>(null);
  const [isAdminUser, setIsAdminUser] = useState(false);
  const [teacherProfile, setTeacherProfile] = useState<TeacherRecord | null>(null);
  const [roleIntent, setRoleIntent] = useState<LoginRoleIntent>('auto');
  const [authLoadingProfile, setAuthLoadingProfile] = useState(false);

  const loadUserRoles = useCallback(async (user: FirebaseUser | null) => {
    if (!user) {
      setIsAdminUser(false);
      setTeacherProfile(null);
      setAuthReady(true);
      return;
    }

    setAuthLoadingProfile(true);
    try {
      const [adminFlag, teacherDoc] = await Promise.all([
        checkIsAdmin(user.uid, user.email, user.emailVerified),
        fetchTeacherProfile(user.uid),
      ]);
      setIsAdminUser(adminFlag);
      setTeacherProfile(teacherDoc);
    } catch (err) {
      console.error('Error loading user profile:', err);
    } finally {
      setAuthLoadingProfile(false);
      setAuthReady(true);
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFbUser(user);
      void loadUserRoles(user);
    });
    return () => unsub();
  }, [loadUserRoles]);

  const handleSignOut = async () => {
    setRoleIntent('auto');
    setTeacherProfile(null);
    setIsAdminUser(false);
    await signOut(auth);
  };

  const refreshProfile = async () => {
    if (fbUser) {
      await loadUserRoles(fbUser);
    }
  };

  const showAdminDashboard =
    Boolean(fbUser) &&
    isAdminUser &&
    (roleIntent === 'admin' || (roleIntent === 'auto' && !teacherProfile));

  const showTeacherDashboard =
    Boolean(fbUser) &&
    !showAdminDashboard &&
    teacherProfile?.status === 'approved';

  const adminAuthUser: AuthUser | null =
    fbUser && showAdminDashboard
      ? {
          id: fbUser.uid,
          role: 'admin',
          name: fbUser.displayName || 'Admin',
          email: fbUser.email || '',
        }
      : null;

  const teacherAuthUser: AuthUser | null =
    fbUser && teacherProfile && showTeacherDashboard
      ? {
          id: fbUser.uid,
          role: 'teacher',
          name: teacherProfile.name,
          email: teacherProfile.email,
          assignedClass: teacherProfile.assignedClass,
          assignedSubject: teacherProfile.assignedSubject,
          status: teacherProfile.status,
        }
      : null;

  return (
    <ErrorBoundary>
      <div className="min-h-screen flex flex-col bg-slate-50">
        <div className="flex-1 flex flex-col">
          {!authReady || authLoadingProfile ? (
            <div className="flex-1 flex items-center justify-center p-8 text-sm text-slate-500">
              {lang === 'ur' ? 'لوڈ ہو رہا ہے...' : 'Connecting to MarkSheet OMR...'}
            </div>
          ) : showAdminDashboard && adminAuthUser ? (
            <AdminDashboard
              user={adminAuthUser}
              lang={lang}
              onChangeLang={setLang}
              onSignOut={handleSignOut}
            />
          ) : showTeacherDashboard && teacherAuthUser ? (
            <TeacherDashboard
              user={teacherAuthUser}
              lang={lang}
              onChangeLang={setLang}
              onSignOut={handleSignOut}
            />
          ) : (
            <LandingSplitPage
              lang={lang}
              onChangeLang={setLang}
              fbUser={fbUser}
              isAdminUser={isAdminUser}
              teacherProfile={teacherProfile}
              roleIntent={roleIntent}
              onSetRoleIntent={setRoleIntent}
              onProfileCreated={(created) => setTeacherProfile(created)}
              onRefreshProfile={refreshProfile}
              onSignOut={handleSignOut}
            />
          )}
        </div>

        <footer className="border-t border-slate-200 bg-white px-6 py-3 text-center text-xs text-slate-600">
          <span>Developed by </span>
          <span className="font-semibold text-slate-900">Muhammad Asim Khan</span>
          <span aria-hidden="true"> · </span>
          <a
            href="tel:03165552001"
            className="font-mono font-semibold text-blue-700 hover:underline tabular-nums"
          >
            03165552001
          </a>
        </footer>
      </div>
    </ErrorBoundary>
  );
}
