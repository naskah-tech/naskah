import "./auth.css";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./naskah.css";

export const metadata: Metadata = {
  title: "NASKAH",
  description: "Ruang menulis bersama Nara",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="id">
      <body>{children}</body>
    </html>
  );
}
