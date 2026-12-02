"use client";

import { signIn, signOut } from "next-auth/react";
import { useState } from "react";

export function SignOutButton() {
  return (
    <button onClick={() => signOut({ callbackUrl: "/login" })} className="text-[13px] text-white/70 hover:text-white hover:underline">
      Se déconnecter
    </button>
  );
}

export function GoogleButton() {
  return (
    <button onClick={() => signIn("google", { callbackUrl: "/" })} className="btn-primary w-full">
      Se connecter avec Google
    </button>
  );
}

/** Comptes de démonstration ; un mot de passe partagé est demandé quand la démo est en ligne. */
export function DemoLogin({ users, passwordRequired }: { users: { email: string; label: string }[]; passwordRequired: boolean }) {
  const [password, setPassword] = useState("");
  return (
    <div className="space-y-2">
      {passwordRequired && (
        <input
          className="input"
          type="password"
          placeholder="Mot de passe de la démo"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          aria-label="Mot de passe de la démo"
        />
      )}
      {users.map((u) => (
        <button
          key={u.email}
          onClick={() => signIn("credentials", { email: u.email, password, callbackUrl: "/" })}
          className="btn-secondary w-full justify-start"
        >
          {u.label}
        </button>
      ))}
    </div>
  );
}
