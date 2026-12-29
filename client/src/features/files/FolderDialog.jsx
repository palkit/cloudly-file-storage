import { useState } from "react";
import { Folder, X } from "lucide-react";

export default function FolderDialog({ title, initialName = "", onClose, onSave }) {
  const [name, setName] = useState(initialName);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault();
    setBusy(true); setError("");
    try { await onSave(name); onClose(); }
    catch (err) { setError(err?.response?.data?.error?.message ?? err.message ?? "Folder could not be saved."); }
    finally { setBusy(false); }
  }
  return <div className="cloudly-modal-backdrop fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-slate-950/40 p-3 sm:p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <form role="dialog" aria-modal="true" aria-labelledby="folder-dialog-title" onSubmit={submit} className="cloudly-modal-panel my-auto w-full max-w-md rounded-3xl border border-slate-200 bg-white p-5 shadow-2xl sm:p-6">
      <div className="flex items-start justify-between"><div><div className="mb-3 grid size-10 place-items-center rounded-xl bg-indigo-50 text-indigo-600"><Folder size={19} /></div><h2 id="folder-dialog-title" className="text-xl font-bold text-slate-950">{title}</h2></div><button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-2 text-slate-400 hover:bg-slate-100"><X size={18} /></button></div>
      <label className="mt-5 block text-xs font-bold text-slate-600">Folder name<input autoFocus required maxLength={120} value={name} onChange={(event) => setName(event.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-3 text-sm font-normal outline-none focus:border-indigo-400" /></label>
      {error && <p className="mt-3 text-xs text-rose-600">{error}</p>}
      <div className="mt-5 flex justify-end gap-2"><button type="button" onClick={onClose} className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-600">Cancel</button><button disabled={busy} className="rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-60">{busy ? "Saving…" : "Save folder"}</button></div>
    </form>
  </div>;
}
