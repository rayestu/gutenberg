import { describe, expect, it } from "vitest";
import {
  evaluateRights,
  maxDeathYearFor,
  parseCreators,
  parseCreatorString,
  slugify,
  splitCreatorStrings,
} from "../src/lib/rights";

describe("Indonesian copyright filter (life + 70)", () => {
  it("computes the death-year threshold for 2026 as 1955", () => {
    expect(maxDeathYearFor(2026)).toBe(1955);
    expect(maxDeathYearFor(2027)).toBe(1956);
  });

  it("marks a creator who died in 1955 eligible and 1956 ineligible", () => {
    const ok = evaluateRights(parseCreators("Smith, John, 1880-1955"), 2026);
    expect(ok.status).toBe("eligible");
    expect(ok.rule).toBe("id_law_28_2014_life_plus_70_v1");
    expect(ok.maxDeathYear).toBe(1955);
    expect(ok.maxCreatorDeathYear).toBe(1955);

    const late = evaluateRights(parseCreators("Smith, John, 1881-1956"), 2026);
    expect(late.status).toBe("ineligible");
    expect(late.reason).toContain("1956");
  });

  it("checks translators, editors and illustrators too", () => {
    const creators = parseCreators("Author, Old, 1850-1920; New, Translator, 1930-1999 [Translator]");
    expect(creators).toHaveLength(2);
    expect(creators[1].role).toBe("translator");
    const ev = evaluateRights(creators, 2026);
    expect(ev.status).toBe("ineligible");
    expect(ev.maxCreatorDeathYear).toBe(1999);
    expect(ev.reason).toContain("translator");
  });

  it("roles in brackets are parsed and unknown death years need review", () => {
    const ed = parseCreatorString("Doe, Jane [Editor]");
    expect(ed.role).toBe("editor");
    expect(ed.deathKnown).toBe(false);
    const ev = evaluateRights([ed], 2026);
    expect(ev.status).toBe("needs_review");
    expect(ev.flags).toContain("creator_death_unknown");
  });

  it("corporate creators and missing creators need review", () => {
    const corp = evaluateRights(parseCreators("United States. Congress. House"), 2026);
    expect(corp.status).toBe("needs_review");
    expect(corp.flags).toContain("corporate_or_anonymous_creator");

    const none = evaluateRights([], 2026);
    expect(none.status).toBe("needs_review");
    expect(none.flags).toContain("no_creator_listed");
  });

  it("splits Gutenberg author strings on semicolons and keeps death-only dates", () => {
    expect(splitCreatorStrings("Austen, Jane, 1775-1817; Anonymous")).toEqual(["Austen, Jane, 1775-1817", "Anonymous"]);
    const c = parseCreatorString("Smith, John, -1885");
    expect(c.deathYear).toBe(1885);
    expect(c.deathKnown).toBe(true);
    expect(c.displayName).toBe("John Smith");
  });

  it("handles BCE dates as negative years", () => {
    const c = parseCreatorString("Homer, 800? BCE");
    expect(c.birthYear).toBeNull();
    expect(c.deathKnown).toBe(false);
    const c2 = parseCreatorString("Author, Ancient, 100 BCE-44 BCE");
    expect(c2.birthYear).toBe(-100);
    expect(c2.deathYear).toBe(-44);
    expect(c2.deathKnown).toBe(true);
    expect(evaluateRights([c2], 2026).status).toBe("eligible");
  });

  it("slugifies titles ASCII-safe", () => {
    expect(slugify("Alice's Adventures in Wonderland")).toBe("alices-adventures-in-wonderland");
    expect(slugify("  Émile — ou De l'éducation ")).toBe("emile-ou-de-leducation");
  });
});
