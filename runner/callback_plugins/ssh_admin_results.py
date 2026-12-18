"""Controller-side callback. Writes per-host results for the ssh-admin runner."""

from __future__ import annotations

import json
import os

from ansible.plugins.callback import CallbackBase


class CallbackModule(CallbackBase):
    CALLBACK_VERSION = 2.0
    CALLBACK_TYPE = "notification"
    CALLBACK_NAME = "ssh_admin_results"
    CALLBACK_NEEDS_WHITELIST = False

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.records = []
        self.path = os.environ.get("SSH_ADMIN_RESULTS", "")

    def _host(self, result):
        return result._host.get_name()

    def v2_runner_on_ok(self, result):
        if result._task.get_name() != "ssh_admin_result":
            return
        msg = result._result.get("msg") or {}
        if not isinstance(msg, dict):
            msg = {"msg": msg}
        self.records.append({"host": self._host(result), "ok": True, **msg})

    def v2_runner_on_failed(self, result, ignore_errors=False):
        self.records.append(
            {
                "host": self._host(result),
                "ok": False,
                "task": result._task.get_name(),
                "msg": result._result.get("msg") or result._result.get("stderr") or "failed",
            }
        )

    def v2_playbook_on_stats(self, stats):
        if not self.path:
            return
        summary = {host: stats.summarize(host) for host in stats.processed}
        with open(self.path, "w", encoding="utf-8") as handle:
            json.dump({"records": self.records, "stats": summary}, handle)
