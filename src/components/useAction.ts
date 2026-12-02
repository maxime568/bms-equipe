"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import type { Result } from "@/app/actions";
import { celebrate } from "@/lib/confetti";
import { toast } from "./Toaster";

/** Lance une action serveur, puis affiche le résultat : message, confettis quand il y a de quoi se réjouir. */
export function useAction() {
  const [pending, start] = useTransition();
  const router = useRouter();
  const run = (action: () => Promise<Result>, after?: (ok: boolean) => void) =>
    start(async () => {
      let result: Result;
      try {
        result = await action();
      } catch {
        result = { ok: false, error: "Un problème est survenu. Réessaie dans un instant." };
      }
      if (result.ok) {
        if (result.message) toast(result.message);
        if (result.celebrate) celebrate();
        router.refresh();
      } else toast(result.error, "error");
      after?.(result.ok);
    });
  return { pending, run };
}
