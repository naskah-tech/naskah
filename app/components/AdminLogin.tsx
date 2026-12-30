
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "../lib/supabase";

export default function AdminLogin() {
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  async function handleLogin(
    event: React.FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    setLoading(true);
    setErrorMessage("");

    try {
      const { data, error } =
        await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });

      if (error) throw error;

      const { data: profile, error: profileError } =
        await supabase
          .from("profiles")
          .select("role, approved")
          .eq("id", data.user.id)
          .maybeSingle();

      if (
        profileError ||
        !profile ||
        profile.role !== "admin" ||
        profile.approved !== true
      ) {
        await supabase.auth.signOut();

        throw new Error(
          "Akun ini tidak memiliki akses administrator."
        );
      }

      router.replace("/admin");
      router.refresh();
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Login admin gagal."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main
      style={{
        minHeight: "100vh",
        display: "grid",
        placeItems: "center",
        padding: "24px",
        background: "#F6EFE3",
        fontFamily: "Arial, sans-serif",
      }}
    >
      <section
        style={{
          width: "100%",
          maxWidth: "420px",
          padding: "36px",
          borderRadius: "18px",
          background: "#FFFFFF",
          boxShadow: "0 12px 40px rgba(43, 26, 29, 0.10)",
        }}
      >
        <div style={{ marginBottom: "28px" }}>
          <p
            style={{
              color: "#7B1E2B",
              fontWeight: 700,
              letterSpacing: "3px",
              fontSize: "12px",
            }}
          >
            NASKAH
          </p>

          <h1
            style={{
              color: "#2B1A1D",
              fontSize: "28px",
              marginBottom: "8px",
            }}
          >
            Administrator
          </h1>

          <p style={{ color: "#6E5A5E", fontSize: "14px" }}>
            Masuk ke panel pengelolaan NASKAH.
          </p>
        </div>

        <form onSubmit={handleLogin}>
          <label
            htmlFor="admin-email"
            style={{ display: "block", marginBottom: "8px" }}
          >
            Email administrator
          </label>

          <input
            id="admin-email"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="Masukkan email admin"
            autoComplete="username"
            required
            style={{
              width: "100%",
              padding: "13px",
              marginBottom: "20px",
              border: "1px solid #DDD2C9",
              borderRadius: "9px",
              boxSizing: "border-box",
            }}
          />

          <label
            htmlFor="admin-password"
            style={{ display: "block", marginBottom: "8px" }}
          >
            Password
          </label>

          <input
            id="admin-password"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="Masukkan password"
            autoComplete="current-password"
            required
            style={{
              width: "100%",
              padding: "13px",
              marginBottom: "20px",
              border: "1px solid #DDD2C9",
              borderRadius: "9px",
              boxSizing: "border-box",
            }}
          />

          {errorMessage && (
            <p
              role="alert"
              style={{
                color: "#B42332",
                background: "#FDEBEC",
                padding: "12px",
                borderRadius: "8px",
                fontSize: "13px",
                marginBottom: "18px",
              }}
            >
              {errorMessage}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            style={{
              width: "100%",
              padding: "14px",
              border: "none",
              borderRadius: "9px",
              background: "#7B1E2B",
              color: "#FFFFFF",
              fontWeight: 700,
              cursor: loading ? "wait" : "pointer",
              opacity: loading ? 0.7 : 1,
            }}
          >
            {loading ? "Memverifikasi..." : "Masuk sebagai Admin"}
          </button>
        </form>
      </section>
    </main>
  );
}
