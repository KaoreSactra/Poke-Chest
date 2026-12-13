import type { SlotRef } from "./api";
import { motionOn } from "./theme";

const element = ({ place, box, slot }: SlotRef) => document.querySelector(`[data-slot="${place}:${box}:${slot}"]`);

function sparks(x: number, y: number) {
  for (let i = 0; i < 14; i++) {
    const spark = document.createElement("i");
    const angle = (i / 14) * 6.28;
    spark.className = "faisca";
    spark.style.cssText = `left:${x}px;top:${y}px;background:${i % 2 ? "var(--t1)" : "#fff"}`;
    document.body.append(spark);
    spark.animate(
      [
        { transform: "none", opacity: 1 },
        { transform: `translate(${Math.cos(angle) * 55}px,${Math.sin(angle) * 55}px) rotate(200deg) scale(.2)`, opacity: 0 },
      ],
      { duration: 550, easing: "cubic-bezier(.2,.8,.2,1)" },
    ).onfinish = () => spark.remove();
  }
}

/** Anota de onde o Pokémon sai; o que volta faz o voo em arco, depois que o movimento é confirmado. */
export function prepareFlight(from: SlotRef, to: SlotRef) {
  const sprite = element(from)?.querySelector("img");
  const start = sprite?.getBoundingClientRect();
  const end = element(to)?.getBoundingClientRect();

  return async () => {
    if (!sprite || !start || !end || !motionOn()) return;
    const flyer = sprite.cloneNode() as HTMLImageElement;
    flyer.className = "voador";
    flyer.style.cssText = `left:${start.x}px;top:${start.y}px;width:${start.width}px;height:${start.height}px`;
    document.body.append(flyer);
    sprite.style.visibility = "hidden";

    const dx = end.x + end.width / 2 - start.x - start.width / 2;
    const dy = end.y + end.height / 2 - start.y - start.height / 2;
    if (to.place === "vault") {
      document.querySelector(".marca")?.animate([{ transform: "none" }, { transform: "scale(1.35)" }, { transform: "none" }], 700);
    }
    const flight = flyer.animate(
      [
        { transform: "none" },
        { transform: `translate(${dx / 2}px,${dy / 2 - 120}px) scale(1.6) rotate(${dx > 0 ? 12 : -12}deg)`, offset: 0.5 },
        { transform: `translate(${dx}px,${dy}px)` },
      ],
      { duration: 620, easing: "cubic-bezier(.45,.05,.35,1)", fill: "forwards" },
    );
    // Se a tela for trocada no meio do voo, a animação é cancelada: não é erro do movimento.
    await flight.finished.catch(() => {});
    sparks(end.x + end.width / 2, end.y + end.height / 2);
    flyer.remove();
    sprite.style.visibility = "";
  };
}
