"use client";

import { removePhoto, savePhoto } from "@/app/actions";
import { useAction } from "./useAction";

/** Changer ou retirer une photo de profil : le fichier part dès qu'il est choisi. */
export function PhotoForm({ userId, hasPhoto }: { userId: string; hasPhoto: boolean }) {
  const { pending, run } = useAction();
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]">
      <label className={`cursor-pointer font-semibold text-brand hover:underline ${pending ? "pointer-events-none opacity-50" : ""}`}>
        {pending ? "Envoi…" : hasPhoto ? "Changer la photo" : "Ajouter une photo"}
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="sr-only"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            const data = new FormData();
            data.set("userId", userId);
            data.set("photo", file);
            e.target.value = "";
            run(() => savePhoto(data));
          }}
        />
      </label>
      {hasPhoto && (
        <button type="button" className="text-muted hover:text-ink hover:underline" disabled={pending} onClick={() => run(() => removePhoto(userId))}>
          Retirer
        </button>
      )}
    </div>
  );
}
