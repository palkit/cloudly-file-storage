import { useState } from "react";
import { Eye, EyeOff, LockKeyhole } from "lucide-react";

export default function PasswordField({ id = "password", value, onChange, error, autoComplete = "current-password" }) {
  const [visible, setVisible] = useState(false);

  return (
    <div>
      <label htmlFor={id} className="mb-2 block text-sm font-medium text-slate-700">Password</label>
      <div className={`password-field-control flex h-12 items-center gap-3 rounded-xl border bg-white px-3.5 transition focus-within:border-indigo-400 focus-within:ring-2 focus-within:ring-indigo-100 ${error ? "border-rose-300" : "border-slate-200"}`}>
        <LockKeyhole size={17} className="shrink-0 text-slate-400" />
        <input
          id={id}
          name="password"
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          value={value}
          onChange={onChange}
          className="min-w-0 flex-1 bg-transparent text-sm text-slate-900 outline-none placeholder:text-slate-400"
          placeholder="Enter your password"
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : undefined}
        />
        <button
          type="button"
          onClick={() => setVisible((current) => !current)}
          className="rounded-md p-1 text-slate-400 transition hover:text-slate-700"
          aria-label={visible ? "Hide password" : "Show password"}
        >
          {visible ? <EyeOff size={17} /> : <Eye size={17} />}
        </button>
      </div>
      {error && <p id={`${id}-error`} className="mt-1.5 text-xs text-rose-600">{error}</p>}
    </div>
  );
}
