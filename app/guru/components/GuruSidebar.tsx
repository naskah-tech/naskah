"use client";

export type GuruView =
  | "dashboard"
  | "classes"
  | "assignments"
  | "review"
  | "settings";

type Props = {
  avatarStyle?: React.CSSProperties;
  activeView: GuruView;
  onChange: (view: GuruView) => void;
  name: string;
  email: string;
  initial: string;
  classCount: number;
  reviewCount: number;
  open: boolean;
  onLogout: () => void;
};

export default function GuruSidebar({
  activeView,
  onChange,
  name,
  email,
  initial,
  avatarStyle,
  classCount,
  reviewCount,
  open,
  onLogout,
}: Props) {
  const mainMenu: { id: GuruView; icon: string; label: string; badge?: number }[] = [
    { id: "dashboard", icon: "⌂", label: "Dashboard" },
    { id: "classes", icon: "◈", label: "Kelas Saya", badge: classCount },
    { id: "assignments", icon: "▣", label: "Tugas" },
    { id: "review", icon: "✎", label: "Tinjau Naskah", badge: reviewCount },
  ];

  return (
    <aside className={`g-sidebar ${open ? "open" : ""}`}>
      <div className="g-brand">
        <img src="/assets/naskah-logo&bg.png" alt="Logo NASKAH" />
      </div>

      <p className="g-nav-label">MENU</p>

      {mainMenu.map((item) => (
        <button
          key={item.id}
          type="button"
          className={`g-nav ${activeView === item.id ? "active" : ""}`}
          onClick={() => onChange(item.id)}
        >
          <span className="g-nav-icon">{item.icon}</span>
          <span className="g-nav-text">{item.label}</span>
          {item.badge ? <span className="g-nav-badge">{item.badge}</span> : null}
        </button>
      ))}

      <p className="g-nav-label">PERSONAL</p>

      <button
        type="button"
        className={`g-nav ${activeView === "settings" ? "active" : ""}`}
        onClick={() => onChange("settings")}
      >
        <span className="g-nav-icon">⚙</span>
        <span className="g-nav-text">Pengaturan</span>
      </button>

      <div className="g-side-bottom">
        <div className="g-profile">
          <span className="g-profile-avatar" style={avatarStyle}>{initial}</span>
          <div>
            <b>{name}</b>
            <small>{email}</small>
          </div>
          <button type="button" onClick={onLogout} title="Keluar">
            ↪
          </button>
        </div>
      </div>
    </aside>
  );
}