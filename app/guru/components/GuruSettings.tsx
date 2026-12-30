"use client";

import { useState } from "react";
import { avatarPalette, avatarStyle } from "../../lib/avatar";

type Props = {
  name: string;
  email: string;
  bio: string;
  initial: string;
  avatarColor: string;
  stats: { classes: number; students: number; assignments: number };
  onSave: (name: string, bio: string) => Promise<void>;
  onPickColor: (hex: string) => void;
  onToast: (message: string) => void;
};

export default function GuruSettings({
  name,
  email,
  bio,
  initial,
  avatarColor,
  stats,
  onSave,
  onPickColor,
  onToast,
}: Props) {
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [draftName, setDraftName] = useState(name);
  const [draftBio, setDraftBio] = useState(bio);

  const firstName = name.trim().split(/\s+/)[0] || "Pembimbing";

  function startEdit() {
    setDraftName(name);
    setDraftBio(bio);
    setEditing(true);
  }

  async function submit() {
    const cleanName = draftName.trim();
    const cleanBio = draftBio.trim();

    if (!cleanName) return onToast("Nama tidak boleh kosong.");
    if (cleanName.length > 40) return onToast("Nama maksimal 40 karakter.");
    if (cleanBio.length > 90) return onToast("Kalimat personal maksimal 90 karakter.");

    setSaving(true);
    try {
      await onSave(cleanName, cleanBio);
      setEditing(false);
    } catch (error) {
      console.error("Gagal menyimpan profil:", error);
      onToast(error instanceof Error ? error.message : "Gagal menyimpan profil.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <div className="g-heading">
        <div>
          <p className="g-eyebrow">✦ PERSONAL</p>
          <h1>Pengaturan</h1>
          <p>Kelola profil dan preferensi akun pembimbing NASKAH anda.</p>
        </div>
      </div>

      {/* BANNER */}
      <section className="g-set-hero">
        <span className="g-spark s1">✦</span>
        <span className="g-spark s2">✧</span>
        <span className="g-spark s3">✦</span>

        <div className="g-set-avatar-wrap">
          <div className="g-set-avatar" style={avatarStyle(avatarColor)}>
            {initial}
          </div>
          <span className="g-set-badge">☆</span>
        </div>

        <div className="g-set-hero-text">
          <span className="g-sticker">✦ PEMBIMBING NASKAH</span>
          <h2>Halo, {firstName}!</h2>
          <p className="g-set-bio">{bio || "Membimbing karya, satu kalimat demi kalimat."}</p>
          <span className="g-set-email">✉ {email}</span>
        </div>

        <img className="g-set-mascot" src="/assets/nara_hi_guru.png" alt="" />
      </section>

      <div className="g-set-grid">
        {/* PROFIL */}
        <section className="g-set-card">
          <div className="g-set-head">
            <span className="g-set-icon pink">♙</span>
            <div>
              <h3>Profil anda</h3>
              <p>Tuliskan sedikit tentang diri anda.</p>
            </div>
          </div>

          {!editing ? (
            <div className="g-set-view">
              <div className="g-set-detail">
                <span>Nama tampilan</span>
                <strong>{name}</strong>
              </div>
              <div className="g-set-detail">
                <span>Kalimat personal</span>
                <strong>{bio}</strong>
              </div>
              <div className="g-set-detail">
                <span>Alamat email</span>
                <strong>{email}</strong>
              </div>

              <button type="button" className="g-set-btn soft" onClick={startEdit}>
                ✎ Edit profil
              </button>
            </div>
          ) : (
            <div className="g-set-edit">
              <div className="g-set-field">
                <label htmlFor="g-set-name">Nama tampilan</label>
                <input
                  id="g-set-name"
                  type="text"
                  maxLength={40}
                  value={draftName}
                  onChange={(event) => setDraftName(event.target.value)}
                />
                <small>{draftName.length}/40</small>
              </div>

              <div className="g-set-field">
                <label htmlFor="g-set-bio">Kalimat personal</label>
                <input
                  id="g-set-bio"
                  type="text"
                  maxLength={90}
                  placeholder="Contoh: Senang melihat murid tumbuh lewat tulisan"
                  value={draftBio}
                  onChange={(event) => setDraftBio(event.target.value)}
                />
                <small>{draftBio.length}/90</small>
              </div>

              <div className="g-set-field">
                <label htmlFor="g-set-email">Alamat email</label>
                <input id="g-set-email" type="email" value={email} readOnly />
                <small>Email berasal dari akun yang sedang masuk.</small>
              </div>

              <div className="g-set-actions">
                <button
                  type="button"
                  className="g-set-btn ghost"
                  disabled={saving}
                  onClick={() => setEditing(false)}
                >
                  Batal
                </button>
                <button
                  type="button"
                  className="g-set-btn solid"
                  disabled={saving}
                  onClick={submit}
                >
                  {saving ? "Menyimpan..." : "Simpan profil"}
                </button>
              </div>
            </div>
          )}
        </section>

        {/* KOLOM KANAN */}
        <div className="g-set-side">
          <section className="g-set-card">
            <div className="g-set-head">
              <span className="g-set-icon gold">✿</span>
              <div>
                <h3>Warna profil</h3>
                <p>Pilih warna kesukaan anda.</p>
              </div>
            </div>

            <div className="g-swatches">
              {avatarPalette.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  title={hex}
                  aria-label={`Warna ${hex}`}
                  className={`g-swatch ${
                    avatarColor.toLowerCase() === hex ? "selected" : ""
                  }`}
                  style={{ background: hex }}
                  onClick={() => onPickColor(hex)}
                />
              ))}

              <label className="g-swatch custom" title="Pilih warna sendiri">
                <span>＋</span>
                <input
                  type="color"
                  value={avatarColor}
                  onChange={(event) => onPickColor(event.target.value)}
                />
              </label>
            </div>
          </section>

          <section className="g-set-card">
            <div className="g-set-head">
              <span className="g-set-icon blue">✦</span>
              <div>
                <h3>Tentang akun</h3>
                <p>Informasi akun pembimbing anda.</p>
              </div>
            </div>

            <div className="g-set-row">
              <span>Peran</span>
              <b>Pembimbing</b>
            </div>
            <div className="g-set-row">
              <span>Status akun</span>
              <b className="g-set-online"><i /> Aktif</b>
            </div>
            <div className="g-set-row">
              <span>Kelas diampu</span>
              <b>{stats.classes}</b>
            </div>
            <div className="g-set-row">
              <span>Total murid</span>
              <b>{stats.students}</b>
            </div>
            <div className="g-set-row">
              <span>Tugas dibuat</span>
              <b>{stats.assignments}</b>
            </div>

            <p className="g-set-note">
              ⓘ Pengaturan keamanan dan preferensi lainnya akan hadir di tahap berikutnya.
            </p>
          </section>
        </div>
      </div>
    </>
  );
}