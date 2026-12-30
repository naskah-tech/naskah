export default function ComingSoon({
  eyebrow,
  title,
  description,
}: {
  eyebrow: string;
  title: string;
  description: string;
}) {
  return (
    <>
      <div className="g-heading">
        <div>
          <p className="g-eyebrow">✦ {eyebrow}</p>
          <h1>{title}</h1>
          <p>{description}</p>
        </div>
      </div>

      <section className="g-panel g-empty">
        <div className="g-empty-icon">✦</div>
        <h3>Segera hadir</h3>
        <p>Halaman ini sedang disiapkan dan akan dibuat pada tahap berikutnya.</p>
      </section>
    </>
  );
}