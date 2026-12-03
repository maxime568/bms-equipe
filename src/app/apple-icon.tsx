import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

/** Icône de BMS Team (écran d'accueil du téléphone) : l'étoile orange sur fond prune, pour la distinguer de BMS Talent et du site. */
export default function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#4a2260" }}>
        <svg width="124" height="124" viewBox="0 0 64 64">
          <path fill="#ff9838" d="M32 11.5l6.2 12.6 13.9 2-10 9.8 2.3 13.8L32 43.2l-12.4 6.5 2.3-13.8-10-9.8 13.9-2z" />
        </svg>
      </div>
    ),
    size,
  );
}
