import { useState } from "react";
import { ArrowRight, Mail } from "lucide-react";
import toast from "react-hot-toast";
import { Link, useNavigate } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import AuthLayout from "../components/AuthLayout.jsx";
import PasswordField from "../components/PasswordField.jsx";
import { authRequestStarted, setAuthenticatedUser, setAuthError } from "../features/auth/authSlice.js";
import { loginAccount } from "../features/auth/authService.js";
import { validateLoginForm } from "../features/auth/authValidation.js";

export default function LoginPage() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { loading, error: authError } = useSelector((state) => state.auth);
  const [values, setValues] = useState({ email: "", password: "" });
  const [errors, setErrors] = useState({});

  function update(field, value) {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const validationErrors = validateLoginForm(values);
    setErrors(validationErrors);
    if (Object.keys(validationErrors).length) return;

    dispatch(authRequestStarted());
    try {
      const user = await loginAccount(values);
      dispatch(setAuthenticatedUser(user));
      toast.success("Welcome back.");
      navigate("/dashboard", { replace: true });
    } catch (requestError) {
      const message = requestError.message || "Could not sign in. Try again.";
      dispatch(setAuthError(message));
      toast.error(message);
    }
  }

  return (
    <AuthLayout eyebrow="Welcome back" title="Sign in to Cloudly" description="Use your account details to open your private workspace.">
      <form onSubmit={handleSubmit} noValidate className="space-y-5">
        <div>
          <label htmlFor="email" className="mb-2 block text-sm font-medium text-slate-700">Email address</label>
          <div className={`flex h-12 items-center gap-3 rounded-xl border bg-white px-3.5 transition focus-within:border-indigo-400 focus-within:ring-4 focus-within:ring-indigo-50 ${errors.email ? "border-rose-300" : "border-slate-200"}`}>
            <Mail size={17} className="shrink-0 text-slate-400" />
            <input id="email" name="email" type="email" autoComplete="email" value={values.email} onChange={(event) => update("email", event.target.value)} placeholder="you@example.com" className="min-w-0 flex-1 bg-transparent text-sm text-slate-900 outline-none placeholder:text-slate-400" aria-invalid={Boolean(errors.email)} />
          </div>
          {errors.email && <p className="mt-1.5 text-xs text-rose-600">{errors.email}</p>}
        </div>
        <PasswordField value={values.password} onChange={(event) => update("password", event.target.value)} error={errors.password} />
        {authError && <p role="alert" className="rounded-xl bg-rose-50 px-3.5 py-3 text-sm text-rose-700">{authError}</p>}
        <button type="submit" disabled={loading} className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-wait disabled:opacity-65">
          {loading ? "Signing in…" : "Sign in"} {!loading && <ArrowRight size={16} />}
        </button>
      </form>
      <p className="mt-6 text-center text-sm text-slate-500">New to Cloudly? <Link to="/register" className="font-semibold text-indigo-600 hover:text-indigo-700">Create an account</Link></p>
    </AuthLayout>
  );
}
