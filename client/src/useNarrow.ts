import { useEffect, useState } from "react";

/** Acompanha uma media query (largura da janela). */
export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const media = window.matchMedia(query);
    const update = () => setMatches(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, [query]);
  return matches;
}

/** Celular em pé: tela estreita, onde mexer no mapa seria impreciso. */
export function useNarrowScreen(): boolean {
  return useMediaQuery("(max-width: 700px)");
}

/** Abaixo de 1100 px não há espaço para popups soltos: o menu encaixa à direita (prancha 44). */
export function useDockedScreen(): boolean {
  return useMediaQuery("(max-width: 1100px)");
}
