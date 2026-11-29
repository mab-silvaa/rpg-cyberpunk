import { useRef, useState, type ReactNode } from "react";
import type {
  CharacterData,
  CharacterReply,
  CharacterView,
  InitiativeView,
  RollReply,
  RollRequest,
  TokenView,
} from "@vtt/shared";
import { api } from "./api";
import { openSheetWindow } from "./SheetWindow";
import { useConfirm, type MenuItem } from "./ui";

/**
 * Ações do botão "Mais" do cartão do token (prancha 30, seção 01). O mestre, em token de NPC:
 * rolar iniciativa, esconder, derrotado, duplicar, foto e remover (com confirmação). O dono, no
 * próprio token: iniciativa, ficha em janela solta e foto.
 */
export function useTokenMenu({
  isGm,
  selfId,
  initiative,
  characters,
  onRoll,
  onTokenChange,
  onTokenRemove,
  onSaveCharacter,
}: {
  isGm: boolean;
  selfId: number;
  initiative: InitiativeView;
  characters: CharacterView[];
  onRoll: (request: RollRequest) => Promise<RollReply>;
  onTokenChange: (token: TokenView) => void;
  onTokenRemove: (id: number) => void;
  onSaveCharacter: (id: number, patch: Partial<CharacterData>) => Promise<CharacterReply>;
}): {
  items: (token: TokenView) => MenuItem[];
  error: { tokenId: number; message: string } | null;
  input: ReactNode;
} {
  const confirm = useConfirm();
  const [error, setError] = useState<{ tokenId: number; message: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const photoFor = useRef<TokenView | null>(null);

  const run = async (token: TokenView, action: () => Promise<void>, failure: string) => {
    setError(null);
    try {
      await action();
    } catch (e) {
      setError({ tokenId: token.id, message: e instanceof Error ? e.message : failure });
    }
  };

  const changePhoto = (token: TokenView) => {
    photoFor.current = token;
    fileRef.current?.click();
  };

  const input = (
    <input
      ref={fileRef}
      type="file"
      accept="image/png,image/jpeg,image/webp,image/gif"
      hidden
      aria-label="Nova foto do token"
      onChange={(e) => {
        const file = e.target.files?.[0];
        e.target.value = "";
        const token = photoFor.current;
        if (!file || !token) return;
        void run(
          token,
          async () => {
            const image = await api.uploadImage(file);
            onTokenChange(await api.setTokenPhoto(token.id, image.id));
          },
          "Não foi possível trocar a foto. Tente de novo.",
        );
      }}
    />
  );

  const items = (token: TokenView): MenuItem[] => {
    const entry = initiative.entries.find((e) => e.tokenId === token.id);
    const rolled = entry !== undefined && entry.value !== null;
    if (isGm) {
      const list: MenuItem[] = [
        {
          label: "Rolar iniciativa",
          icon: "dice",
          disabled: rolled,
          reason: "já rolada",
          onSelect: () =>
            void run(
              token,
              async () => {
                const view = await api.initiativeFromTokens([token.id]);
                const added = view.entries.find((e) => e.tokenId === token.id);
                if (added) await api.rollInitiative([added.id]);
              },
              "Não foi possível rolar. Tente de novo.",
            ),
        },
        {
          label: token.hidden ? "Mostrar aos jogadores" : "Esconder do mapa",
          icon: token.hidden ? "eye" : "eyeoff",
          onSelect: () =>
            void run(
              token,
              async () => onTokenChange(await api.updateToken(token.id, { hidden: !token.hidden })),
              "Não foi possível mudar. Tente de novo.",
            ),
        },
      ];
      if (token.ownerId === null) {
        list.push({
          label: token.defeated ? "Reviver" : "Marcar como derrotado",
          icon: token.defeated ? "refresh" : "skull",
          onSelect: () =>
            void run(
              token,
              async () => {
                // Hostil que caiu por HP zero volta com 1 de HP, como na lista de tokens.
                if (token.defeated && token.hp && token.hp.current <= 0 && token.characterId) {
                  const reply = await onSaveCharacter(token.characterId, { hpCurrent: 1 });
                  if (!reply.ok) throw new Error(reply.error);
                }
                onTokenChange(await api.updateToken(token.id, { defeated: !token.defeated }));
              },
              "Não foi possível mudar. Tente de novo.",
            ),
        });
      }
      list.push(
        {
          label: "Duplicar token",
          icon: "copy",
          onSelect: () =>
            void run(
              token,
              async () => onTokenChange(await api.duplicateToken(token.id)),
              "Não foi possível duplicar. Tente de novo.",
            ),
        },
        { label: "Mudar foto", icon: "image", onSelect: () => changePhoto(token) },
        {
          label: "Remover do mapa",
          icon: "trash",
          danger: true,
          onSelect: () =>
            void (async () => {
              const ok = await confirm({
                title: `Remover ${token.name}?`,
                message: "O token sai do mapa. A ficha dele continua guardada.",
                confirmLabel: "Remover",
                danger: true,
              });
              if (!ok) return;
              await run(
                token,
                async () => {
                  await api.deleteToken(token.id);
                  onTokenRemove(token.id);
                },
                "Não foi possível remover. Tente de novo.",
              );
            })(),
        },
      );
      return list;
    }
    if (token.ownerId !== selfId) return [];
    const sheet = characters.find((c) => c.id === token.characterId);
    const list: MenuItem[] = [];
    if (sheet) {
      list.push(
        {
          label: "Rolar iniciativa",
          icon: "dice",
          onSelect: () =>
            void onRoll({ expression: `1d10+${sheet.data.stats.REF}`, label: "Iniciativa" }),
        },
        {
          label: "Abrir ficha em janela solta",
          icon: "window",
          onSelect: () => {
            if (!openSheetWindow(sheet.id)) {
              setError({
                tokenId: token.id,
                message: "O navegador bloqueou a janela. Permita pop-ups para este site.",
              });
            }
          },
        },
      );
    }
    list.push({ label: "Mudar foto", icon: "image", onSelect: () => changePhoto(token) });
    return list;
  };

  return { items, error, input };
}
