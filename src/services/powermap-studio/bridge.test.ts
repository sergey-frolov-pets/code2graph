import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { powermapEngine } from "@/services/mermaid/ext/engines/powermap";
import { FULL_NAME_FONT, FULL_TITLE_FONT, NAME_FONT, TITLE_FONT } from "@/services/powermap-studio/layout/card";
import { THEMES } from "@/services/powermap-studio/theme";
import { docUsesStudioLayout, renderStudioSvg, studioDocOf } from "@/services/powermap-studio/bridge";
import { parseMermaid } from "@/services/powermap-studio/parse/adapter";

const COORDS = `powermap
title Команды
company Холдинг
legend on
team front "Front Office" fill=#f6f8fa stroke=#0969da
team back "Back Office" fill=#fef6e7 stroke=#bf8700
team core "Ядро" parent=back fill=#eef7ee stroke=#1a7f37
link supporter color=#1a7f37 style=solid label=сторонник width=1.4
link blocker color=#cf222e style=dash label=блокер width=1.4
ceo [Ольга|CEO] role=E influence=L action=U attitude=++ gender=f team=front x=120 y=40
sales [Павел|Продажи] role=D influence=L action=U attitude=+ gender=m team=front x=280 y=40 pin=0
cfo [Роман|Финансы] role=A influence=M action=S attitude=0 gender=m team=core x=120 y=200
ops [Татьяна|Операции] role=D influence=M action=S attitude=+ gender=f team=back x=280 y=200
dev [Мария|Разработка] role=U influence=S action=M attitude=+ gender=f team=back x=440 y=200
ceo -> sales
ceo -> cfo
ceo -> ops
ops -> dev
sales -supporter-> cfo label=сделки
dev -blocker-> ops label=релиз
`;

const PLAIN = `powermap
title Карта
ceo [Анна|CEO] role=D gender=f
cfo [Илья|Финансы] role=A gender=m
ceo -> cfo
`;

describe("рендер PowerMapper", () => {
  it("кладёт карточки с x/y в те же точки, что документ", () => {
    const parsed = powermapEngine.parse(COORDS);
    expect(parsed.ok, parsed.errors[0]?.message).toBe(true);
    const doc = studioDocOf(parsed.value!);
    expect(doc).toBeTruthy();
    expect(docUsesStudioLayout(doc!)).toBe(true);
    expect(doc!.positions.ceo).toEqual({ x: 120, y: 40 });
    expect(doc!.positions.sales).toEqual({ x: 280, y: 40, pinned: false });

    const svg = powermapEngine.render(parsed.value!, {});
    expect(svg).toContain('data-theme="light"');
    expect(svg).toContain("Ольга");
    expect(svg).toContain("Павел");
    expect(svg).toContain('data-id="ceo"');
    expect(svg).toContain("translate(120 40)");
    expect(svg).toContain("translate(280 40)");
  });

  it("совпадает со строковым рендером PowerMapper на том же документе", () => {
    const parsed = parseMermaid(COORDS);
    expect(parsed.ok).toBe(true);
    const direct = renderStudioSvg(parsed.doc!, {});
    const viaEngine = powermapEngine.render(powermapEngine.parse(COORDS).value!, {});
    expect(viaEngine).toBe(direct);
  });

  it("файл без координат остаётся на прежнем рендере Code2Graph", () => {
    const parsed = powermapEngine.parse(PLAIN);
    expect(parsed.ok).toBe(true);
    expect(studioDocOf(parsed.value!)).toBeUndefined();
    const svg = powermapEngine.render(parsed.value!, {});
    expect(svg).toContain('data-legend="powermap"');
    expect(svg).not.toContain("data-theme=");
  });

  it("читает via и стороны связи", () => {
    const source = `powermap
ceo [Анна] x=40 y=40
cfo [Илья] x=240 y=160
ceo -> cfo line=elbow via=140,40;140,160 fromSide=right toSide=top
`;
    const parsed = parseMermaid(source);
    expect(parsed.ok, parsed.errors[0]?.message).toBe(true);
    const edge = parsed.doc!.relations[0]!;
    expect(edge.line).toBe("elbow");
    expect(edge.via).toEqual([
      { x: 140, y: 40 },
      { x: 140, y: 160 },
    ]);
    expect(edge.fromSide).toBe("right");
    expect(edge.toSide).toBe("top");
    const svg = powermapEngine.render(powermapEngine.parse(source).value!, {});
    expect(svg.startsWith("<svg")).toBe(true);
    expect(svg).toContain("Анна");
  });

  it("карточки сцены с x/y и pin=0 остаются на своих местах", () => {
    const source = `powermap
ceo [Анна] x=80 y=10
cfo [Илья] x=80 y=220 pin=0
ceo -> cfo fromSide=bottom fromAlong=40
`;
    const parsed = powermapEngine.parse(source);
    expect(parsed.ok, parsed.errors[0]?.message).toBe(true);
    const svg = powermapEngine.render(parsed.value!, {});
    expect(svg).toContain("translate(80 10)");
    expect(svg).toContain("translate(80 220)");
    expect(svg).toContain('data-theme="light"');
  });

  it("ставит подпись связи в labelAt, как раскладка PowerMapper", () => {
    const source = `powermap
ceo [Анна] x=40 y=40
cfo [Илья] x=240 y=160
ceo -supporter-> cfo label=сделки labelAt=180,90
`;
    const parsed = parseMermaid(source);
    expect(parsed.ok, parsed.errors[0]?.message).toBe(true);
    expect(parsed.doc!.relations[0]!.labelAt).toEqual({ x: 180, y: 90 });
    const svg = powermapEngine.render(powermapEngine.parse(source).value!, {});
    expect(svg).toMatch(/<text class="edge-label"[^>]*x="180"[^>]*y="90"[^>]*>сделки<\/text>/);
    expect(svg).toContain("text:not(.edge-label){fill:#1f2328}");
    expect(svg).toMatch(/<text class="edge-label"[^>]*fill="#1a7f37"[^>]*>сделки<\/text>/);
  });

  it("полная карточка в SVG берёт свой кегль, а не компактный 14/12", () => {
    const svg = powermapEngine.render(powermapEngine.parse(COORDS).value!, {});
    expect(svg).toContain(`.card-full .name{font-size:${FULL_NAME_FONT}px;font-weight:700}`);
    expect(svg).toContain(`.card-full .title{font-size:${FULL_TITLE_FONT}px;fill:${THEMES.light.inkMuted}}`);
    expect(svg).toContain(`.card-compact .name{font-size:${NAME_FONT}px;font-weight:600}`);
    expect(svg).toContain(`.card-compact .title{font-size:${TITLE_FONT}px;fill:${THEMES.light.inkMuted}}`);
    expect(svg).not.toMatch(/(^|})\.name\{font-size/);
  });
});

describe("эталон PowerMapper", () => {
  it("SVG совпадает с рендером проекта PowerMapper", () => {
    const expectedPath = new URL("./fixtures/contract-teams.coords.svg", import.meta.url);
    let expected = "";
    try {
      expected = readFileSync(expectedPath, "utf8");
    } catch {
      expected = "";
    }
    const svg = powermapEngine.render(powermapEngine.parse(COORDS).value!, {});
    expect(expected.length).toBeGreaterThan(100);
    expect(svg).toBe(expected);
  });
});
