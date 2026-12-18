# Key encryption

Private keys and passphrases are encrypted with AES-256-GCM before they touch the database.

Each secret gets its own random data key. The data key is wrapped with the key-encryption key (KEK). The blob stores KEK version 1, so a later version can be added without rewriting the format. Losing the KEK makes every escrowed key unrecoverable. A database backup without the KEK is not enough.

## Generate

```bash
openssl rand -base64 32
```

The value is 32 bytes, base64 or hex. A trailing newline is ignored.

## Production

Do not put the KEK in `.env`. Production refuses to start the crypto path from `KEY_ENCRYPTION_KEY`.

```bash
sudo systemd-creds encrypt --name=ssh-admin-kek - /etc/credstore.encrypted/ssh-admin-kek
```

Paste the base64 key, then end the input. The unit installed by `scripts/install-systemd-unit.sh` contains:

```
LoadCredentialEncrypted=ssh-admin-kek:/etc/credstore.encrypted/ssh-admin-kek
```

The process reads `$CREDENTIALS_DIRECTORY/ssh-admin-kek`.

## Backup

Store a copy of the KEK somewhere that is not the database host and not the same backup set as Postgres. A password manager or an offline secret store is appropriate. Write down the version (currently 1) next to it.

## Development

`KEY_ENCRYPTION_KEY` is used only when `NODE_ENV` is not `production`.

## Escrow

Escrow is on by default when a key is generated.

- On: an administrator can reveal or download the OpenSSH key or a PuTTY `.ppk` after a recent sign-in. The action is audited and sent to syslog at `notice`.
- Off: the private key is kept only until a one-time download. The link lasts 15 minutes, requires an administrator session (the token alone is not enough), sends `Cache-Control: no-store`, and is consumed in the same database update that serves it. After that the ciphertext is deleted. A lost key is revoked and a new one is issued.

`ssh-keygen -N` places a passphrase in process arguments for the moment of generation. `puttygen` reads passphrases from mode `0600` files instead. Run the web app on a dedicated host.
