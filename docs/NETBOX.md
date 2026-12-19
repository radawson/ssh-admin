# NetBox

Server import is read-only. Create a NetBox token that can read devices and virtual machines and nothing else. Put it in `NETBOX_TOKEN`. `NETBOX_URL` is the site origin, with no trailing path.

Both NetBox v1 tokens (plain API key) and v2 tokens (`nbt_...`) are supported. Paste the token value only; the app detects the format and uses the correct HTTP Authorization scheme (`Token` for v1, `Bearer` for v2).

`NETBOX_FILTER` is a query string applied to both `/api/dcim/devices/` and `/api/virtualization/virtual-machines/`, for example `tag=ssh-managed`.

A device or VM is imported when it has a primary IP. The prefix length is stripped. The id is stored as `dcim:{id}` or `virt:{id}` so the two tables cannot collide. Status `active` or `staged` is enabled. Anything else is stored disabled.

Manual servers are left alone. If a synced name is already used by a different server, that record is skipped and the sync run gets a warning. If NetBox returns no servers, previously imported servers are not disabled, so a bad filter cannot turn the whole inventory off.

Decommissioned objects that disappear from a non-empty result are disabled. They are not deleted. The next apply stops managing them once they are disabled, because jobs only include enabled servers.
