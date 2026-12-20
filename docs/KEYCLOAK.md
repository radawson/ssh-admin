# Keycloak

The app uses two clients. They are separate on purpose: the login client is for people, and the sync client can only read the directory.

## Login client

Create a confidential OpenID Connect client.

- Valid redirect URI: `{NEXTAUTH_URL}/api/auth/callback/keycloak`
- Web origins: the public origin of the app
- Standard flow enabled

Set `KEYCLOAK_ID`, `KEYCLOAK_SECRET`, and `KEYCLOAK_ISSUER` (`https://keycloak.example/realms/{realm}`).

`KEYCLOAK_ADMIN_ROLES` is a comma-separated list. The default is `admin,ssh_admin`. A user must have one of those names as a realm role, a client role on this client, or a direct `roles` claim. Everyone else is rejected in the sign-in callback and never gets a session.

Roles are checked in both the **ID token / userinfo** (profile claims) and the **access token**. This matches Keycloak's default token layout where the built-in `roles` client scope puts roles in the access token only. No custom mapper with "Add to ID token" is required.

Revealing or downloading a private key requires `auth_time` within `REVEAL_MAX_AUTH_AGE` seconds (default 300). The browser sends the user back through Keycloak with `max_age` and `prompt=login`.

## Sync client

Create a second confidential client with service accounts enabled and no redirect URIs. Give the service account the realm-management role `view-users` only. Do not give it manage-users or any SSH role.

```
KEYCLOAK_SYNC_CLIENT_ID=
KEYCLOAK_SYNC_SECRET=
KEYCLOAK_SYNC_GROUP_ROOT=
```

Leave the client id blank to disable sync. `KEYCLOAK_SYNC_GROUP_ROOT` is optional, for example `/ssh-users`. Groups under that path are imported. Their membership is read-only in the UI. Grants on those groups are still local.

Each user is written on its own. One bad record becomes a warning on the sync run and does not stop the rest.

`unixUsername` is filled in only when the user is first created, and only when the Keycloak username:

- matches `^[a-z_][a-z0-9_-]{0,31}$` (dots, spaces, and uppercase are not rewritten)
- is not in `PROTECTED_ACCOUNTS`
- is not already used

Otherwise the unix username stays empty and the sync run records a warning. An administrator sets it on the user page. Later syncs never overwrite it.

Users missing or disabled in Keycloak are marked disabled. Their keys drop out of the desired state and their personal accounts are locked on the next apply. If Keycloak returns no users at all, nobody is disabled.

A group that disappears is reported. Membership of groups that were returned is replaced. A failed member lookup for one group does not wipe the others.
