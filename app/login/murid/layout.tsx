import { Metadata } from "next";
import React from "react";

export const metadata: Metadata = {
  title: "Masuk Akun Murid",
};

export default function LoginMuridLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
