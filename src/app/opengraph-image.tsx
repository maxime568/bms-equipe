import { ImageResponse } from "next/og";

// Image d'aperçu quand on colle le lien de l'outil dans Slack, WhatsApp ou un e-mail. Elle ne contient aucune donnée.
export const alt = "BMS Team : congés, équipe et vie d'équipe de BMS International";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", position: "relative", background: "linear-gradient(112deg, #23142f 0%, #4a2260 52%, #7a3277 100%)", color: "#fff", fontFamily: "sans-serif" }}>
        <svg width="1200" height="630" viewBox="0 0 1200 630" style={{ position: "absolute", top: 0, left: 0 }}>
          <circle cx="930" cy="300" r="290" fill="none" stroke="#ffffff" strokeOpacity="0.07" strokeWidth="2" />
          <circle cx="930" cy="300" r="220" fill="none" stroke="#ffffff" strokeOpacity="0.1" strokeWidth="2" />
          <circle cx="930" cy="300" r="160" fill="#ff9838" fillOpacity="0.2" />
          <circle cx="930" cy="300" r="112" fill="#ff9838" />
          <circle cx="1120" cy="96" r="11" fill="#ee4c74" />
          <circle cx="690" cy="150" r="6" fill="#ffffff" fillOpacity="0.5" />
          <path d="M420 500c110-44 190 38 300 0s190-38 300 0 190 38 300 0v140H420z" fill="#0fa89b" />
          <path d="M340 552c110-38 190 32 300 0s190-32 300 0 190 32 300 0v90H340z" fill="#0b7d73" />
        </svg>
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", padding: "0 84px", position: "relative" }}>
          <div style={{ display: "flex", alignItems: "center", fontSize: 30, color: "rgba(255,255,255,0.7)" }}>BMS International</div>
          <div style={{ display: "flex", fontSize: 124, fontWeight: 800, letterSpacing: -4, lineHeight: 1.05, marginTop: 8 }}>BMS Team</div>
          <div style={{ display: "flex", fontSize: 38, color: "rgba(255,255,255,0.82)", marginTop: 18, maxWidth: 560 }}>Congés, équipe et vie d'équipe, au même endroit.</div>
        </div>
      </div>
    ),
    size,
  );
}
