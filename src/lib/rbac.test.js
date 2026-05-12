import test from 'node:test';
import assert from 'node:assert';
import { normalizeRole, getRolePermissions, canManageRole } from './rbac.js';

test('normalizeRole', async (t) => {
  await t.test('should return user for null or undefined', () => {
    assert.strictEqual(normalizeRole(null), 'user');
    assert.strictEqual(normalizeRole(undefined), 'user');
  });

  await t.test('should return user for unknown role', () => {
    assert.strictEqual(normalizeRole('unknown'), 'user');
  });

  await t.test('should normalize role names', () => {
    assert.strictEqual(normalizeRole('  ADMIN  '), 'admin');
    assert.strictEqual(normalizeRole('Super Admin'), 'super_admin');
  });

  await t.test('should handle aliases', () => {
    assert.strictEqual(normalizeRole('super-admin'), 'super_admin');
    assert.strictEqual(normalizeRole('masteradmin'), 'super_admin');
  });

  await t.test('should handle valid roles', () => {
    assert.strictEqual(normalizeRole('creator'), 'creator');
    assert.strictEqual(normalizeRole('editor'), 'editor');
    assert.strictEqual(normalizeRole('moderator'), 'moderator');
  });
});

test('getRolePermissions', async (t) => {
  const basePermissions = {
    canManageSystem: false,
    canAssignRoles: false,
    canEditAnyUser: false,
    canEditSensitiveUserData: false,
    canBanUsers: false,
    canSuspendUsers: false,
    canViewHiddenUsers: false,
    canModerateContent: false,
    canEditUserContent: false,
    canBroadcast: false,
    canManageJobs: false,
    canControlVisibility: false,
    canManageOwnCrew: false,
    canPublishContent: false,
    canEditOwnContent: true,
  };

  await t.test('should return base permissions for user role', () => {
    const permissions = getRolePermissions('user');
    assert.deepStrictEqual(permissions, basePermissions);
  });

  await t.test('should return correct permissions for creator role', () => {
    const permissions = getRolePermissions('creator');
    assert.strictEqual(permissions.canManageOwnCrew, true);
    assert.strictEqual(permissions.canPublishContent, true);
    assert.strictEqual(permissions.canManageSystem, false);
  });

  await t.test('should return correct permissions for editor role', () => {
    const permissions = getRolePermissions('editor');
    assert.strictEqual(permissions.canEditUserContent, true);
    assert.strictEqual(permissions.canEditSensitiveUserData, true);
    assert.strictEqual(permissions.canPublishContent, true);
    assert.strictEqual(permissions.canManageSystem, false);
  });

  await t.test('should return correct permissions for moderator role', () => {
    const permissions = getRolePermissions('moderator');
    assert.strictEqual(permissions.canBanUsers, true);
    assert.strictEqual(permissions.canSuspendUsers, true);
    assert.strictEqual(permissions.canModerateContent, true);
    assert.strictEqual(permissions.canEditUserContent, true);
    assert.strictEqual(permissions.canBroadcast, true);
    assert.strictEqual(permissions.canControlVisibility, true);
    assert.strictEqual(permissions.canPublishContent, true);
    assert.strictEqual(permissions.canManageSystem, false);
  });

  await t.test('should return correct permissions for admin role', () => {
    const permissions = getRolePermissions('admin');
    assert.strictEqual(permissions.canAssignRoles, true);
    assert.strictEqual(permissions.canEditAnyUser, true);
    assert.strictEqual(permissions.canEditSensitiveUserData, true);
    assert.strictEqual(permissions.canBanUsers, true);
    assert.strictEqual(permissions.canSuspendUsers, true);
    assert.strictEqual(permissions.canViewHiddenUsers, true);
    assert.strictEqual(permissions.canModerateContent, true);
    assert.strictEqual(permissions.canEditUserContent, true);
    assert.strictEqual(permissions.canBroadcast, true);
    assert.strictEqual(permissions.canManageJobs, true);
    assert.strictEqual(permissions.canControlVisibility, true);
    assert.strictEqual(permissions.canManageOwnCrew, true);
    assert.strictEqual(permissions.canPublishContent, true);
    assert.strictEqual(permissions.canManageSystem, false);
  });

  await t.test('should return correct permissions for super_admin role', () => {
    const permissions = getRolePermissions('super_admin');
    assert.strictEqual(permissions.canManageSystem, true);
    assert.strictEqual(permissions.canAssignRoles, true);
    // and others...
    Object.keys(basePermissions).forEach(key => {
      assert.strictEqual(permissions[key], true, `super_admin should have ${key}`);
    });
  });

  await t.test('should apply overrides', () => {
    const permissions = getRolePermissions('user', { canManageSystem: true });
    assert.strictEqual(permissions.canManageSystem, true);
    assert.strictEqual(permissions.canAssignRoles, false);
  });

  await t.test('should handle aliases in getRolePermissions', () => {
    const permissions = getRolePermissions('super-admin');
    assert.strictEqual(permissions.canManageSystem, true);
  });
});

test('canManageRole', async (t) => {
  await t.test('super_admin can manage any role', () => {
    assert.strictEqual(canManageRole('super_admin', 'user', 'admin'), true);
    assert.strictEqual(canManageRole('super_admin', 'super_admin', 'user'), true);
    assert.strictEqual(canManageRole('super_admin', 'admin', 'super_admin'), true);
  });

  await t.test('admin can manage non-super_admin roles', () => {
    assert.strictEqual(canManageRole('admin', 'user', 'editor'), true);
    assert.strictEqual(canManageRole('admin', 'moderator', 'admin'), true);
    assert.strictEqual(canManageRole('admin', 'creator', 'user'), true);
  });

  await t.test('admin cannot manage super_admin target', () => {
    assert.strictEqual(canManageRole('admin', 'super_admin', 'user'), false);
    assert.strictEqual(canManageRole('admin', 'super_admin', 'admin'), false);
  });

  await t.test('admin cannot propose super_admin role', () => {
    assert.strictEqual(canManageRole('admin', 'user', 'super_admin'), false);
    assert.strictEqual(canManageRole('admin', 'admin', 'super_admin'), false);
  });

  await t.test('non-admins cannot manage roles', () => {
    const nonAdmins = ['user', 'creator', 'editor', 'moderator'];
    for (const actor of nonAdmins) {
      assert.strictEqual(canManageRole(actor, 'user', 'creator'), false);
      assert.strictEqual(canManageRole(actor, actor, 'user'), false);
    }
  });

  await t.test('handles role normalization', () => {
    assert.strictEqual(canManageRole('  Super Admin  ', 'user', 'admin'), true);
    assert.strictEqual(canManageRole('admin', 'Super Admin', 'user'), false);
    assert.strictEqual(canManageRole('admin', 'user', 'Super Admin'), false);
  });
});
