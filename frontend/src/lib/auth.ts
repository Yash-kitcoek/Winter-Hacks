// Auth context and hook. The provider (Cognito or local demo) lives in AuthProvider.tsx.
import { createContext, useContext } from 'react';

export interface User {
  username: string;
  userId: string;
  role?: string;
  roles?: string[];
}

export interface AuthContextType {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  getToken: () => Promise<string | undefined>;
}

export const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
