// What each role sees in the UI. The backend still enforces every permission; this only hides what a role can't use.
export type Role = 'COORDINATOR' | 'DONATION_CENTRE' | 'SHELTER' | 'VOLUNTEER';

const ALL: Role[] = ['COORDINATOR', 'DONATION_CENTRE', 'SHELTER', 'VOLUNTEER'];

// Longest matching prefix wins, so /inventory/new is stricter than /inventory.
const ACCESS: Record<string, Role[]> = {
  '/dashboard': ALL,
  '/coldwave': ['COORDINATOR', 'DONATION_CENTRE', 'SHELTER'],
  '/dispatch': ['COORDINATOR', 'DONATION_CENTRE', 'VOLUNTEER'],
  '/simulator': ['COORDINATOR'],
  '/inventory': ['COORDINATOR', 'DONATION_CENTRE', 'VOLUNTEER'],
  '/inventory/new': ['DONATION_CENTRE'],
  '/requests': ['COORDINATOR', 'DONATION_CENTRE', 'SHELTER'],
  '/requests/new': ['SHELTER'],
  '/deliveries': ['COORDINATOR', 'SHELTER', 'VOLUNTEER'], // GET /deliveries/my rejects donation centres
};

const LABELS: Record<string, Partial<Record<Role, string>>> = {
  '/inventory': { DONATION_CENTRE: 'My stock', VOLUNTEER: 'Find stock' },
  '/requests': { SHELTER: 'My requests' },
  '/deliveries': { SHELTER: 'Incoming deliveries', VOLUNTEER: 'My pickups' },
};

export function canAccess(path: string, roles: string[] = []): boolean {
  const key = Object.keys(ACCESS)
    .filter((p) => path === p || path.startsWith(p + '/'))
    .sort((a, b) => b.length - a.length)[0];
  if (!key) return true; // unlisted paths (e.g. /) are not role-gated
  return ACCESS[key].some((r) => roles.includes(r));
}

export function labelFor(path: string, fallback: string, roles: string[] = []): string {
  const byRole = LABELS[path];
  const role = roles.find((r) => byRole?.[r as Role]) as Role | undefined;
  return (role && byRole?.[role]) || fallback;
}

export const hasRole = (roles: string[] | undefined, role: Role) => !!roles?.includes(role);
