import { Metadata } from "next";
import React from "react";

export const metadata: Metadata = {
  title: "Masuk Akun Pembimbing",
};

export default function LoginGuruLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
