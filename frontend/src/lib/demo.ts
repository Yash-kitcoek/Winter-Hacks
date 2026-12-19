// Local demo mode (VITE_DEMO_MODE=true): pick a role instead of Cognito sign-in.
// Talks only to backend/local-server.mjs, which accepts these unsigned tokens. Never enable in a hosted build.
export const DEMO_MODE = import.meta.env.VITE_DEMO_MODE === 'true';

export interface DemoUser {
  sub: string;
  label: string;
  role: 'COORDINATOR' | 'DONATION_CENTRE' | 'SHELTER' | 'VOLUNTEER';
}

// ids match the records created by backend/seed-demo.mjs
export const DEMO_USERS: DemoUser[] = [
  { sub: 'coordinator', label: 'Relief Coordinator', role: 'COORDINATOR' },
  { sub: 'centre-delhi', label: 'Delhi Central Donation Centre', role: 'DONATION_CENTRE' },
  { sub: 'shelter-old-delhi', label: 'Old Delhi Night Shelter', role: 'SHELTER' },
  { sub: 'shelter-kashmere', label: 'Kashmere Gate Shelter', role: 'SHELTER' },
  { sub: 'volunteer-asha', label: 'Asha (volunteer)', role: 'VOLUNTEER' },
  { sub: 'volunteer-ravi', label: 'Ravi (volunteer)', role: 'VOLUNTEER' },
];

// sessionStorage, so two browser windows can be two different users
const KEY = 'winteraid-demo-user';

export function getDemoUser(): DemoUser | null {
  const sub = sessionStorage.getItem(KEY);
  return DEMO_USERS.find((u) => u.sub === sub) ?? null;
}

export function setDemoUser(sub: string | null) {
  if (sub) sessionStorage.setItem(KEY, sub);
  else sessionStorage.removeItem(KEY);
}

export function demoToken(): string | undefined {
  const u = getDemoUser();
  if (!u) return undefined;
  const json = JSON.stringify({ sub: u.sub, groups: [u.role] });
  return 'demo.' + btoa(json).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
