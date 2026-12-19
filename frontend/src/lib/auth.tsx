import { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { Amplify } from 'aws-amplify';
import { signIn, signOut, getCurrentUser, fetchAuthSession, SignInInput } from 'aws-amplify/auth';
import { DEMO_MODE, getDemoUser, setDemoUser, demoToken } from './demo';

// Configure Amplify
Amplify.configure({
  Auth: {
    Cognito: {
      userPoolId: import.meta.env.VITE_USER_POOL_ID || '',
      userPoolClientId: import.meta.env.VITE_USER_POOL_CLIENT_ID || '',
      loginWith: {
        email: true
      }
    }
  }
});

interface User {
  username: string;
  userId: string;
  role?: string;
  roles?: string[];
}

function extractRoles(rawGroups: unknown): string[] {
  if (Array.isArray(rawGroups)) {
    return rawGroups.map(String).filter(Boolean);
  }
  if (typeof rawGroups === 'string') {
    return rawGroups.replace(/[[\]"]/g, '').split(/[ ,]+/).filter(Boolean);
  }
  return [];
}

interface AuthContextType {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  getToken: () => Promise<string | undefined>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    checkAuth();
  }, []);

  async function checkAuth() {
    if (DEMO_MODE) {
      const u = getDemoUser();
      setUser(u ? { username: u.label, userId: u.sub, role: u.role, roles: [u.role] } : null);
      setLoading(false);
      return;
    }
    try {
      const currentUser = await getCurrentUser();
      const session = await fetchAuthSession();
      const rawGroups = session.tokens?.idToken?.payload?.['cognito:groups'];
      const roles = extractRoles(rawGroups);
      setUser({
        username: currentUser.username,
        userId: currentUser.userId,
        role: roles[0],
        roles,
      });
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }

  async function login(email: string, password: string) {
    if (DEMO_MODE) {
      setDemoUser(email); // email holds the demo user id in demo mode
      await checkAuth();
      return;
    }
    const input: SignInInput = {
      username: email,
      password,
    };
    await signIn(input);
    await checkAuth();
  }

  async function logout() {
    if (DEMO_MODE) {
      setDemoUser(null);
      setUser(null);
      return;
    }
    await signOut();
    setUser(null);
  }

  async function getToken() {
    if (DEMO_MODE) return demoToken();
    try {
      const session = await fetchAuthSession();
      return session.tokens?.idToken?.toString();
    } catch {
      return undefined;
    }
  }

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, getToken }}>
      {children}
    </AuthContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components -- hook shares context with provider
export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
