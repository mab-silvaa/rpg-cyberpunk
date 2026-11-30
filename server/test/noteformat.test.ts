import { describe, expect, it } from "vitest";
import { applyFormat, continueList, parseMarkdown, type NoteFormat } from "@vtt/shared";

/** Marca a seleção com [ ] para os testes ficarem legíveis. */
function run(source: string, format: NoteFormat): string {
  const start = source.indexOf("[");
  const end = source.indexOf("]") - 1;
  const text = source.replace("[", "").replace("]", "");
  const edit = applyFormat(text, start, end, format);
  return `${edit.text.slice(0, edit.start)}[${edit.text.slice(edit.start, edit.end)}]${edit.text.slice(edit.end)}`;
}

describe("ferramentas de texto das notas", () => {
  it("negrito e itálico envolvem a seleção e desfazem no segundo clique", () => {
    expect(run("uma [pista] aqui", "bold")).toBe("uma **[pista]** aqui");
    expect(run("uma **[pista]** aqui", "bold")).toBe("uma [pista] aqui");
    expect(run("uma [pista] aqui", "italic")).toBe("uma _[pista]_ aqui");
    expect(run("uma _[pista]_ aqui", "italic")).toBe("uma [pista] aqui");
    // Seleção que já inclui as marcas.
    expect(run("uma [**pista**] aqui", "bold")).toBe("uma [pista] aqui");
  });

  it("com o cursor antes da marca que fecha, a ferramenta sai do trecho", () => {
    expect(applyFormat("a **tel**", 7, 7, "bold")).toEqual({ text: "a **tel**", start: 9, end: 9 });
    expect(applyFormat("a _tel_ b", 6, 6, "italic")).toEqual({
      text: "a _tel_ b",
      start: 7,
      end: 7,
    });
  });

  it("sem seleção, põe um texto de exemplo já selecionado", () => {
    expect(applyFormat("oi ", 3, 3, "bold")).toEqual({ text: "oi **negrito**", start: 5, end: 12 });
  });

  it("italico dentro do negrito não confunde as marcas", () => {
    expect(run("**[x]**", "italic")).toBe("**_[x]_**");
  });

  it("listas e títulos agem nas linhas inteiras, e o segundo clique tira", () => {
    expect(run("a\n[b\nc]\nd", "bullets")).toBe("a\n[- b\n- c]\nd");
    expect(run("a\n[- b\n- c]\nd", "bullets")).toBe("a\n[b\nc]\nd");
    expect(run("a\n[b\nc]\nd", "numbered")).toBe("a\n[1. b\n2. c]\nd");
    expect(run("[tema]", "heading")).toBe("[# tema]");
    expect(run("[# tema]", "heading")).toBe("[tema]");
    expect(run("[# tema]", "subheading")).toBe("[## tema]");
    expect(run("[tema]", "quote")).toBe("[> tema]");
    // Troca de lista com marcador para numerada, sem acumular marcas.
    expect(run("[- a\n- b]", "numbered")).toBe("[1. a\n2. b]");
  });

  it("links usam só o modelo [texto](https://...)", () => {
    const edit = applyFormat("veja aqui", 5, 9, "link");
    expect(edit.text).toBe("veja [aqui](https://)");
    expect(edit.text.slice(edit.start, edit.end)).toBe("https://");
  });

  it("Enter numa lista abre o próximo item; num item vazio, fecha a lista", () => {
    expect(continueList("- um", 4)).toEqual({ text: "- um\n- ", start: 7, end: 7 });
    expect(continueList("1. um", 5)).toEqual({ text: "1. um\n2. ", start: 9, end: 9 });
    expect(continueList("- um\n- ", 7)).toEqual({ text: "- um\n", start: 5, end: 5 });
    expect(continueList("texto", 5)).toBeNull();
    expect(continueList("- um item", 3)).toBeNull(); // cursor no meio da linha
  });

  it("o que as ferramentas escrevem aparece formatado, e HTML continua só texto", () => {
    const source = "# Título\n\numa **pista** e _outra_\n\n- a\n- b";
    const types = parseMarkdown(source).map((b) => b.type);
    expect(types).toEqual(["heading", "paragraph", "list"]);
    const evil = parseMarkdown(
      "<img src=x onerror=alert(1)> [x](javascript:alert(2)) [y](https://ok.com)",
    );
    const json = JSON.stringify(evil);
    expect(json).not.toContain("javascript:");
    expect(json).toContain("https://ok.com");
    // Marcas de HTML nunca viram nós: tudo é "text".
    expect(evil[0]).toMatchObject({ type: "paragraph" });
  });

  it("com hardBreaks cada Enter vira quebra de linha", () => {
    const [p] = parseMarkdown("linha um\nlinha **dois**", { hardBreaks: true });
    expect(p).toMatchObject({ type: "paragraph" });
    const kinds = (p as { children: { type: string }[] }).children.map((c) => c.type);
    expect(kinds).toEqual(["text", "break", "text", "bold"]);
    const [plain] = parseMarkdown("linha um\nlinha dois");
    expect((plain as { children: unknown[] }).children).toHaveLength(1);
  });
});

describe("linha divisória", () => {
  it("entra num bloco com linha em branco antes, para não virar título", () => {
    const edit = applyFormat("texto", 5, 5, "rule");
    expect(edit.text).toBe("texto\n\n---\n");
    expect(edit.start).toBe(edit.text.length);
    const kinds = parseMarkdown(edit.text).map((b) => b.type);
    expect(kinds).toEqual(["paragraph", "rule"]);
  });

  it("numa linha vazia não acrescenta linha em branco extra", () => {
    const edit = applyFormat("", 0, 0, "rule");
    expect(edit.text).toBe("---\n");
  });
});
