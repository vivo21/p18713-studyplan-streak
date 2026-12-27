import type { ReactNode } from "react";

export const metadata = { title: "studyplan 学习计划" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="zh">
      <body>{children}</body>
    </html>
  );
}
