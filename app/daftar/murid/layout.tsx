import { Metadata } from "next";
import React from "react";

export const metadata: Metadata = {
  title: "Daftar Akun Murid",
};

export default function RegisterMuridLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
