"use client";

import { useEffect, useState } from "react";
import { supabase } from "./lib/supabase";

export default function Home() {
    const [stats, setStats] = useState({
    completedDocuments: 0,
    naraMessages: 0,
    registeredStudents: 0,
  });

  const [statsLoaded, setStatsLoaded] = useState(false);

  useEffect(() => {
    let active = true;

    async function loadStats() {
      const { data, error } = await supabase.rpc(
        "get_naskah_landing_stats"
      );

      if (error) {
        console.error("Gagal mengambil statistik NASKAH:", error);
        if (active) setStatsLoaded(true);
        return;
      }

      if (active && data) {
        setStats({
          completedDocuments: Number(data.completed_documents ?? 0),
          naraMessages: Number(data.nara_messages ?? 0),
          registeredStudents: Number(data.registered_students ?? 0),
        });
      }

      if (active) setStatsLoaded(true);
    }

    loadStats();

    return () => {
      active = false;
    };
  }, []);

    useEffect(() => {
    if (!statsLoaded) return;

    const counterObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;

        const el = entry.target as HTMLElement;
        const end = Number(el.dataset.count || 0);
        const suffix = el.dataset.suffix || "";
        const start = performance.now();

        const tick = (now: number) => {
          const progress = Math.min((now - start) / 1400, 1);
          const eased = 1 - Math.pow(1 - progress, 3);

          el.textContent =
            Math.round(end * eased).toLocaleString("id-ID") + suffix;

          if (progress < 1) requestAnimationFrame(tick);
        };

        requestAnimationFrame(tick);
        counterObserver.unobserve(el);
      });
    }, { threshold: 0.5 });

    document.querySelectorAll("[data-count]").forEach((el) => {
      counterObserver.observe(el);
    });

    return () => counterObserver.disconnect();
  }, [statsLoaded, stats]);

  useEffect(() => {
    // Reveal elements when they enter the viewport.
    const revealObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("in");
          revealObserver.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12 });
    document.querySelectorAll(".reveal").forEach((el) => revealObserver.observe(el));



    // Original NASKAH hero typewriter.
    const headline = document.getElementById("typing-headline");
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (headline) {
      const phrases = ["Tulis Naskah,\nNara standby!", "Ide Mengalir,\nKarya Hadir.", "Satu Karya,\nSejuta Makna.", "Temukan Arti\nDalam Kata."];
      const typingSpeed = 100, deletingSpeed = 60, pauseAfterTyping = 3500, pauseBetweenPhrases = 1000;
      let phraseIndex = 0, charIndex = 0, deleting = false;
      const typeLoop = () => {
        const phrase = phrases[phraseIndex];
        if (!deleting) {
          charIndex++; headline.textContent = phrase.slice(0, charIndex);
          if (charIndex >= phrase.length) { deleting = true; timer = setTimeout(typeLoop, pauseAfterTyping); }
          else timer = setTimeout(typeLoop, typingSpeed);
        } else {
          charIndex--; headline.textContent = phrase.slice(0, charIndex);
          if (charIndex <= 0) { deleting = false; phraseIndex = (phraseIndex + 1) % phrases.length; timer = setTimeout(typeLoop, pauseBetweenPhrases); }
          else timer = setTimeout(typeLoop, deletingSpeed);
        }
      };
      typeLoop();
    }

    // Highlight the navbar item for the section currently in view.
    const navLinks = Array.from(document.querySelectorAll<HTMLAnchorElement>(".nav-links a"));
    const sections = navLinks.map((link) => {
      const id = link.getAttribute("href");
      const section = id?.startsWith("#") ? document.querySelector(id) : null;
      return section ? { link, section } : null;
    }).filter((item): item is { link: HTMLAnchorElement; section: Element } => Boolean(item));
    const setActive = (active: HTMLAnchorElement) => {
      navLinks.forEach((link) => {
        const selected = link === active;
        link.classList.toggle("active", selected);
        if (selected) link.setAttribute("aria-current", "location");
        else link.removeAttribute("aria-current");
      });
    };
    sections.forEach(({ link }) => link.addEventListener("click", () => setActive(link)));
    const sectionObserver = new IntersectionObserver((entries) => {
      const visible = entries.filter((entry) => entry.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
      if (visible.length) {
        const active = sections.find((item) => item.section === visible[0].target);
        if (active) setActive(active.link);
      }
    }, { rootMargin: "-15% 0px -70% 0px", threshold: 0 });
    sections.forEach(({ section }) => sectionObserver.observe(section));
    const initial = sections.find(({ link }) => link.getAttribute("href") === window.location.hash);
    const home = navLinks.find((link) => link.getAttribute("href") === "#beranda");
    if (initial) setActive(initial.link); else if (home) setActive(home);

    return () => {
      revealObserver.disconnect(); sectionObserver.disconnect();
      if (timer) clearTimeout(timer);
    };
  }, []);

  return (
    <main className="naskah-home">


<nav className={"nav"}>
<a className={"brand"} href={"/"}>
<img src={"/assets/naskah-logo.png"} alt={"Logo NASKAH"} className={"brand-logo"} />
</a>
<div className={"nav-links"}>
<a href={"#beranda"} target={"_self"}>Beranda</a>
<a href={"#kenal-nara"} target={"_self"}>Kenal Nara</a>
</div>
<a href={"#ruang"} className={"btn btn-primary btn-sm"} id={"openAuthBtn"} target={"_self"}>
  Masuk Ruang
</a>
</nav>

<header className={"hero"} id={"beranda"}>
<div className={"blob"} style={{width: "480px", height: "480px", background: "#E8A0AC", top: "-120px", left: "-160px"}}></div>
<div className={"blob"} style={{width: "420px", height: "420px", background: "#EFD9B4", bottom: "-80px", right: "-100px"}}></div>
<div className={"hero-copy reveal in"}>
<span className={"eyebrow"}><span className={"dot"}></span> Platform Penulisan Akademik Digital</span>
<h1 className={"typewriter-heading"}>
<span id={"typing-headline"}></span><span className={"typing-cursor"} aria-hidden={"true"}>|</span>
</h1>
<p className={"lead"}><b>Naskah</b> adalah academic document workspace berbasis website yang membantu Siswa membuat, mengatur, merevisi, dan mendapat bimbingan terhadap dokumen secara digital. Dengan AI Assistant <b>Nara</b> yang siap 24/7.</p>
<div className={"hero-cta"}>
<a href={"#ruang"} className={"btn btn-primary btn-sm"} id={"openAuthBtn"} target={"_self"}>
  Mulai Menulis <svg width={"16"} height={"16"} viewBox={"0 0 24 24"} fill={"none"} stroke={"currentColor"} strokeWidth={"2.5"}><path d={"M5 12h14M13 6l6 6-6 6"}></path></svg>
</a>

<a className={"btn btn-ghost"} href={"#kenal-nara"} target={"_self"}>Kenalan sama Nara</a>
<span className={"note"}>✦ Gratis untuk <b>kelasmu</b></span>
</div>
</div>
<div className={"hero-visual reveal in"}>
<div className={"mascot-stage"}>
<img src={"/assets/nara-mascot.png"} alt={"Nara, maskot AI NASKAH"} className={"mascot-float"} style={{filter: "drop-shadow(0 30px 40px rgba(90,20,32,.3))"}} />
<div className={"float-card fc-1"}>
<span className={"ico"}><svg width={"18"} height={"18"} viewBox={"0 0 24 24"} fill={"none"} stroke={"#A62639"} strokeWidth={"2"}><path d={"M4 7V5h16v2M12 5v14M9 19h6"}></path></svg></span>
<div>Ejaan diperbaiki<small>3 perbaikan otomatis</small></div>
</div>
<div className={"float-card fc-2"}>
<span className={"ico"}><svg width={"18"} height={"18"} viewBox={"0 0 24 24"} fill={"none"} stroke={"#A66A1F"} strokeWidth={"2"}><path d={"M12 2l2.4 6.9H21l-5.3 4.2 2 7.1-5.7-4.3L6.3 20l2-7.1L3 8.9h6.6z"}></path></svg></span>
<div>Struktur rapi ✓<small>Bab I–III lengkap</small></div>
</div>
<div className={"float-card fc-3"}>
<span className={"ico"}><svg width={"18"} height={"18"} viewBox={"0 0 24 24"} fill={"none"} stroke={"#A62639"} strokeWidth={"2"}><path d={"M21 11.5a8.4 8.4 0 01-8.5 8.4 8.6 8.6 0 01-3.8-.9L3 20l1.1-4.6a8.3 8.3 0 01-.9-3.9A8.4 8.4 0 0111.7 3a8.4 8.4 0 018.3 8.5z"}></path></svg></span>
<div>Nara online<small>Siap bantu kapan aja</small></div>
</div>
</div>
</div>
</header>

<div className={"marquee"}>
<div className={"marquee-track"}>
<span>Penulisan Akademik <i className={"star"}>✦</i> Periksa Struktur <i className={"star"}>✦</i> Periksa Ejaan <i className={"star"}>✦</i> Saran AI <i className={"star"}>✦</i> Jelaskan & Parafrasa <i className={"star"}>✦</i> Bimbingan Digital <i className={"star"}>✦</i></span>
<span>Penulisan Akademik <i className={"star"}>✦</i> Periksa Struktur <i className={"star"}>✦</i> Periksa Ejaan <i className={"star"}>✦</i> Saran AI <i className={"star"}>✦</i> Jelaskan & Parafrasa <i className={"star"}>✦</i> Bimbingan Digital <i className={"star"}>✦</i></span>
</div>
</div>

<section id={"kenal-nara"}>
<div className={"sec-head reveal"}>
<span className={"eyebrow"}><span className={"dot"}></span> AI Assistant</span>
<h2>Nara bisa apa aja?</h2>
<p>Nara (Navigasi Asisten Riset Akademik) — teman nulis yang nggak pernah bosen diceletukin tengah malam sebelum deadline.</p>
</div>
<div className={"features"}>
<div className={"f-card reveal"}>
<div className={"f-ico"}><svg width={"26"} height={"26"} viewBox={"0 0 24 24"} fill={"none"} stroke={"#A62639"} strokeWidth={"2"}><path d={"M4 7V5h16v2M12 5v14M9 19h6"}></path></svg></div>
<h3>Periksa Ejaan</h3>
<p>Deteksi typo dan salah ketik bahasa Indonesia & Inggris, langsung dikasih saran perbaikannya. Nggak ada lagi "karena" jadi "kareana" lolos begitu aja.</p>
<span className={"f-num"}>01</span>
</div>
<div className={"f-card reveal"}>
<div className={"f-ico"}><svg width={"26"} height={"26"} viewBox={"0 0 24 24"} fill={"none"} stroke={"#A62639"} strokeWidth={"2"}><circle cx={"12"} cy={"12"} r={"9"}></circle><path d={"M9.5 9.3a2.5 2.5 0 014.9.7c0 1.6-2.4 2-2.4 3.2M12 17h.01"}></path></svg></div>
<h3>Jelaskan</h3>
<p>Bingung sama teori, metode, atau istilah akademik? Tanya Nara! Dijelasin sederhana kayak teman cerita, bukan kayak baca kamus.</p>
<span className={"f-num"}>02</span>
</div>
<div className={"f-card reveal"}>
<div className={"f-ico"}><svg width={"26"} height={"26"} viewBox={"0 0 24 24"} fill={"none"} stroke={"#A62639"} strokeWidth={"2"}><path d={"M4 6h16M4 12h10M4 18h13"}></path></svg></div>
<h3>Periksa Struktur</h3>
<p>Nara baca kerangka naskahmu dan kasih tahu kalau Bab II mendadak nge-lompat ke kesimpulan, atau daftar pustaka numpuk di tengah.</p>
<span className={"f-num"}>03</span>
</div>
<div className={"f-card reveal"}>
<div className={"f-ico"}><svg width={"26"} height={"26"} viewBox={"0 0 24 24"} fill={"none"} stroke={"#A62639"} strokeWidth={"2"}><path d={"M12 2l2.4 6.9H21l-5.3 4.2 2 7.1-5.7-4.3L6.3 20l2-7.1L3 8.9h6.6z"}></path></svg></div>
<h3>Saran AI</h3>
<p>Ide kalimat pembuka, parafrasa yang lebih akademis, sampai transisi antar-paragraf, Nara kasih opsi.</p>
<span className={"f-num"}>04</span>
</div>
</div>
<div className={"stats reveal"} style={{ marginTop: "70px" }}>
  <div className={"stat"}>
    <b data-count={stats.completedDocuments}>0</b>
    <span>Naskah Selesai</span>
  </div>

  <div className={"stat"}>
    <b data-count={stats.naraMessages}>0</b>
    <span>Pesan dari Nara</span>
  </div>

  <div className={"stat"}>
    <b data-count={stats.registeredStudents}>0</b>
    <span>Siswa Terdaftar</span>
  </div>
</div>
</section>

<section id={"ruang"}>
<div className={"sec-head reveal"}>
<span className={"eyebrow"}><span className={"dot"}></span> Academic Document Workspace</span>
<h2>Dua ruang, satu tujuan: naskah beres</h2>
<p>Pilih peranmu. Siswa fokus menulis, Pembimbing fokus merevisi — semua terhubung di satu workspace yang sama.</p>
</div>
<div className={"rooms"}>
<a className={"room-card room-murid reveal"} href={"/login/murid"} target={"_blank"} rel={"noopener noreferrer"}>
<span className={"room-tag"}>Masuk Ruang Siswa ➜</span>
<h3>Ruang Siswa 🏆</h3>
<p>Workspace menulis pribadi dengan editor cerdas. Chat Nara di samping dokumen, pantau progres, dan kumpulkan tugas tanpa ribet.</p>
<ul className={"room-list"}>
<li><svg width={"16"} height={"16"} viewBox={"0 0 24 24"} fill={"none"} stroke={"#E8C87E"} strokeWidth={"2.5"}><path d={"M20 6L9 17l-5-5"}></path></svg> Editor + AI assistant real-time</li>
<li><svg width={"16"} height={"16"} viewBox={"0 0 24 24"} fill={"none"} stroke={"#E8C87E"} strokeWidth={"2.5"}><path d={"M20 6L9 17l-5-5"}></path></svg> Manajemen dokumen & draft</li>
<li><svg width={"16"} height={"16"} viewBox={"0 0 24 24"} fill={"none"} stroke={"#E8C87E"} strokeWidth={"2.5"}><path d={"M20 6L9 17l-5-5"}></path></svg> Kirim ke pembimbing dalam 1 klik!</li>
</ul>
</a>
<a className={"room-card room-guru reveal"} href={"/login/guru"} target={"_blank"} rel={"noopener noreferrer"}>
<span className={"room-deco"} style={{background: "#7B1E2B"}}></span>
<span className={"room-tag"}>Masuk Ruang Pembimbing ➜</span>
<h3>Ruang Pembimbing ✍️</h3>
<p>Dashboard bimbingan: pantau seluruh Siswa, beri tugas, review naskah dengan anotasi, dan nilai tanpa tumpukan kertas.</p>
<ul className={"room-list"}>
<li><svg width={"16"} height={"16"} viewBox={"0 0 24 24"} fill={"none"} stroke={"#7B1E2B"} strokeWidth={"2.5"}><path d={"M20 6L9 17l-5-5"}></path></svg> Monitoring progres Siswa bimbingan</li>
<li><svg width={"16"} height={"16"} viewBox={"0 0 24 24"} fill={"none"} stroke={"#7B1E2B"} strokeWidth={"2.5"}><path d={"M20 6L9 17l-5-5"}></path></svg> Review & anotasi terpampang</li>
<li><svg width={"16"} height={"16"} viewBox={"0 0 24 24"} fill={"none"} stroke={"#7B1E2B"} strokeWidth={"2.5"}><path d={"M20 6L9 17l-5-5"}></path></svg> Penilaian & feedback terstruktur</li>
</ul>
</a>
</div>
</section>

<footer>
<div className={"foot-grid"}>
<div>
<div className={"brand footer-brand"}>
<img src={"/assets/naskah-logo&bg.png"} alt={"Logo NASKAH"} className={"footer-logo"} />
</div>
<p>Perancangan Platform Bimbingan Akademik Digital Berbasis Website Dengan Asisten Kecerdasan Buatan.</p>
</div>
<div style={{display: "flex", gap: "60px", flexWrap: "wrap"}}>
<div>
<b style={{fontSize: ".85rem", letterSpacing: ".08em", textTransform: "uppercase", opacity: ".7"}}>Platform</b>
<p style={{marginTop: "22px"}}><a href={"login/murid"} target={"_self"}>Ruang Siswa</a><br /><br /><a href={"login/guru"} target={"_self"}>Ruang Pembimbing</a></p>
</div>
<div>
<b style={{fontSize: ".85rem", letterSpacing: ".08em", textTransform: "uppercase", opacity: ".7"}}>Proyek</b>
<p style={{marginTop: "22px"}}>Tugas Akhir Pemrograman Web<br />
</p></div>
</div>
</div>
<div className={"foot-bottom"}>
<span>© 2026 Naskah.</span>
</div>
</footer>






    </main>
  );
}
