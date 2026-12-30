"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "../lib/supabase";
const ADMIN_WHATSAPP = "6281973768804";

type Props = {
  role: "murid" | "guru";
  mode: "login" | "register";
};


function normalizeIndonesianWhatsApp(value: string): string | null {
  let phone = value.trim().replace(/[^\d+]/g, "");

  if (phone.startsWith("+62")) {
    phone = "62" + phone.slice(3);
  } else if (phone.startsWith("08")) {
    phone = "62" + phone.slice(1);
  } else if (phone.startsWith("8")) {
    phone = "62" + phone;
  }

  if (!/^628\d{8,11}$/.test(phone)) {
    return null;
  }

  return phone;
}

export default function AuthPage({ role, mode }: Props) {
  const student = role === "murid";
  const register = mode === "register";

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [statusKind, setStatusKind] = useState<"error" | "success" | "">("");
  const [approvalPending, setApprovalPending] = useState(false);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [nis, setNis] = useState("");
  const [className, setClassName] = useState("");
  const [institution, setInstitution] = useState("");
  const [whatsappPhone, setWhatsappPhone] = useState("");
  const [whatsappOptIn, setWhatsappOptIn] = useState(false);
  const [confirm, setConfirm] = useState("");
  const [terms, setTerms] = useState(false);

    // UBAH DARI STRING BIASA MENJADI ARRAY KATA SEPERTI INI:
  const welcome = student
    ? register
      ? ["Mulai Perjalanan", " ", "Akademikmu di NASKAH"]
      : ["Lanjutkan", " ", "Ide Besarmu"]
    : register
      ? ["Temani Murid Menjadi", " ", "Versi Terbaiknya"]
      : ["Bimbing Karya,", " ", "Bangun Masa Depan."];

  // Tambahkan state untuk teks yang sedang diketik secara dinamis
  const [displayText, setDisplayText] = useState("");
  
  useEffect(() => {
    // Gabungkan array kata menjadi satu kalimat utuh target
    const fullText = welcome.join(" ");
    let index = 0;
    setDisplayText(""); // Reset teks setiap kali halaman berganti
    
    const interval = setInterval(() => {
      if (index < fullText.length) {
        setDisplayText((prev) => prev + fullText.charAt(index));
        index++;
      } else {
        clearInterval(interval);
      }
    }, 75); // <--- Kecepatan mengetik (dalam milidetik per karakter)

    return () => clearInterval(interval);
  }, [role, mode]); // Efek akan mereset dan mengetik ulang jika role/mode berpindah


  const title = student
    ? register ? "Buat Akun Murid" : "Login Murid"
    : register ? "Daftar Pembimbing" : "Login Pembimbing";

  const switchHref = student
    ? register ? "/login/murid" : "/daftar/murid"
    : register ? "/login/guru" : "/daftar/guru";

  const switchText = register
    ? "Sudah punya akun? "
    : "Belum punya akun? ";

  const switchLink = register
    ? "Masuk di sini"
    : student ? "Daftar di sini" : "Daftar sebagai pembimbing";

  useEffect(() => {
    document.body.classList.add(student ? "student-auth" : "guru-auth");

    return () => {
      document.body.classList.remove("student-auth", "guru-auth");
    };
  }, [student]);

  function say(
    message: string,
    kind: "error" | "success" = "error"
  ) {
    setStatus(message);
    setStatusKind(message ? kind : "");
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
event.preventDefault();
setApprovalPending(false);
say("");

 if (register) {
  if (password.length < 8) {
    return say("Password minimal 8 karakter.");
  }

  if (password !== confirm) {
    return say("Konfirmasi password belum sama.");
  }

  if (!terms) {
    return say("Centang persetujuan terlebih dahulu.");
  }

  if (!student && !whatsappOptIn) {
  return say(
    "Persetujuan penggunaan WhatsApp wajib dicentang untuk pendaftaran pembimbing."
  );
}
}

let normalizedWhatsappPhone = "";

if (register && !student) {
  const normalized = normalizeIndonesianWhatsApp(whatsappPhone);

  if (!normalized) {
    return say(
      "Nomor WhatsApp tidak valid. Gunakan format 08xxxxxxxxxx atau 628xxxxxxxxxx."
    );
  }

  normalizedWhatsappPhone = normalized;
}

setBusy(true);

    try {
      if (register) {
        const metadata = student
          ? {
              full_name: name.trim(),
              nis: nis.trim(),
              class_name: className.trim(),
              requested_role: "murid",
            }
: {
    full_name: name.trim(),
    institution: institution.trim(),
    whatsapp_phone: normalizedWhatsappPhone,
    whatsapp_opt_in: whatsappOptIn,
    requested_role: "guru",
  };

        const { data, error } = await supabase.auth.signUp({
  email: email.trim(),
  password,
  options: {
    data: metadata,
    emailRedirectTo: `${window.location.origin}/login/${role}`,
  },
});

        if (error) throw error;

        // Supabase mengembalikan identities kosong
        // jika email sudah memiliki akun terdaftar.
        if (
          data.user &&
          data.user.identities &&
          data.user.identities.length === 0
        ) {
          return say(
            "Email ini sudah terdaftar di NASKAH. Satu email hanya dapat digunakan untuk satu akun. Silakan masuk menggunakan akun yang sudah kamu miliki."
          );
        }

        say(
          data.session
            ? "Akun berhasil dibuat. Profil akan disambungkan dengan dashboard setelah tahap berikutnya."
            : "Pendaftaran berhasil dikirim. Periksa email untuk konfirmasi akun.",
          "success"
        );

        setPassword("");
        setConfirm("");
      } else {
        const { data, error } =
          await supabase.auth.signInWithPassword({
            email: email.trim(),
            password,
          });

        if (error) throw error;

if (!student) {
  const { data: profile, error: profileError } =
    await supabase
      .from("profiles")
      .select("role, approved")
      .eq("id", data.user.id)
      .maybeSingle();

  // Akun pembimbing sudah terdaftar,
  // tetapi belum disetujui administrator.
  if (
    !profileError &&
    profile?.role === "guru" &&
    profile.approved === false
  ) {
    await supabase.auth.signOut();

    setApprovalPending(true);
    say("");
    return;
  }

  // Pemeriksaan keamanan tetap dipertahankan.
  if (
    profileError ||
    !profile ||
    profile.role !== "guru" ||
    profile.approved !== true
  ) {
    await supabase.auth.signOut();

    throw new Error(
      "Akun belum memiliki akses pembimbing yang disetujui. Hubungi administrator."
    );
  }
}

        window.location.href = role === "murid" ? "/murid" : "/guru";
      }
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Terjadi kesalahan. Coba lagi.";

    say(
      /invalid login credentials/i.test(message)
        ? "Email atau password tidak cocok. Jika belum memiliki akun, silakan daftar terlebih dahulu."
        : message
    );
    } finally {
      setBusy(false);
    }
  }

  async function forgotPassword() {
    if (!email.trim()) {
      return say("Masukkan email terlebih dahulu.");
    }

    setBusy(true);
    say("");

    try {
      const { error } = await supabase.auth.resetPasswordForEmail(
        email.trim()
      );

      if (error) throw error;

      say(
        "Jika email terdaftar, tautan pemulihan akan dikirim. Periksa inbox dan folder spam.",
        "success"
      );
    } catch (error) {
      say(
        error instanceof Error
          ? error.message
          : "Belum bisa mengirim email pemulihan."
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="bg-overlay" aria-hidden="true" />

      <Link
        className="brand"
        href="/"
        aria-label="Kembali ke halaman utama NASKAH"
      >
        <img
          src="/assets/naskah-logo.png"
          alt="NASKAH"
          className="naskah-logo naskah-logo-header"
        />
      </Link>

      <main className={`auth-layout ${register ? "register-layout" : ""}`}>
        <section className="welcome-panel">
          <span className="role-chip">
            <span className="chip-dot" />
            {student ? "RUANG MURID" : "RUANG PEMBIMBING"}
          </span>

          <p className="eyebrow">
            {student
              ? register
                ? "IDE BESAR DIMULAI DI SINI"
                : "TUMBUH LEWAT KARYA"
              : register
                ? "MULAI LANGKAH BAIKMU"
                : "BIMBINGAN DIMULAI DARI SINI"}
          </p>

          <h1 className="welcome-title">
            <span>{welcome}</span>
            <span className="typing-cursor" />
          </h1>

          <p className="welcome-copy">
            {student
              ? register
                ? "Buat akun NASKAH dan mulai perjalanan akademikmu dengan ruang menulis yang lebih terarah."
                : "Setiap ide punya tempat untuk tumbuh. Tulis, kembangkan, dan rapikan naskah akademikmu bersama Nara."
              : register
                ? "Buat akun pembimbing untuk mengelola bimbingan, meninjau naskah, dan memberi umpan balik dalam satu ruang kerja."
                : "Dampingi perjalanan akademik murid, tinjau naskah, berikan masukan, dan bantu setiap ide berkembang menjadi karya terbaik bersama NASKAH."}
          </p>

          <div className="welcome-note">
            <span className="note-spark">✦</span>
            <span>
              <strong>
                {student
                  ? register
                    ? "Olah Gagasan, Lahirkan Tulisan."
                    : "Satu langkah kecil hari ini."
                  : "Setiap masukan berarti"}
              </strong>
              <small>
                {student
                  ? "Karya yang lebih baik dimulai dari sini."
                  : "Bantu murid tumbuh lewat karya terbaiknya."}
              </small>
            </span>
          </div>
        </section>

        <section className="form-panel">
          <div className={`glass-card ${register ? "register-card" : ""}`}>
            <div className="card-brand">
              <img
                src="/assets/naskah-logo.png"
                alt="Logo NASKAH"
                className="naskah-logo naskah-logo-card"
              />
            </div>

            <div className="heading-rule" />

            <p className="form-kicker">
              {student
                ? register
                  ? "LANGKAH PERTAMAMU"
                  : "SENANG MELIHATMU KEMBALI"
                : register
                  ? "SELAMAT DATANG DI NASKAH"
                  : "SELAMAT DATANG KEMBALI"}
            </p>

            <h2>{title}</h2>

            <p className="form-description">
              {register
                ? "Lengkapi data berikut untuk memulai."
                : student
                  ? "Masuk dan lanjutkan perjalanan menulismu."
                  : "Masuk dan lanjutkan perjalanan membimbing murid."}
            </p>

            <form onSubmit={handleSubmit}>
              {register && (
                <div className={student ? "register-grid" : ""}>
                  <div className="field">
                    <label htmlFor="authName">Nama lengkap</label>
                    <input
                      id="authName"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      autoComplete="name"
                      placeholder="Nama lengkap"
                      required
                    />
                  </div>

                  {student ? (
                    <>
                      <div className="field">
                        <label htmlFor="authNis">NIS</label>
                        <input
                          id="authNis"
                          value={nis}
                          onChange={(e) => setNis(e.target.value)}
                          inputMode="numeric"
                          placeholder="Nomor induk siswa"
                          required
                        />
                      </div>

                      <div className="field">
                        <label htmlFor="authEmail">Email</label>
                        <input
                          id="authEmail"
                          type="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          autoComplete="email"
                          placeholder="nama@email.com"
                          required
                        />
                      </div>

                      <div className="field">
                        <label htmlFor="authClass">Kelas</label>
                        <input
                          id="authClass"
                          value={className}
                          onChange={(e) => setClassName(e.target.value)}
                          placeholder="Contoh: XII TKJ 1"
                          required
                        />
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="field">
                        <label htmlFor="authEmail">Email aktif</label>
                        <input
                          id="authEmail"
                          type="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          autoComplete="email"
                          placeholder="nama@email.com"
                          required
                        />
                      </div>

                      <div className="field">
                        <label htmlFor="authInstitution">
                          Sekolah / institusi
                        </label>
                        <input
                          id="authInstitution"
                          value={institution}
                          onChange={(e) =>
                            setInstitution(e.target.value)
                          }
                          autoComplete="organization"
                          placeholder="Nama sekolah atau institusi"
                          required
                        />

                      </div>

                      <div className="field">
                        <label htmlFor="authWhatsapp">
                          Nomor WhatsApp
                        </label>
                        <input
                          id="authWhatsapp"
                          type="tel"
                          value={whatsappPhone}
                          onChange={(e) =>
                            setWhatsappPhone(e.target.value)
                          }
                          autoComplete="tel"
                          placeholder="Contoh: 081234567890"
                          required
                        />
                        <small>
                          Gunakan nomor WhatsApp aktif agar administrator
                          dapat mengirimkan informasi persetujuan akun.
                        </small>
                      </div>
                    </>
                  )}

                </div>
              )}

              {!register && (
                <div className="field">
                  <label htmlFor="authEmail">
                    {student ? "Email" : "Email pembimbing"}
                  </label>
                  <input
                    id="authEmail"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    autoComplete="username"
                    placeholder="Masukkan email"
                    required
                  />
                </div>
              )}

              <div className="field">
                <label htmlFor="authPassword">Password</label>

                <div className="password-wrap">
                  <input
                    id="authPassword"
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete={
                      register ? "new-password" : "current-password"
                    }
                    minLength={register ? 8 : undefined}
                    placeholder={
                      register ? "Minimal 8 karakter" : "Masukkan password"
                    }
                    required
                  />

                  <button
                    type="button"
                    className="password-toggle"
                    onClick={() => setShowPassword(!showPassword)}
                  >
                    {showPassword ? "Sembunyikan" : "Lihat"}
                  </button>
                </div>
              </div>

              {register && (
                <div className="field">
                  <label htmlFor="authConfirm">
                    Konfirmasi password
                  </label>

                  <div className="password-wrap">
                    <input
                      id="authConfirm"
                      type={showConfirm ? "text" : "password"}
                      value={confirm}
                      onChange={(e) => setConfirm(e.target.value)}
                      autoComplete="new-password"
                      minLength={8}
                      placeholder="Ulangi password"
                      required
                    />

                    <button
                      type="button"
                      className="password-toggle"
                      onClick={() => setShowConfirm(!showConfirm)}
                    >
                      {showConfirm ? "Sembunyikan" : "Lihat"}
                    </button>
                  </div>
                </div>
              )}

              {!register && (
                <div className="form-options">
                  <label className="remember">
                    <input type="checkbox" />
                    <span className="custom-check" />
                    <span>Ingat saya</span>
                  </label>

                  <button
                    className="link-button"
                    type="button"
                    onClick={forgotPassword}
                    disabled={busy}
                  >
                    Lupa password?
                  </button>
                </div>
              )}

              {register && (
                <label className="terms">
                  <input
                    type="checkbox"
                    checked={terms}
                    onChange={(e) => setTerms(e.target.checked)}
                  />
                  <span className="custom-check" />
                  <span>
                    {student
                      ? "Saya menyatakan data yang dimasukkan benar dan akan menggunakan NASKAH untuk kegiatan pendidikan."
                      : "Saya menyatakan data yang dimasukkan benar dan akan menggunakan NASKAH untuk kegiatan pendidikan."}
                  </span>
                </label>

              )}

              {register && !student && (
                <div className="field whatsapp-consent">
                  <label
                    htmlFor="authWhatsappConsent"
                    className="checkbox-label"
                  >
                    <input
                      id="authWhatsappConsent"
                      type="checkbox"
                      checked={whatsappOptIn}
                      onChange={(e) =>
                        setWhatsappOptIn(e.target.checked)
                      }
                      required
                    />
                    <span>
                      Saya menyetujui penggunaan nomor WhatsApp tersebut
                      untuk menerima notifikasi administrasi dan informasi
                      status persetujuan akun NASKAH.
                    </span>
                  </label>
                </div>
              )}

              <button
                className="primary-button"

                type="submit"
                disabled={busy}
              >
                <span>
                  {busy
                    ? "Memproses…"
                    : register
                      ? "Buat Akun"
                      : "Masuk"}
                </span>
                <span className="button-arrow">↗</span>
              </button>
            </form>


{approvalPending ? (
  <div className="auth-status error" role="status" aria-live="polite">
    <strong>Akun Menunggu Persetujuan Administrator</strong>

    <p>
      Pendaftaran akun pembimbing berhasil, tetapi akunmu
      belum mendapatkan persetujuan administrator NASKAH.
      Silakan hubungi administrator untuk mengonfirmasi
      aktivasi akun.
    </p>

    <a
      href={`https://wa.me/${ADMIN_WHATSAPP}?text=${encodeURIComponent(
        [
          "Halo Administrator NASKAH!",
          "",
          `Saya sudah mendaftarkan akun Pembimbing dengan email ${email.trim()}. Saya ingin mengonfirmasi persetujuan aktivasi akun saya.`,
          "",
          "Terima kasih.",
        ].join("\n")
      )}`}
      target="_blank"
      rel="noopener noreferrer"
      className="primary-button"
      style={{
        display: "inline-flex",
        justifyContent: "center",
        textDecoration: "none",
        marginTop: "12px",
      }}
    >
      Hubungi Administrator via WhatsApp
    </a>
  </div>
) : (
  status && (
    <div
      className={`auth-status ${statusKind}`}
      role="status"
      aria-live="polite"
    >
      {status}
    </div>
  )
)}

            {!register && student && (
              <div className="access-note">
                <span className="info-icon">i</span>
                <p>
                  Halaman ini khusus untuk murid. Pembimbing menggunakan
                  halaman login khusus.
                </p>
              </div>
            )}

            <p className="switch-line">
              {switchText}
              <Link href={switchHref}>{switchLink}</Link>
            </p>
          </div>

          <footer className="page-footer">
            © NASKAH · Ruang tumbuh untuk setiap karya
          </footer>
        </section>
      </main>
    </>
  );
}