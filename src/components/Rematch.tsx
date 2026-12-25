import { useMutation } from "convex/react";
import { useState } from "react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { HEATS, type Heat } from "../../shared/formats";
import { message } from "../lib/browser";
import { useSession } from "../lib/session";

export function Rematch({ id, heat, onStart, locked = false }: { id: Id<"debates">; heat: Heat; onStart: (id: string) => void; locked?: boolean }) {
  const { who } = useSession();
  const rematch = useMutation(api.debates.rematch);
  const [swap, setSwap] = useState(true);
  const [level, setLevel] = useState<Heat>(heat);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const start = async () => {
    setBusy(true); setError("");
    try { onStart(await rematch({ id, swap, heat: level, ...who })); } catch (e) { setError(message(e)); setBusy(false); }
  };
  return (
    <div className="rematch">
      <label className="check"><input type="checkbox" checked={swap} onChange={(e) => setSwap(e.target.checked)} /> Swap sides: you argue their case</label>
      <label className="field-inline">Heat
        <select value={level} disabled={locked} onChange={(e) => setLevel(e.target.value as Heat)}>
          {(Object.keys(HEATS) as Heat[]).map((h) => <option key={h} value={h}>{HEATS[h].label}</option>)}
        </select>
      </label>
      <button className="btn btn-small" disabled={busy} onClick={start}>{busy ? "Setting up…" : "Start the rematch"}</button>
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  );
}
