import { pool } from "@/lib/db";
import { LoginForm } from "./LoginForm";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const sp = await searchParams;
  const next = typeof sp.next === "string" && sp.next.startsWith("/") ? sp.next : "/";
  const r = await pool.query(`SELECT id, name, timezone FROM users ORDER BY id LIMIT 12`);
  return (
    <main>
      <h1>选择学员登录</h1>
      <LoginForm users={r.rows as { id: string; name: string; timezone: string }[]} next={next} />
    </main>
  );
}
