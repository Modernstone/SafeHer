import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  auth,
  db,
  formatFirestoreTimestamp,
  handleFirestoreError,
  OperationType,
  signInWithGoogle,
  signOutUser,
} from '../lib/firebase';
import type { RetentionPolicy, UserPrivateInfo, UserProfile, UserRole } from '../types/platform';
import { clampString, isValidPhone } from '../utils/validation';

const BOOTSTRAP_ADMIN_EMAIL = 'vishupatel9766@gmail.com';

interface AuthContextValue {
  authReady: boolean;
  user: User | null;
  profile: UserProfile | null;
  privateInfo: UserPrivateInfo | null;
  isAdmin: boolean;
  authError: string | null;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
  updateProfilePreferences: (updates: {
    displayName?: string;
    city?: string;
    trackingConsent?: boolean;
    retentionPolicy?: RetentionPolicy;
    role?: 'user' | 'provider';
  }) => Promise<void>;
  updatePrivateInfo: (updates: { phone?: string; emergencyNote?: string }) => Promise<void>;
  getIdToken: () => Promise<string | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [privateInfo, setPrivateInfo] = useState<UserPrivateInfo | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const loadUserRecords = useCallback(async (firebaseUser: User) => {
    const uid = firebaseUser.uid;
    const isBootstrapAdmin =
      firebaseUser.email === BOOTSTRAP_ADMIN_EMAIL && firebaseUser.emailVerified;

    const userDocRef = doc(db, 'users', uid);
    let userSnap;
    try {
      userSnap = await getDoc(userDocRef);
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `users/${uid}`);
    }

    if (!userSnap.exists()) {
      const displayName = clampString(firebaseUser.displayName || 'Aashraya Member', 80);
      const initialRole: UserRole = isBootstrapAdmin ? 'admin' : 'user';
      try {
        await setDoc(userDocRef, {
          uid,
          displayName,
          role: initialRole,
          city: 'Bengaluru',
          trackingConsent: false,
          retentionPolicy: '7d',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        userSnap = await getDoc(userDocRef);
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `users/${uid}`);
      }
    }

    const data = userSnap.data();
    const resolvedProfile: UserProfile = {
      uid,
      displayName: String(data?.displayName || firebaseUser.displayName || 'Aashraya Member'),
      role: (data?.role as UserRole) || 'user',
      city: String(data?.city || 'Bengaluru'),
      trackingConsent: Boolean(data?.trackingConsent),
      retentionPolicy: (data?.retentionPolicy as RetentionPolicy) || '7d',
      createdAt: formatFirestoreTimestamp(data?.createdAt),
      updatedAt: formatFirestoreTimestamp(data?.updatedAt),
    };
    setProfile(resolvedProfile);

    // Check admin status from admins/{uid} or verified bootstrap email
    let adminFlag = isBootstrapAdmin || resolvedProfile.role === 'admin';
    if (!adminFlag) {
      try {
        const adminSnap = await getDoc(doc(db, 'admins', uid));
        if (adminSnap.exists()) {
          adminFlag = true;
        }
      } catch {
        // Non-admin read may fail safely if not admin
      }
    }
    setIsAdmin(adminFlag);

    // Load or initialize strictly isolated PII record
    const privateDocRef = doc(db, 'users', uid, 'private', 'profile');
    let privateSnap;
    try {
      privateSnap = await getDoc(privateDocRef);
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `users/${uid}/private/profile`);
    }

    if (!privateSnap.exists()) {
      const email = clampString(firebaseUser.email || 'user@aashraya.local', 120);
      try {
        await setDoc(privateDocRef, {
          uid,
          email,
          updatedAt: serverTimestamp(),
        });
        privateSnap = await getDoc(privateDocRef);
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `users/${uid}/private/profile`);
      }
    }

    const pData = privateSnap.data();
    setPrivateInfo({
      uid,
      email: String(pData?.email || firebaseUser.email || ''),
      phone: pData?.phone ? String(pData.phone) : undefined,
      emergencyNote: pData?.emergencyNote ? String(pData.emergencyNote) : undefined,
      updatedAt: formatFirestoreTimestamp(pData?.updatedAt),
    });
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      setAuthError(null);
      if (firebaseUser) {
        try {
          await loadUserRecords(firebaseUser);
        } catch (err) {
          setAuthError(err instanceof Error ? err.message : 'Unable to load user profile.');
        }
      } else {
        setProfile(null);
        setPrivateInfo(null);
        setIsAdmin(false);
      }
      setAuthReady(true);
    });
    return unsubscribe;
  }, [loadUserRecords]);

  const signIn = useCallback(async () => {
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in was cancelled or failed.');
    }
  }, []);

  const signOut = useCallback(async () => {
    await signOutUser();
    setProfile(null);
    setPrivateInfo(null);
    setIsAdmin(false);
  }, []);

  const updateProfilePreferences = useCallback(
    async (updates: {
      displayName?: string;
      city?: string;
      trackingConsent?: boolean;
      retentionPolicy?: RetentionPolicy;
      role?: 'user' | 'provider';
    }) => {
      if (!user || !profile) return;
      const nextDisplayName = clampString(updates.displayName ?? profile.displayName, 80);
      const nextCity = clampString(updates.city ?? profile.city, 60);
      const nextConsent = updates.trackingConsent ?? profile.trackingConsent;
      const nextRetention = updates.retentionPolicy ?? profile.retentionPolicy;
      const nextRole =
        profile.role === 'admin'
          ? 'admin'
          : updates.role ?? (profile.role === 'provider' ? 'provider' : 'user');

      const ref = doc(db, 'users', user.uid);
      try {
        const payload: Record<string, unknown> = {
          displayName: nextDisplayName,
          city: nextCity,
          trackingConsent: nextConsent,
          retentionPolicy: nextRetention,
          updatedAt: serverTimestamp(),
        };
        if (profile.role !== 'admin') {
          payload.role = nextRole;
        }
        await updateDoc(ref, payload);
        setProfile((prev) =>
          prev
            ? {
                ...prev,
                displayName: nextDisplayName,
                city: nextCity,
                trackingConsent: nextConsent,
                retentionPolicy: nextRetention,
                role: nextRole,
                updatedAt: new Date().toISOString(),
              }
            : null
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
      }
    },
    [user, profile]
  );

  const updatePrivateInfo = useCallback(
    async (updates: { phone?: string; emergencyNote?: string }) => {
      if (!user || !privateInfo) return;
      const payload: Record<string, unknown> = {
        email: privateInfo.email,
        updatedAt: serverTimestamp(),
      };
      if (updates.phone !== undefined && updates.phone.trim() !== '') {
        if (!isValidPhone(updates.phone)) {
          throw new Error('Phone number must be 7 to 20 digits.');
        }
        payload.phone = clampString(updates.phone, 20);
      } else if (privateInfo.phone) {
        payload.phone = privateInfo.phone;
      }

      if (updates.emergencyNote !== undefined) {
        payload.emergencyNote = clampString(updates.emergencyNote, 300);
      } else if (privateInfo.emergencyNote !== undefined) {
        payload.emergencyNote = privateInfo.emergencyNote;
      }

      const ref = doc(db, 'users', user.uid, 'private', 'profile');
      try {
        await updateDoc(ref, payload);
        setPrivateInfo((prev) =>
          prev
            ? {
                ...prev,
                phone: typeof payload.phone === 'string' ? payload.phone : prev.phone,
                emergencyNote:
                  typeof payload.emergencyNote === 'string'
                    ? payload.emergencyNote
                    : prev.emergencyNote,
                updatedAt: new Date().toISOString(),
              }
            : null
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}/private/profile`);
      }
    },
    [user, privateInfo]
  );

  const getIdToken = useCallback(async () => {
    if (!user) return null;
    return user.getIdToken();
  }, [user]);

  return (
    <AuthContext.Provider
      value={{
        authReady,
        user,
        profile,
        privateInfo,
        isAdmin,
        authError,
        signIn,
        signOut,
        updateProfilePreferences,
        updatePrivateInfo,
        getIdToken,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
