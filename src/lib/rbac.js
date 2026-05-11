export const ROLE_ORDER = ['user', 'creator', 'editor', 'moderator', 'admin', 'super_admin'];
const ROLE_ALIASES = {
  'super-admin': 'super_admin',
  superadmin: 'super_admin',
  master_admin: 'super_admin',
  'master-admin': 'super_admin',
  masteradmin: 'super_admin',
};

export const ROLE_LABELS = {
  super_admin: 'Master Admin',
  admin: 'Admin',
  moderator: 'Moderator',
  editor: 'Editor',
  creator: 'Creator',
  user: 'User',
};

export const ROLE_DESCRIPTIONS = {
  super_admin: 'Full system control',
  admin: 'Manage users, roles, and platform operations',
  moderator: 'Moderate content and enforce policy',
  editor: 'Edit user-generated content',
  creator: 'Publish and manage creator content',
  user: 'Regular account',
};

export const ROLE_BADGE_STYLES = {
  super_admin: 'border-yellow-400/40 bg-yellow-400/15 text-yellow-200',
  admin: 'border-sky-400/40 bg-sky-400/15 text-sky-200',
  moderator: 'border-violet-400/40 bg-violet-400/15 text-violet-200',
  editor: 'border-amber-400/40 bg-amber-400/15 text-amber-200',
  creator: 'border-emerald-400/40 bg-emerald-400/15 text-emerald-200',
  user: 'border-white/10 bg-white/5 text-white/70',
};

export function normalizeRole(role) {
  const value = String(role || 'user')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '_');
  const canonical = ROLE_ALIASES[value] || value;
  return ROLE_ORDER.includes(canonical) ? canonical : 'user';
}

export function getRoleRank(role) {
  return ROLE_ORDER.indexOf(normalizeRole(role));
}

export function hasAtLeastRole(role, minimumRole) {
  return getRoleRank(role) >= getRoleRank(minimumRole);
}

export function getRolePermissions(role, overrides = {}) {
  const normalized = normalizeRole(role);
  const permissions = {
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

  switch (normalized) {
    case 'super_admin':
      return {
        ...permissions,
        canManageSystem: true,
        canAssignRoles: true,
        canEditAnyUser: true,
        canEditSensitiveUserData: true,
        canBanUsers: true,
        canSuspendUsers: true,
        canViewHiddenUsers: true,
        canModerateContent: true,
        canEditUserContent: true,
        canBroadcast: true,
        canManageJobs: true,
        canControlVisibility: true,
        canManageOwnCrew: true,
        canPublishContent: true,
        ...overrides,
      };
    case 'admin':
      return {
        ...permissions,
        canAssignRoles: true,
        canEditAnyUser: true,
        canEditSensitiveUserData: true,
        canBanUsers: true,
        canSuspendUsers: true,
        canViewHiddenUsers: true,
        canModerateContent: true,
        canEditUserContent: true,
        canBroadcast: true,
        canManageJobs: true,
        canControlVisibility: true,
        canManageOwnCrew: true,
        canPublishContent: true,
        ...overrides,
      };
    case 'moderator':
      return {
        ...permissions,
        canBanUsers: true,
        canSuspendUsers: true,
        canModerateContent: true,
        canEditUserContent: true,
        canBroadcast: true,
        canControlVisibility: true,
        canPublishContent: true,
        ...overrides,
      };
    case 'editor':
      return {
        ...permissions,
        canEditUserContent: true,
        canEditSensitiveUserData: true,
        canPublishContent: true,
        ...overrides,
      };
    case 'creator':
      return {
        ...permissions,
        canManageOwnCrew: true,
        canPublishContent: true,
        ...overrides,
      };
    default:
      return {
        ...permissions,
        ...overrides,
      };
  }
}

export function canManageRole(actorRole, targetRole, nextRole) {
  const actor = normalizeRole(actorRole);
  const target = normalizeRole(targetRole);
  const proposed = normalizeRole(nextRole);

  if (actor === 'super_admin') return true;
  if (actor !== 'admin') return false;
  if (target === 'super_admin') return false;
  if (proposed === 'super_admin') return false;
  return true;
}

export function getAssignableRoles(actorRole) {
  const role = normalizeRole(actorRole);
  if (role === 'super_admin') return ROLE_ORDER;
  if (role === 'admin') return ROLE_ORDER.filter((value) => value !== 'super_admin');
  return [];
}

export function canViewProfile(viewerRole, viewerUid, targetProfile = {}) {
  const viewer = normalizeRole(viewerRole);
  const hidden = Boolean(targetProfile.isBanned || targetProfile.isSuspended);

  if (!hidden) return true;
  return viewer === 'super_admin' || viewer === 'admin' || viewerUid === targetProfile.uid;
}

export function normalizeUserProfile(profile = {}, uid = null) {
  const role = normalizeRole(profile.role);
  const permissions = getRolePermissions(role, profile.permissions || {});
  const unlimitedUntil = profile.wallet?.unlimitedUntil ?? profile.economy?.unlimitedUntil ?? null;
  const unlimitedDate =
    typeof unlimitedUntil?.toDate === 'function'
      ? unlimitedUntil.toDate()
      : typeof unlimitedUntil?.seconds === 'number'
        ? new Date(unlimitedUntil.seconds * 1000)
        : unlimitedUntil
          ? new Date(unlimitedUntil)
          : null;
  const unlimitedExpired = Boolean(unlimitedDate && !Number.isNaN(unlimitedDate.getTime()) && unlimitedDate.getTime() <= Date.now());
  const previousTokens = Number(profile.wallet?.previousTokens ?? profile.economy?.previousTokens);
  const rawPoints = Number(
    profile.points ??
      profile.tokens ??
      profile.wallet?.points ??
      profile.economy?.points ??
      profile.stats?.points ??
      0,
  );
  const points = unlimitedExpired && Number.isFinite(previousTokens) ? previousTokens : rawPoints;
  const dailyTasks = profile.economy?.dailyTasks ?? profile.wallet?.dailyTasks ?? { dateKey: null, tasks: {} };
  const stats = {
    ...(profile.stats || {}),
    points,
  };

  return {
    ...profile,
    uid: profile.uid || uid || null,
    role,
    permissions,
    isVerified: Boolean(profile.isVerified),
    isBanned: Boolean(profile.isBanned),
    isSuspended: Boolean(profile.isSuspended),
    points,
    tokens: points,
    referralId: profile.referralId || profile.shortId || profile.customId || null,
    referralLink: profile.referralLink || null,
    unlimitedUntil,
    dailyTasks,
    economy: {
      ...(profile.economy || {}),
      unlimitedUntil,
      dailyTasks,
      signupRewardAmount: profile.economy?.signupRewardAmount ?? null,
      signupRewardType: profile.economy?.signupRewardType ?? null,
    },
    wallet: {
      ...(profile.wallet || {}),
      points,
      unlimitedUntil,
      dailyTasks,
    },
    stats,
    crewId: profile.crewId || null,
    notificationPreferences: {
      inApp: profile.notificationPreferences?.inApp !== false,
      push: profile.notificationPreferences?.push !== false,
      email: Boolean(profile.notificationPreferences?.email),
      ...profile.notificationPreferences,
    },
  };
}

export function getRoleBadgeTone(role) {
  return ROLE_BADGE_STYLES[normalizeRole(role)] || ROLE_BADGE_STYLES.user;
}
