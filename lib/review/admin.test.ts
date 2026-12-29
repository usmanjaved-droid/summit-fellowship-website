import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

/**
 * A stand-in for the Supabase client: from(table) gives a chain whose every call (select, eq,
 * insert, update, maybeSingle) returns the chain, and awaiting it gives the response configured for
 * that table and operation. Every call is recorded so tests can check what was written.
 */
type Res = { data?: unknown; error?: { code?: string; message: string } | null };

const state = vi.hoisted(() => ({
  reviewer: null as null | { id: string; name: string; isAdmin: boolean },
  responses: {} as Record<string, Res>,
  calls: [] as { table: string; op: string; args: unknown[] }[],
  rpc: { data: true, error: null } as Res,
  auth: {
    createUser: vi.fn(),
    deleteUser: vi.fn(),
    updateUserById: vi.fn(),
  },
}));

function chain(table: string) {
  let op = 'select';
  const q: Record<string, unknown> = {};
  for (const m of ['select', 'eq', 'insert', 'update', 'delete', 'maybeSingle', 'order', 'limit']) {
    q[m] = (...args: unknown[]) => {
      if (m === 'insert' || m === 'update' || m === 'delete') op = m;
      state.calls.push({ table, op: m, args });
      return q;
    };
  }
  q.then = (resolve: (r: Res) => unknown) => {
    const r = state.responses[`${table}.${op}`] ?? { data: [], error: null };
    return Promise.resolve({ data: r.data ?? null, error: r.error ?? null }).then(resolve);
  };
  return q;
}

vi.mock('./supabase', () => ({
  getReviewer: async () => state.reviewer,
  createReviewClient: async () => ({
    from: (table: string) => chain(table),
    rpc: async (name: string, args: unknown) => {
      state.calls.push({ table: 'rpc', op: name, args: [args] });
      return { data: state.rpc.data ?? null, error: state.rpc.error ?? null };
    },
  }),
  createAdminClient: () => ({ auth: { admin: state.auth } }),
}));

import {
  ACCOUNT_EXISTS,
  ADMINS_ONLY,
  ALREADY_ADMIN,
  CANNOT_RESET_ADMIN,
  ADMIN_UNAVAILABLE,
  CANNOT_REMOVE_ADMIN,
  CANNOT_REMOVE_SELF,
  DUPLICATE_EMAIL,
  HAS_APPLICATIONS,
  NOTHING_TO_ASSIGN,
  NO_REVIEWERS,
  SAME_REVIEWER,
  SECRET_MISSING,
  TOO_MANY,
  UNKNOWN_TARGET,
  addReviewer,
  makeAdmin,
  moveApplication,
  removeReviewer,
  resetPassword,
  runAssignment,
  setDeadline,
  setLocked,
  setReviewing,
} from './admin';
import { EMAIL_INVALID } from './input';

const ADMIN = { id: 'admin', name: 'Owner', isAdmin: true };
const UUID_A = '3f1c2b4a-1d2e-4f5a-9b8c-7d6e5f4a3b2c';
const UUID_B = '4f1c2b4a-1d2e-4f5a-9b8c-7d6e5f4a3b2c';
const inserts = (table: string) => state.calls.filter((c) => c.table === table && c.op === 'insert').map((c) => c.args[0]);

beforeEach(() => {
  state.reviewer = ADMIN;
  state.responses = {};
  state.calls = [];
  state.rpc = { data: true, error: null };
  state.auth.createUser.mockReset().mockResolvedValue({ data: { user: { id: 'new-user' } }, error: null });
  state.auth.deleteUser.mockReset().mockResolvedValue({ data: {}, error: null });
  state.auth.updateUserById.mockReset().mockResolvedValue({ data: { user: { id: 'u' } }, error: null });
  vi.stubEnv('SUPABASE_SECRET_KEY', 'test-secret');
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('every admin action', () => {
  const actions: [string, () => Promise<unknown>][] = [
    ['addReviewer', () => addReviewer({ name: 'Sara', email: 'sara@example.org' })],
    ['resetPassword', () => resetPassword(UUID_A)],
    ['removeReviewer', () => removeReviewer(UUID_A)],
    ['runAssignment', () => runAssignment()],
    ['moveApplication', () => moveApplication(UUID_A, UUID_B)],
    ['setLocked', () => setLocked(true)],
    ['setDeadline', () => setDeadline('15 January 2027')],
    ['setReviewing', () => setReviewing(UUID_A, false)],
    ['makeAdmin', () => makeAdmin(UUID_A)],
  ];
  for (const [name, run] of actions) {
    it(`${name} refuses a reviewer who is not the admin, and a signed-out caller`, async () => {
      state.reviewer = { id: 'r', name: 'Reviewer', isAdmin: false };
      expect(await run()).toEqual({ ok: false, error: ADMINS_ONLY });
      state.reviewer = null;
      expect(await run()).toEqual({ ok: false, error: ADMINS_ONLY });
      expect(state.calls).toEqual([]);
      expect(state.auth.createUser).not.toHaveBeenCalled();
      expect(state.auth.updateUserById).not.toHaveBeenCalled();
      expect(state.auth.deleteUser).not.toHaveBeenCalled();
    });
  }
});

describe('addReviewer', () => {
  it('creates a confirmed login with a generated password and stores the lowercased email', async () => {
    const r = await addReviewer({ name: ' Sara Khan ', email: ' Sara@Example.ORG ' });
    expect(r).toMatchObject({ ok: true, name: 'Sara Khan', email: 'sara@example.org' });
    const password = (r as { password: string }).password;
    expect(password).toHaveLength(14);
    expect(state.auth.createUser).toHaveBeenCalledWith({ email: 'sara@example.org', password, email_confirm: true });
    expect(inserts('review_reviewers')).toEqual([{ name: 'Sara Khan', email: 'sara@example.org', user_id: 'new-user', is_admin: false }]);
  });

  it('refuses a bad email before touching anything', async () => {
    expect(await addReviewer({ name: 'Sara', email: 'nope' })).toEqual({ ok: false, error: EMAIL_INVALID });
    expect(state.auth.createUser).not.toHaveBeenCalled();
  });

  it('refuses a duplicate email', async () => {
    state.responses['review_reviewers.select'] = { data: [{ email: 'sara@example.org', is_admin: false }] };
    expect(await addReviewer({ name: 'Sara', email: 'SARA@example.org' })).toEqual({ ok: false, error: DUPLICATE_EMAIL });
    expect(state.auth.createUser).not.toHaveBeenCalled();
  });

  it('refuses a seventh reviewer (the admin does not count)', async () => {
    const six = Array.from({ length: 6 }, (_, i) => ({ email: `r${i}@example.org`, is_admin: false }));
    state.responses['review_reviewers.select'] = { data: [...six, { email: 'owner@example.org', is_admin: true }] };
    expect(await addReviewer({ name: 'Seven', email: 'seven@example.org' })).toEqual({ ok: false, error: TOO_MANY });
    state.responses['review_reviewers.select'] = { data: [...six.slice(1), { email: 'owner@example.org', is_admin: true }] };
    expect(await addReviewer({ name: 'Six', email: 'six@example.org' })).toMatchObject({ ok: true });
  });

  it('says the secret key is missing when it is not set', async () => {
    vi.stubEnv('SUPABASE_SECRET_KEY', '');
    expect(await addReviewer({ name: 'Sara', email: 'sara@example.org' })).toEqual({ ok: false, error: SECRET_MISSING });
    expect(inserts('review_reviewers')).toEqual([]);
  });

  it('explains when the email already has a login account', async () => {
    state.auth.createUser.mockResolvedValue({ data: { user: null }, error: { code: 'email_exists', message: 'exists' } });
    expect(await addReviewer({ name: 'Sara', email: 'sara@example.org' })).toEqual({ ok: false, error: ACCOUNT_EXISTS });
    expect(inserts('review_reviewers')).toEqual([]);
  });

  it('removes the new login when the reviewer row cannot be stored (no orphan accounts)', async () => {
    state.responses['review_reviewers.insert'] = { error: { code: '42501', message: 'denied' } };
    expect(await addReviewer({ name: 'Sara', email: 'sara@example.org' })).toEqual({ ok: false, error: ADMIN_UNAVAILABLE });
    expect(state.auth.deleteUser).toHaveBeenCalledWith('new-user');
  });

  it('never logs the password', async () => {
    state.responses['review_reviewers.insert'] = { error: { code: 'XX000', message: 'boom' } };
    await addReviewer({ name: 'Sara', email: 'sara@example.org' });
    const password = state.auth.createUser.mock.calls[0][0].password as string;
    const logged = JSON.stringify((console.error as unknown as { mock: { calls: unknown[] } }).mock.calls);
    expect(logged).not.toContain(password);
  });
});

describe('resetPassword', () => {
  it('sets a new generated password on the reviewer login', async () => {
    state.responses['review_reviewers.select'] = { data: { id: UUID_A, user_id: 'user-a', is_admin: false } };
    const r = await resetPassword(UUID_A);
    expect(r).toMatchObject({ ok: true });
    const password = (r as { password: string }).password;
    expect(password).toHaveLength(14);
    expect(state.auth.updateUserById).toHaveBeenCalledWith('user-a', { password });
  });

  it('refuses another admin, unknown ids and a missing secret key', async () => {
    state.responses['review_reviewers.select'] = { data: { id: UUID_A, user_id: 'other-admin', is_admin: true } };
    expect(await resetPassword(UUID_A)).toEqual({ ok: false, error: CANNOT_RESET_ADMIN });
    expect(await resetPassword('not-a-uuid')).toMatchObject({ ok: false });
    state.responses['review_reviewers.select'] = { data: { id: UUID_A, user_id: 'user-a', is_admin: false } };
    vi.stubEnv('SUPABASE_SECRET_KEY', '');
    expect(await resetPassword(UUID_A)).toEqual({ ok: false, error: SECRET_MISSING });
    expect(state.auth.updateUserById).not.toHaveBeenCalled();
  });
});

describe('resetPassword for admins', () => {
  it('lets an admin reset their own password', async () => {
    state.reviewer = { ...ADMIN, id: UUID_A };
    state.responses['review_reviewers.select'] = { data: { id: UUID_A, user_id: 'me', is_admin: true } };
    const r = await resetPassword(UUID_A);
    expect(r).toMatchObject({ ok: true });
    expect(state.auth.updateUserById).toHaveBeenCalledWith('me', { password: (r as { password: string }).password });
  });

  it("never resets another admin's password", async () => {
    state.reviewer = { ...ADMIN, id: UUID_B };
    state.responses['review_reviewers.select'] = { data: { id: UUID_A, user_id: 'other', is_admin: true } };
    expect(await resetPassword(UUID_A)).toEqual({ ok: false, error: CANNOT_RESET_ADMIN });
    expect(state.auth.updateUserById).not.toHaveBeenCalled();
  });
});

describe('setReviewing', () => {
  beforeEach(() => {
    state.responses['review_reviewers.select'] = { data: { id: UUID_A, name: 'Sara Khan' } };
  });

  it('calls the database function and reports how many went back to unassigned', async () => {
    state.rpc = { data: 3, error: null };
    expect(await setReviewing(UUID_A, false)).toEqual({ ok: true, unassigned: 3 });
    expect(state.calls).toContainEqual({ table: 'rpc', op: 'review_set_reviewing', args: [{ p_reviewer_id: UUID_A, p_on: false }] });
    state.rpc = { data: 0, error: null };
    expect(await setReviewing(UUID_A, true)).toEqual({ ok: true, unassigned: 0 });
  });

  it('names the person and the count when reviews are already started', async () => {
    state.rpc = { data: null, error: { code: 'P0001', message: '2 application(s) with a review started', hint: '2' } as never };
    expect(await setReviewing(UUID_A, false)).toEqual({
      ok: false,
      error: 'Sara Khan has 2 applications with a review started. Move them to someone else first.',
    });
    state.rpc = { data: null, error: { code: 'P0001', message: '1 application(s) with a review started' } };
    expect(await setReviewing(UUID_A, false)).toEqual({
      ok: false,
      error: 'Sara Khan has 1 application with a review started. Move it to someone else first.',
    });
  });

  it('maps an unknown person and a refused caller', async () => {
    state.rpc = { data: null, error: { code: 'P0002', message: 'no such reviewer' } };
    expect(await setReviewing(UUID_A, false)).toEqual({ ok: false, error: UNKNOWN_TARGET });
    state.rpc = { data: null, error: { code: '42501', message: 'only an admin' } };
    expect(await setReviewing(UUID_A, false)).toEqual({ ok: false, error: ADMINS_ONLY });
    state.rpc = { data: null, error: { code: 'XX000', message: 'boom' } };
    expect(await setReviewing(UUID_A, false)).toEqual({ ok: false, error: ADMIN_UNAVAILABLE });
    state.responses['review_reviewers.select'] = { data: null };
    expect(await setReviewing(UUID_A, false)).toEqual({ ok: false, error: UNKNOWN_TARGET });
  });

  it('refuses bad input before calling the database', async () => {
    expect(await setReviewing('nope', false)).toMatchObject({ ok: false });
    expect(await setReviewing(UUID_A, 'off')).toMatchObject({ ok: false });
    expect(state.calls).toEqual([]);
  });
});

describe('makeAdmin', () => {
  const updates = () => state.calls.filter((c) => c.table === 'review_reviewers' && c.op === 'update').map((c) => c.args[0]);

  it('makes a reviewer an admin with the admin session', async () => {
    state.responses['review_reviewers.select'] = { data: { id: UUID_A, is_admin: false } };
    state.responses['review_reviewers.update'] = { data: [{ id: UUID_A }] };
    expect(await makeAdmin(UUID_A)).toEqual({ ok: true });
    expect(updates()).toEqual([{ is_admin: true }]);
    expect(state.calls).toContainEqual({ table: 'review_reviewers', op: 'eq', args: ['id', UUID_A] });
  });

  it('refuses someone who is already an admin, an unknown id and a bad id', async () => {
    state.responses['review_reviewers.select'] = { data: { id: UUID_A, is_admin: true } };
    expect(await makeAdmin(UUID_A)).toEqual({ ok: false, error: ALREADY_ADMIN });
    state.responses['review_reviewers.select'] = { data: null };
    expect(await makeAdmin(UUID_A)).toEqual({ ok: false, error: UNKNOWN_TARGET });
    expect(await makeAdmin('nope')).toMatchObject({ ok: false });
    expect(updates()).toEqual([]);
  });

  it('reports an update that row-level security filtered out', async () => {
    state.responses['review_reviewers.select'] = { data: { id: UUID_A, is_admin: false } };
    state.responses['review_reviewers.update'] = { data: [] };
    expect(await makeAdmin(UUID_A)).toEqual({ ok: false, error: ADMIN_UNAVAILABLE });
  });
});

describe('removeReviewer', () => {
  const deletes = (table: string) => state.calls.filter((c) => c.table === table && c.op === 'delete');
  const nothingDeleted = () => {
    expect(deletes('review_reviewers')).toEqual([]);
    expect(state.auth.deleteUser).not.toHaveBeenCalled();
  };
  beforeEach(() => {
    state.responses['review_reviewers.select'] = { data: { id: UUID_A, user_id: 'user-a', is_admin: false } };
    state.responses['review_reviewers.delete'] = { data: [{ id: UUID_A }] };
  });

  it('deletes the reviewer row with the admin session, then their login', async () => {
    expect(await removeReviewer(UUID_A)).toEqual({ ok: true });
    expect(deletes('review_reviewers')).toHaveLength(1);
    expect(state.calls).toContainEqual({ table: 'review_reviewers', op: 'eq', args: ['id', UUID_A] });
    expect(state.auth.deleteUser).toHaveBeenCalledWith('user-a');
  });

  it('refuses a reviewer who has assignments, or score rows, and deletes nothing', async () => {
    state.responses['review_assignments.select'] = { data: [{ application_id: 'a1' }] };
    expect(await removeReviewer(UUID_A)).toEqual({ ok: false, error: HAS_APPLICATIONS });
    nothingDeleted();
    state.responses['review_assignments.select'] = { data: [] };
    state.responses['review_scores.select'] = { data: [{ application_id: 'a1' }] };
    expect(await removeReviewer(UUID_A)).toEqual({ ok: false, error: HAS_APPLICATIONS });
    nothingDeleted();
  });

  it('refuses when an assignment lands between the check and the delete (foreign key)', async () => {
    state.responses['review_reviewers.delete'] = { error: { code: '23503', message: 'still referenced' } };
    expect(await removeReviewer(UUID_A)).toEqual({ ok: false, error: HAS_APPLICATIONS });
    expect(state.auth.deleteUser).not.toHaveBeenCalled();
  });

  it('refuses an admin row and the caller themself', async () => {
    state.responses['review_reviewers.select'] = { data: { id: UUID_A, user_id: 'owner', is_admin: true } };
    expect(await removeReviewer(UUID_A)).toEqual({ ok: false, error: CANNOT_REMOVE_ADMIN });
    nothingDeleted();
    state.reviewer = { ...ADMIN, id: UUID_A };
    state.responses['review_reviewers.select'] = { data: { id: UUID_A, user_id: 'me', is_admin: false } };
    expect(await removeReviewer(UUID_A)).toEqual({ ok: false, error: CANNOT_REMOVE_SELF });
    nothingDeleted();
  });

  it('refuses before deleting anything when the secret key is missing', async () => {
    vi.stubEnv('SUPABASE_SECRET_KEY', '');
    expect(await removeReviewer(UUID_A)).toEqual({ ok: false, error: SECRET_MISSING });
    nothingDeleted();
  });

  it('refuses an id that is not a uuid, and a reviewer that no longer exists', async () => {
    expect(await removeReviewer('nope')).toMatchObject({ ok: false });
    state.responses['review_reviewers.select'] = { data: null };
    expect(await removeReviewer(UUID_A)).toEqual({ ok: false, error: UNKNOWN_TARGET });
    nothingDeleted();
  });

  it('reports a delete that row-level security filtered out, and keeps the login', async () => {
    state.responses['review_reviewers.delete'] = { data: [] };
    expect(await removeReviewer(UUID_A)).toEqual({ ok: false, error: ADMIN_UNAVAILABLE });
    expect(state.auth.deleteUser).not.toHaveBeenCalled();
  });

  it('removes a reviewer without a login without calling Auth', async () => {
    state.responses['review_reviewers.select'] = { data: { id: UUID_A, user_id: null, is_admin: false } };
    expect(await removeReviewer(UUID_A)).toEqual({ ok: true });
    expect(deletes('review_reviewers')).toHaveLength(1);
    expect(state.auth.deleteUser).not.toHaveBeenCalled();
  });

  it('reports a login that could not be deleted after the row was removed', async () => {
    state.auth.deleteUser.mockResolvedValue({ data: null, error: { code: 'unexpected_failure', message: 'boom' } });
    expect(await removeReviewer(UUID_A)).toEqual({ ok: false, error: ADMIN_UNAVAILABLE });
  });
});

describe('runAssignment', () => {
  it('refuses when there are no reviewers', async () => {
    state.responses['review_applications.select'] = { data: [{ id: 'a1' }] };
    state.responses['review_reviewers.select'] = { data: [] };
    expect(await runAssignment()).toEqual({ ok: false, error: NO_REVIEWERS });
  });

  it('refuses when everything is already assigned', async () => {
    state.responses['review_applications.select'] = { data: [{ id: 'a1' }] };
    state.responses['review_assignments.select'] = { data: [{ application_id: 'a1', reviewer_id: 'r1' }] };
    state.responses['review_reviewers.select'] = { data: [{ id: 'r1', reviews: true }] };
    expect(await runAssignment()).toEqual({ ok: false, error: NOTHING_TO_ASSIGN });
  });

  it('assigns only unassigned applications, evenly, in one insert', async () => {
    const apps = Array.from({ length: 9 }, (_, i) => ({ id: `a${i}` }));
    state.responses['review_applications.select'] = { data: apps };
    state.responses['review_assignments.select'] = { data: [{ application_id: 'a0', reviewer_id: 'r1' }] };
    state.responses['review_reviewers.select'] = {
      data: [
        { id: 'r1', reviews: true },
        { id: 'r2', reviews: true },
        { id: 'owner', reviews: true },
        { id: 'off', reviews: false },
      ],
    };
    const r = await runAssignment();
    expect(r).toEqual({ ok: true, assigned: 8 });
    const batches = inserts('review_assignments') as { application_id: string; reviewer_id: string }[][];
    expect(batches).toHaveLength(1);
    const rows = batches[0];
    expect(rows.map((x) => x.application_id).sort()).toEqual(apps.slice(1).map((a) => a.id));
    const r1 = rows.filter((x) => x.reviewer_id === 'r1').length;
    const r2 = rows.filter((x) => x.reviewer_id === 'r2').length;
    const owner = rows.filter((x) => x.reviewer_id === 'owner').length;
    // Admins review too: r1 already had one, so all three end level at 3.
    expect([r1 + 1, r2, owner]).toEqual([3, 3, 3]);
    // Someone with reviewing off gets nothing.
    expect(rows.some((x) => x.reviewer_id === 'off')).toBe(false);
  });

  it('refuses when nobody has reviewing on', async () => {
    state.responses['review_applications.select'] = { data: [{ id: 'a1' }] };
    state.responses['review_reviewers.select'] = { data: [{ id: 'r1', reviews: false }] };
    expect(await runAssignment()).toEqual({ ok: false, error: NO_REVIEWERS });
    expect(inserts('review_assignments')).toEqual([]);
  });
});

describe('moveApplication', () => {
  it('calls the move function with both ids', async () => {
    expect(await moveApplication(UUID_A, UUID_B)).toEqual({ ok: true });
    expect(state.calls).toContainEqual({
      table: 'rpc',
      op: 'review_move_application',
      args: [{ p_application_id: UUID_A, p_reviewer_id: UUID_B }],
    });
  });

  it('explains a no-op move and an unknown target', async () => {
    state.rpc = { data: false, error: null };
    expect(await moveApplication(UUID_A, UUID_B)).toEqual({ ok: false, error: SAME_REVIEWER });
    state.rpc = { data: null, error: { code: 'P0002', message: 'no such reviewer' } };
    expect(await moveApplication(UUID_A, UUID_B)).toEqual({ ok: false, error: UNKNOWN_TARGET });
  });

  it('refuses ids that are not uuids', async () => {
    expect(await moveApplication('x', UUID_B)).toMatchObject({ ok: false });
    expect(state.calls).toEqual([]);
  });
});

describe('setLocked and setDeadline', () => {
  it('update the settings row and report a refused update', async () => {
    state.responses['review_settings.update'] = { data: [{ id: 1 }] };
    expect(await setLocked(true)).toEqual({ ok: true });
    expect(await setDeadline('  15 January 2027 ')).toEqual({ ok: true });
    const updates = state.calls.filter((c) => c.table === 'review_settings' && c.op === 'update').map((c) => c.args[0]);
    expect(updates).toEqual([{ locked: true }, { deadline: '15 January 2027' }]);
    state.responses['review_settings.update'] = { data: [] };
    expect(await setLocked(false)).toEqual({ ok: false, error: ADMIN_UNAVAILABLE });
  });

  it('refuse a non-boolean lock value', async () => {
    expect(await setLocked('yes')).toMatchObject({ ok: false });
  });
});
