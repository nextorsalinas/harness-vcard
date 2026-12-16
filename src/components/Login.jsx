import React, { useState } from "react";
import { Lock, Eye, EyeOff, ArrowRight } from "lucide-react";

const Login = ({ onSuccess }) => {
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!password.trim() || loading) return;

    setLoading(true);
    setError("");

    try {
      const res = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "No se pudo iniciar sesión.");
      } else {
        onSuccess();
      }
    } catch {
      setError("Error de conexión al verificar la contraseña.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full bg-[#121214] text-[#F4F4F5] flex items-center justify-center px-4">
      <div className="w-full max-w-sm bg-[#141416] border border-[#232326] rounded-2xl p-6 md:p-8 shadow-2xl">
        <div className="flex items-center justify-center gap-3 mb-6">
          <img
            src="/arnes-isotipo-white.png"
            alt="Arnes"
            className="h-8 w-auto object-contain"
          />
          <span className="text-2xl font-light tracking-normal text-white">
            Arnes
          </span>
        </div>

        <p className="text-xs text-[#A1A1AA] text-center mb-6">
          Ingresa la contraseña de acceso para continuar
        </p>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="relative">
            <Lock className="w-4 h-4 text-[#71717A] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Contraseña de acceso"
              autoFocus
              className="w-full bg-[#1C1C1F] border border-[#2E2E32] focus:border-[#52525B] rounded-xl pl-10 pr-10 py-2.5 text-sm text-white placeholder-[#71717A] focus:outline-none transition-colors"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-[#71717A] hover:text-[#E4E4E7] transition-colors"
              tabIndex={-1}
            >
              {showPassword ? (
                <EyeOff className="w-4 h-4" />
              ) : (
                <Eye className="w-4 h-4" />
              )}
            </button>
          </div>

          {error && (
            <div className="text-xs text-red-400 bg-red-500/10 border border-red-500/20 rounded-xl px-3 py-2">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading || !password.trim()}
            className={`w-full flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-medium transition-colors ${
              password.trim() && !loading
                ? "bg-[#E4E4E7] text-[#121214] hover:bg-white"
                : "bg-[#27272A] text-[#71717A] cursor-not-allowed"
            }`}
          >
            <span>{loading ? "Verificando..." : "Entrar"}</span>
            {!loading && <ArrowRight className="w-4 h-4" />}
          </button>
        </form>
      </div>
    </div>
  );
};

export default Login;
