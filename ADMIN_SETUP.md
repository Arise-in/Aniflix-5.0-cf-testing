# Admin Bootstrap

Create the first staff account manually in Firestore:

- Collection: `users`
- Document ID: the Firebase Auth `uid` for the account
- Required fields:
  - `role: "super_admin"`
  - `isVerified: true`
  - `isBanned: false`
  - `isSuspended: false`
  - `tokens: 0`
  - `permissions: {}`
  - `notificationPreferences: { inApp: true, push: true, email: false }`

Recommended optional fields:

- `displayName`
- `username`
- `email`
- `crewId: null`
- `createdAt`
- `updatedAt`

Role order used by the app:

1. `super_admin`
2. `admin`
3. `moderator`
4. `editor`
5. `creator`
6. `user`

The admin dashboard lives at `/admin`.

