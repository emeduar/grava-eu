import { describe, expect, it } from "vitest";
import { resolveRelativeDate } from "@/lib/dates/relative";
import { formatDurationPt, formatOffset, toLocalDateTime } from "@/lib/dates/local";

const TZ = "America/Sao_Paulo";
// Quarta-feira, 09/12/2026, 10h00 em São Paulo (13h00 UTC).
const WED = "2026-12-09T13:00:00Z";
// Sexta-feira, 11/12/2026, 15h00 em São Paulo.
const FRI = "2026-12-11T18:00:00Z";
// Sábado, 12/12/2026, 09h30 em São Paulo.
const SAT = "2026-12-12T12:30:00Z";
// Domingo, 13/12/2026.
const SUN = "2026-12-13T15:00:00Z";

const r = (text: string, iso = WED, tz = TZ) => resolveRelativeDate(text, iso, tz);

describe("resolveRelativeDate — dias próximos", () => {
  it("hoje, amanhã e depois de amanhã", () => {
    expect(r("hoje")).toBe("2026-12-09");
    expect(r("até hoje à tarde")).toBe("2026-12-09");
    expect(r("amanhã")).toBe("2026-12-10");
    expect(r("ATÉ AMANHA")).toBe("2026-12-10");
    expect(r("depois de amanhã")).toBe("2026-12-11");
  });

  it("usa a data local do fuso, não a data UTC", () => {
    // 02h00 UTC de quinta = 23h00 de quarta em São Paulo.
    expect(r("amanhã", "2026-12-10T02:00:00Z")).toBe("2026-12-10");
    expect(r("amanhã", "2026-12-10T02:00:00Z", "UTC")).toBe("2026-12-11");
    expect(r("hoje", "2026-12-10T02:00:00Z", "Asia/Tokyo")).toBe("2026-12-10");
  });

  it("fuso inválido cai no padrão America/Sao_Paulo", () => {
    expect(r("amanhã", "2026-12-10T02:00:00Z", "Fuso/Inexistente")).toBe("2026-12-10");
  });

  it("instante inválido ou texto vazio → null", () => {
    expect(r("amanhã", "não é data")).toBeNull();
    expect(r("")).toBeNull();
  });
});

describe("resolveRelativeDate — dias da semana", () => {
  it("sexta-feira dita na quarta = esta sexta", () => {
    expect(r("até sexta-feira")).toBe("2026-12-11");
    expect(r("sexta feira")).toBe("2026-12-11");
    expect(r("na sexta")).toBe("2026-12-11");
    expect(r("sexta")).toBe("2026-12-11");
  });

  it("sexta-feira dita na sexta = a sexta seguinte, salvo 'hoje'", () => {
    expect(r("até sexta-feira", FRI)).toBe("2026-12-18");
    expect(r("sexta-feira, hoje", FRI)).toBe("2026-12-11");
    expect(r("nesta sexta", FRI)).toBe("2026-12-11");
  });

  it("dia já passado na semana = próxima ocorrência", () => {
    expect(r("até segunda-feira")).toBe("2026-12-14");
    expect(r("na terça")).toBe("2026-12-15");
    expect(r("quarta-feira")).toBe("2026-12-16");
    expect(r("sábado")).toBe("2026-12-12");
    expect(r("domingo")).toBe("2026-12-13");
  });

  it("próxima / que vem: soma 7 se cair ainda nesta semana (domingo a sábado)", () => {
    expect(r("próxima sexta")).toBe("2026-12-18");
    expect(r("sexta que vem")).toBe("2026-12-18");
    expect(r("na sexta da semana que vem")).toBe("2026-12-18");
    expect(r("próxima segunda-feira")).toBe("2026-12-14");
    expect(r("segunda que vem", SAT)).toBe("2026-12-14");
    expect(r("próximo domingo", SAT)).toBe("2026-12-13");
    expect(r("próximo sábado", SUN)).toBe("2026-12-26");
    expect(r("próxima quarta")).toBe("2026-12-16");
  });

  it("ordinais não viram dia da semana", () => {
    expect(r("segunda versão do contrato")).toBe("2026-12-14"); // começa com o dia: aceito
    expect(r("enviar a segunda versão")).toBe("2026-12-14"); // "a segunda" é ambíguo: aceito
    expect(r("revisar pela quinta vez")).toBeNull();
  });
});

describe("resolveRelativeDate — semana e mês", () => {
  it("semana que vem sem dia é ambígua", () => {
    expect(r("semana que vem")).toBeNull();
    expect(r("na próxima semana")).toBeNull();
    expect(r("mês que vem")).toBeNull();
    expect(r("no fim de semana")).toBeNull();
  });

  it("fim da semana = sexta-feira", () => {
    expect(r("até o fim da semana")).toBe("2026-12-11");
    expect(r("final da semana", FRI)).toBe("2026-12-11");
    expect(r("fim da semana", SAT)).toBe("2026-12-18");
    expect(r("fim da semana que vem")).toBe("2026-12-18");
    expect(r("final da próxima semana", SUN)).toBe("2026-12-25");
  });

  it("fim do mês e do ano", () => {
    expect(r("até o fim do mês")).toBe("2026-12-31");
    expect(r("final do mês", "2027-02-10T13:00:00Z")).toBe("2027-02-28");
    expect(r("fim do mês que vem")).toBe("2027-01-31");
    expect(r("fim do próximo mês", "2027-01-15T13:00:00Z")).toBe("2027-02-28");
    expect(r("até o final do ano")).toBe("2026-12-31");
  });

  it("dia N: este mês ou o seguinte", () => {
    expect(r("até o dia 15")).toBe("2026-12-15");
    expect(r("dia 9")).toBe("2026-12-09");
    expect(r("dia 5")).toBe("2027-01-05");
    expect(r("dia primeiro")).toBe("2027-01-01");
    expect(r("dia 31", "2027-04-10T13:00:00Z")).toBeNull(); // abril não tem 31
    expect(r("dia 40")).toBeNull();
  });
});

describe("resolveRelativeDate — datas explícitas", () => {
  it("dd/mm e dd/mm/aaaa", () => {
    expect(r("15/12")).toBe("2026-12-15");
    expect(r("até 05/01")).toBe("2027-01-05");
    expect(r("15/12/2026")).toBe("2026-12-15");
    expect(r("15/12/27")).toBe("2027-12-15");
    expect(r("31/02/2027")).toBeNull();
    expect(r("29/02")).toBeNull(); // 2027 não é bissexto: ambíguo
  });

  it("15 de dezembro, 1º de março", () => {
    expect(r("15 de dezembro")).toBe("2026-12-15");
    expect(r("até 2 de dezembro")).toBe("2027-12-02");
    expect(r("1º de março")).toBe("2027-03-01");
    expect(r("primeiro de maio de 2027")).toBe("2027-05-01");
    expect(r("dia 20 de janeiro")).toBe("2027-01-20");
  });
});

describe("resolveRelativeDate — intervalos", () => {
  it("em N dias / semanas / meses", () => {
    expect(r("em 3 dias")).toBe("2026-12-12");
    expect(r("daqui a duas semanas")).toBe("2026-12-23");
    expect(r("daqui a dez dias")).toBe("2026-12-19");
    expect(r("dentro de uma semana")).toBe("2026-12-16");
    expect(r("em um mês")).toBe("2027-01-09");
    expect(r("em quinze dias")).toBe("2026-12-24");
    expect(r("daqui a 1 dia")).toBe("2026-12-10");
  });

  it("dias úteis pulam fim de semana", () => {
    expect(r("em 3 dias úteis")).toBe("2026-12-14"); // qui, sex, seg
    expect(r("em 1 dia útil", FRI)).toBe("2026-12-14");
  });

  it("sem prazo calculável → null", () => {
    expect(r("o quanto antes")).toBeNull();
    expect(r("daqui a pouco")).toBeNull();
    expect(r("sexta passada")).toBeNull();
    expect(r("ontem")).toBeNull();
    expect(r("quando der")).toBeNull();
  });
});

describe("helpers de data local", () => {
  it("toLocalDateTime", () => {
    expect(toLocalDateTime(SAT, TZ)).toEqual({ year: 2026, month: 12, day: 12, hour: 9, minute: 30, weekday: 6 });
  });
  it("formatDurationPt e formatOffset", () => {
    expect(formatDurationPt(42 * 60)).toBe("42 minutos");
    expect(formatDurationPt(60)).toBe("1 minuto");
    expect(formatDurationPt(3900)).toBe("1 hora e 5 minutos");
    expect(formatDurationPt(7200)).toBe("2 horas");
    expect(formatDurationPt(null)).toBeNull();
    expect(formatOffset(755)).toBe("00:12:35");
  });
});
