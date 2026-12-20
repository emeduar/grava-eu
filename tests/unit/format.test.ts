import { describe, expect, it } from "vitest";
import { formatClock, pickMimeType, extensionFor } from "@/lib/audio/recorder";
import { formatBytes, formatMinutes, greeting, longDate, percent } from "@/lib/format";
import { firstName, initials } from "@/lib/auth/session-helpers";

describe("formatação", () => {
  it("saudação respeita o fuso horário", () => {
    const d = new Date("2026-12-12T13:00:00Z"); // 10h em São Paulo
    expect(greeting(d, "America/Sao_Paulo")).toBe("Bom dia");
    expect(greeting(d, "Asia/Tokyo")).toBe("Boa noite");
  });
  it("data longa em pt-BR", () => {
    expect(longDate(new Date("2026-12-12T15:00:00Z"), "America/Sao_Paulo")).toBe("Sábado, 12 de dezembro");
  });
  it("consumo", () => {
    expect(formatBytes(2 * 1024 ** 3)).toBe("2 GB");
    expect(formatBytes(0)).toBe("0 GB");
    expect(formatMinutes(7200)).toBe("120 min");
    expect(percent(50, 200)).toBe(25);
    expect(percent(5, 0)).toBe(0);
    expect(percent(300, 200)).toBe(100);
  });
  it("cronômetro", () => {
    expect(formatClock(0)).toBe("00:00");
    expect(formatClock(75)).toBe("01:15");
    expect(formatClock(3725)).toBe("1:02:05");
  });
  it("escolhe formato de áudio suportado", () => {
    expect(pickMimeType((t) => t === "audio/mp4")).toBe("audio/mp4");
    expect(pickMimeType(() => false)).toBeUndefined();
    // Safari do iPhone: grava WebM mas não toca; deve escolher MP4
    expect(
      pickMimeType(
        () => true,
        (t) => t.startsWith("audio/mp4"),
      ),
    ).toBe("audio/mp4;codecs=mp4a.40.2");
    expect(
      pickMimeType(
        () => true,
        () => true,
      ),
    ).toBe("audio/webm;codecs=opus");
    expect(
      pickMimeType(
        (t) => t === "audio/webm",
        () => false,
      ),
    ).toBe("audio/webm");
    expect(extensionFor("audio/mp4")).toBe("m4a");
    expect(extensionFor("audio/webm;codecs=opus")).toBe("webm");
  });
  it("nome e iniciais", () => {
    expect(firstName({ displayName: null, fullName: "Emerson Eduardo", email: "e@x.com" })).toBe("Emerson");
    expect(firstName({ displayName: "Edu", fullName: "Emerson Eduardo", email: "e@x.com" })).toBe("Edu");
    expect(firstName({ displayName: null, fullName: null, email: "joana@x.com" })).toBe("joana");
    expect(initials({ fullName: "Emerson Eduardo da Silva", email: "e@x.com" })).toBe("EE");
  });
});
