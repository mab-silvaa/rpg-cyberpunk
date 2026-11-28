import { useState } from "react";

/** Quantos itens do histórico chegaram enquanto a aba não estava aberta (zera ao abrir). */
export function useUnseen(items: { at: string }[], viewing: boolean): number {
  const latest = items.reduce((max, i) => (i.at > max ? i.at : max), "");
  const [seenAt, setSeenAt] = useState(latest);
  if (viewing && seenAt !== latest) setSeenAt(latest);
  return viewing ? 0 : items.filter((i) => i.at > seenAt).length;
}
