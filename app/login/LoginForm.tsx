"use client";

import { useState } from "react";

export interface LoginUser {
  id: string;
  name: string;
  timezone: string;
}

export function LoginForm({ users, next }: { users: LoginUser[]; next: string }) {
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");

  async function login(id: string) {
    setPending(id);
    setError("");
    try {
      const res = await fetch("/api/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ user_id: id }),
      });
      if (res.ok) {
        window.location.assign(next);
        return;
      }
      setError("登录失败，请重试");
    } catch {
      setError("登录失败，请重试");
    }
    setPending("");
  }

  return (
    <div data-testid="login-form">
      {error ? <p data-testid="login-error">{error}</p> : null}
      <ul>
        {users.slice(0, 12).map((u) => (
          <li key={u.id}>
            <button
              type="button"
              data-testid={`login-${u.id}`}
              disabled={pending === u.id}
              onClick={() => void login(u.id)}
            >
              {u.name}（{u.timezone}）
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
