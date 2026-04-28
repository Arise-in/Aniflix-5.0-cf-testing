# Admin Priorities

1. Keep role values canonical everywhere.
   Allowed roles: `user`, `creator`, `editor`, `moderator`, `admin`, `super_admin`.
   Legacy aliases like `superadmin`, `super-admin`, `master_admin`, and `masteradmin` should be normalized to `super_admin`.

2. Keep points mirrored across every user wallet surface.
   Canonical mirrored fields:
   `users/{uid}.points`
   `users/{uid}.tokens`
   `users/{uid}.stats.points`
   `users/{uid}.wallet.points`
   `users/{uid}.economy.points`

3. Never let profile backfills downgrade staff accounts.
   Backfill only missing or legacy-shaped fields.
   Do not overwrite a valid elevated role with a default `user` fallback during login or refresh.

4. Keep Hindi availability sourced from Aniflix data, not page-local guesses.
   Poster badges should be driven by the shared Aniflix lookup so home, catalog, info, watch, profile, and recommendations stay consistent.

# Firestore Naming Structure

## Top-level collections

- `users/{uid}`
- `anime/{animeId}`
- `notifications/{notificationId}`
- `roles/{roleId}`
- `bannedUsers/{uid}`
- `reports/{reportId}`

## User subcollections

- `users/{uid}/watchlist/{animeId}`
- `users/{uid}/favorites/{animeId}`
- `users/{uid}/watchHistory/{animeId}`
- `users/{uid}/animeStatus/{animeId}`
- `users/{uid}/activities/{activityId}`
- `users/{uid}/notifications/{notificationId}`
- `users/{uid}/followers/{uid}`
- `users/{uid}/following/{uid}`
- `users/{uid}/referrals/{uid}`
- `users/{uid}/creatorContent/{contentId}`
- `users/{uid}/studioMeta/{metaId}`
- `users/{uid}/crewMembers/{crewMemberId}`
- `users/{uid}/watch_sessions/{sessionId}`

# User Document Shape

## Identity

- `username`
- `name`
- `email`
- `avatarURL`
- `bannerURL`
- `shortId`
- `customId`
- `referralId`
- `referralLink`

## Access control

- `role`
- `permissions`
- `isVerified`
- `isBanned`
- `isSuspended`
- `crewId`

## Economy

- `points`
- `tokens`
- `wallet`
- `economy`
- `stats`

## Required nested economy keys

- `wallet.points`
- `wallet.unlimitedUntil`
- `wallet.dailyTasks`
- `economy.points`
- `economy.unlimitedUntil`
- `economy.dailyTasks`
- `economy.referralId`
- `economy.referralLink`
- `stats.points`
