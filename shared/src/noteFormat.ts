/**
 * Ferramentas de texto das notas: cada uma só insere ou tira marcas de Markdown no texto, que é
 * o que o servidor guarda. Nunca gera HTML, então não há o que higienizar: o que aparece na tela
 * passa pelo `parseMarkdown`, que monta uma árvore de dados e só aceita links http(s).
 */
export type NoteFormat =
  "bold" | "italic" | "heading" | "subheading" | "bullets" | "numbered" | "quote" | "rule" | "link";

/** Resultado de uma ferramenta: o texto novo e onde fica a seleção depois. */
export interface NoteEdit {
  text: string;
  start: number;
  end: number;
}

const PLACEHOLDER: Record<"bold" | "italic" | "link", string> = {
  bold: "negrito",
  italic: "itálico",
  link: "texto do link",
};

/** Marcas de começo de linha que uma ferramenta de bloco troca por outra. */
const LINE_MARK = /^(?:#{1,3}\s+|[-*]\s+|\d+[.)]\s+|>\s?)/;

function wrap(text: string, start: number, end: number, mark: string, empty: string): NoteEdit {
  const inner = text.slice(start, end);
  // Cursor logo antes da marca que fecha ("**texto|**"): a ferramenta sai do trecho, como nos editores.
  if (start === end && text.slice(end, end + mark.length) === mark) {
    const row = text.slice(text.lastIndexOf("\n", start - 1) + 1, start);
    const opens = row.split(mark).length - 1;
    if (opens % 2 === 1) {
      const at = end + mark.length;
      return { text, start: at, end: at };
    }
  }
  const before = text.slice(Math.max(0, start - mark.length), start);
  const after = text.slice(end, end + mark.length);
  // Já está marcado por fora da seleção: desmarca.
  if (before === mark && after === mark) {
    return {
      text: text.slice(0, start - mark.length) + inner + text.slice(end + mark.length),
      start: start - mark.length,
      end: end - mark.length,
    };
  }
  // A seleção já inclui as marcas: desmarca.
  if (inner.length > mark.length * 2 && inner.startsWith(mark) && inner.endsWith(mark)) {
    const bare = inner.slice(mark.length, inner.length - mark.length);
    return { text: text.slice(0, start) + bare + text.slice(end), start, end: start + bare.length };
  }
  const body = inner || empty;
  return {
    text: `${text.slice(0, start)}${mark}${body}${mark}${text.slice(end)}`,
    start: start + mark.length,
    end: start + mark.length + body.length,
  };
}

function link(text: string, start: number, end: number): NoteEdit {
  const label = text.slice(start, end) || PLACEHOLDER.link;
  const url = "https://";
  const out = `${text.slice(0, start)}[${label}](${url})${text.slice(end)}`;
  // Com texto selecionado, o cursor vai para o endereço; sem texto, para o rótulo.
  if (end > start) {
    const urlStart = start + label.length + 3;
    return { text: out, start: urlStart, end: urlStart + url.length };
  }
  return { text: out, start: start + 1, end: start + 1 + label.length };
}

function lines(text: string, start: number, end: number, format: NoteFormat): NoteEdit {
  const from = text.lastIndexOf("\n", start - 1) + 1;
  const nl = text.indexOf("\n", Math.max(end, from));
  const to = nl === -1 ? text.length : nl;
  const rows = text.slice(from, to).split("\n");
  const prefix = (i: number): string =>
    format === "bullets"
      ? "- "
      : format === "numbered"
        ? `${i + 1}. `
        : format === "quote"
          ? "> "
          : format === "heading"
            ? "# "
            : "## ";
  const filled = rows.filter((r) => r.trim() !== "");
  // Todas as linhas já têm esta marca: o segundo clique tira.
  const matches = (row: string, i: number): boolean => {
    const wanted = prefix(i);
    return format === "numbered" ? /^\d+[.)]\s/.test(row) : row.startsWith(wanted);
  };
  const remove = filled.length > 0 && rows.every((row, i) => row.trim() === "" || matches(row, i));
  let n = 0;
  const out = rows.map((row) => {
    if (row.trim() === "" && rows.length > 1) return row;
    const bare = row.replace(LINE_MARK, "");
    if (remove) return bare;
    return `${prefix(n++)}${bare}`;
  });
  const joined = out.join("\n");
  return {
    text: text.slice(0, from) + joined + text.slice(to),
    start: from,
    end: from + joined.length,
  };
}

/** Linha divisória: "---" sozinha num bloco (a linha em branco antes evita virar título). */
function rule(text: string, at: number): NoteEdit {
  const from = text.lastIndexOf("\n", at - 1) + 1;
  const nl = text.indexOf("\n", at);
  const to = nl === -1 ? text.length : nl;
  const lead = text.slice(from, to).trim() === "" ? "" : "\n\n";
  const insert = `${lead}---\n`;
  const caret = to + insert.length;
  return { text: text.slice(0, to) + insert + text.slice(to), start: caret, end: caret };
}

/** Aplica uma ferramenta ao trecho selecionado (start..end; iguais = só o cursor). */
export function applyFormat(
  text: string,
  start: number,
  end: number,
  format: NoteFormat,
): NoteEdit {
  const s = Math.max(0, Math.min(start, end, text.length));
  const e = Math.min(text.length, Math.max(start, end));
  switch (format) {
    case "bold":
      return wrap(text, s, e, "**", PLACEHOLDER.bold);
    case "italic":
      return wrap(text, s, e, "_", PLACEHOLDER.italic);
    case "link":
      return link(text, s, e);
    case "rule":
      return rule(text, e);
    default:
      return lines(text, s, e, format);
  }
}

/**
 * Enter no fim de um item de lista: abre o próximo item. Se o item está vazio, o Enter encerra a
 * lista (tira a marca). Devolve null quando a linha não é de lista (o Enter segue normal).
 */
export function continueList(text: string, caret: number): NoteEdit | null {
  const from = text.lastIndexOf("\n", caret - 1) + 1;
  const nl = text.indexOf("\n", caret);
  const to = nl === -1 ? text.length : nl;
  if (caret !== to) return null; // só no fim da linha
  const row = text.slice(from, to);
  const bullet = /^([-*])\s+(.*)$/.exec(row);
  const numbered = /^(\d+)([.)])\s+(.*)$/.exec(row);
  if (!bullet && !numbered) return null;
  const content = bullet ? bullet[2]! : numbered![3]!;
  if (content.trim() === "") {
    return { text: text.slice(0, from) + text.slice(to), start: from, end: from };
  }
  const next = bullet ? `${bullet[1]} ` : `${Number(numbered![1]) + 1}${numbered![2]} `;
  const out = `${text.slice(0, to)}\n${next}${text.slice(to)}`;
  const at = to + 1 + next.length;
  return { text: out, start: at, end: at };
}
