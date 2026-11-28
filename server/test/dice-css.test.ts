import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("../../client/src/styles.css", import.meta.url), "utf8");

// Os botões d4..d20 usam `.die`; o dado girando do cartão de rolagem usa `.roll-die`.
// Se os dois dividirem a classe, o ::before do dado cobre o texto dos botões.
describe("estilos dos dados", () => {
  it("o dado animado do cartão não reaproveita a classe dos botões", () => {
    expect(css).not.toMatch(/\.die::before/);
    expect(css).not.toMatch(/\.die\.(rolling|reveal|done|crit|fumble|secret|extra-die)/);
    expect(css).toMatch(/\.roll-die::before/);
  });
});
