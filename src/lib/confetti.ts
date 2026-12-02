/**
 * Pluie de confettis aux couleurs de BMS, pour fêter une embauche.
 * Sans effet si la personne a demandé à son appareil de réduire les animations.
 */
export function celebrate() {
  if (typeof window === "undefined" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const colors = ["#4a2260", "#ff9838", "#0fa89b", "#ee4c74", "#efeaf6"];
  const layer = document.createElement("div");
  layer.setAttribute("aria-hidden", "true");
  layer.style.cssText = "position:fixed;inset:0;pointer-events:none;overflow:hidden;z-index:100";
  for (let i = 0; i < 110; i++) {
    const piece = document.createElement("span");
    const size = 6 + Math.random() * 8;
    piece.style.cssText = `position:absolute;top:-20px;left:${Math.random() * 100}%;width:${size}px;height:${size * (0.4 + Math.random() * 0.8)}px;background:${
      colors[i % colors.length]
    };border-radius:${Math.random() > 0.6 ? "50%" : "2px"};opacity:.95`;
    piece.animate(
      [
        { transform: "translate3d(0,0,0) rotate(0deg)" },
        { transform: `translate3d(${(Math.random() - 0.5) * 240}px, ${window.innerHeight + 60}px, 0) rotate(${(Math.random() - 0.5) * 1080}deg)`, opacity: 0.9 },
      ],
      { duration: 1800 + Math.random() * 1600, delay: Math.random() * 500, easing: "cubic-bezier(.2,.6,.4,1)", fill: "forwards" },
    );
    layer.appendChild(piece);
  }
  document.body.appendChild(layer);
  window.setTimeout(() => layer.remove(), 4200);
}
