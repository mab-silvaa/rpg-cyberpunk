import { describe, expect, it } from "vitest";
import { tokenLabel } from "@vtt/shared";

describe("etiqueta do token", () => {
  it("mostra a primeira palavra e mantém o final curto que diferencia", () => {
    expect(tokenLabel("Ana")).toBe("Ana");
    expect(tokenLabel("Inimigo A")).toBe("Inimigo A");
    expect(tokenLabel("Guarda 2")).toBe("Guarda 2");
    expect(tokenLabel("Capitã Isadora Valença de Albuquerque")).toBe("Capitã");
    expect(tokenLabel("Netrunner Hostil Chefe")).toBe("Netrunner");
    expect(tokenLabel("  ")).toBe("?");
  });
  it("corta palavra muito longa com reticências", () => {
    expect(tokenLabel("Albuquerque-Silva-Pereira Neto")).toBe("Albuquerque-Silv…");
  });
});
