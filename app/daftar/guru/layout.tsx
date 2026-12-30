import { Metadata } from "next";
import React from "react";

export const metadata: Metadata = {
  title: "Daftar Akun Pembimbing",
};

export default function RegisterGuruLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
