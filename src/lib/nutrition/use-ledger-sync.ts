import { useEffect, useState } from "react";
import { ledgerSnapshot, useLedger } from "./store";
import { loadLedger, saveLedger } from "./sync.functions";
import { defaultProfile, type LogItem } from "./types";

type SyncState = "loading" | "ready" | "load-error" | "save-error" | "conflict";

export type ConfirmedLedger = { owner: string; revision: string; logs: LogItem[] };

export function useLedgerSync(userId: string | null) {
  const [status, setStatus] = useState<{ owner: string; state: SyncState } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [confirmed, setConfirmed] = useState<ConfirmedLedger | null>(null);

  useEffect(() => {
    if (!userId) return;
    const owner = userId;
    let live = true;
    let timer = 0;
    let revision: string | null;
    let last = "";
    let saving = false;
    let blocked = false;
    let unsubscribe: (() => void) | undefined;

    function show(state: SyncState) {
      if (live) setStatus({ owner, state });
    }

    function current() {
      return JSON.stringify(ledgerSnapshot(useLedger.getState()));
    }

    function schedule() {
      if (blocked || saving) return;
      window.clearTimeout(timer);
      if (current() !== last) timer = window.setTimeout(flush, 500);
    }

    async function flush() {
      if (!live || blocked || saving) return;
      const pending = ledgerSnapshot(useLedger.getState());
      const next = JSON.stringify(pending);
      if (next === last) return;
      saving = true;
      try {
        const result = await saveLedger({
          data: { snapshot: JSON.parse(next), revision, expectedOwner: owner },
        });
        if (!live) return;
        if (result.conflict) {
          blocked = true;
          show("conflict");
          return;
        }
        last = next;
        revision = result.revision;
        setConfirmed(revision === "legacy" ? null : { owner, revision, logs: pending.logs });
        show("ready");
      } catch {
        show("save-error");
        if (live) timer = window.setTimeout(flush, 5000);
        return;
      } finally {
        saving = false;
      }
      // One request at a time. Retain changes made during an in-flight save.
      schedule();
    }

    async function hydrate() {
      show("loading");
      setConfirmed(null);
      try {
        const { snapshot, revision: initialRevision, analysisReady } = await loadLedger();
        if (!live) return;
        revision = initialRevision;
        if (snapshot) {
          const profile = {
            ...defaultProfile,
            ...snapshot.profile,
            conditions: Array.isArray(snapshot.profile.conditions)
              ? snapshot.profile.conditions
              : [],
            allergies: Array.isArray(snapshot.profile.allergies) ? snapshot.profile.allergies : [],
          };
          useLedger.setState({ ...snapshot, profile, flash: null });
        } else if (localStorage.getItem("shokucho-owner") === owner) {
          await useLedger.persist.rehydrate();
          if (!live) return;
        } else {
          useLedger.getState().resetAll();
        }
        localStorage.setItem("shokucho-owner", owner);
        last = snapshot && revision !== null ? current() : "";
        if (analysisReady && initialRevision && snapshot) {
          setConfirmed({ owner, revision: initialRevision, logs: snapshot.logs });
        }
        unsubscribe = useLedger.subscribe(schedule);
        show("ready");
        if (!last) void flush();
      } catch {
        show("load-error");
      }
    }

    void hydrate();
    return () => {
      live = false;
      unsubscribe?.();
      window.clearTimeout(timer);
    };
  }, [userId, attempt]);

  const state = status && status.owner === userId ? status.state : "loading";
  return {
    state,
    confirmed: state === "ready" && confirmed?.owner === userId ? confirmed : null,
    retry: () => setAttempt((value) => value + 1),
  };
}
