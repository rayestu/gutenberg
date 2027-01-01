import { describe, expect, it } from "vitest";
import {
  COVER_CREAM,
  COVER_SERIES_LABEL,
  formatCoverAuthor,
  getCoverGenreStyle,
  renderCoverSvg,
  titleSizeCqw,
} from "../src/lib/cover";

describe("cover template spec", () => {
  it("applies exact genre band colours from spec", () => {
    expect(getCoverGenreStyle("fiksi").band).toBe("#B4552D");
    expect(getCoverGenreStyle("anak")).toMatchObject({ band: "#D9A441", text: "#3A2E14" });
    expect(getCoverGenreStyle("horor").band).toBe("#2B2B2E");
    expect(getCoverGenreStyle("misteri").band).toBe("#2E4057");
    expect(getCoverGenreStyle("fiksi-ilmiah").band).toBe("#C96F2E");
    expect(getCoverGenreStyle("romansa").band).toBe("#B05C6B");
    expect(getCoverGenreStyle("petualangan").band).toBe("#4E7A45");
    expect(getCoverGenreStyle("sejarah").band).toBe("#7A5A3A");
    expect(getCoverGenreStyle("filsafat").band).toBe("#2F5D50");
    expect(getCoverGenreStyle("sains").band).toBe("#4A7298");
    expect(getCoverGenreStyle("sosial").band).toBe("#6E7B8B");
    expect(getCoverGenreStyle("puisi").band).toBe("#6B4E8E");
  });

  it("scales title size across all 4 length buckets without truncation", () => {
    expect(titleSizeCqw("Dracula")).toBe(11);
    expect(titleSizeCqw("Kertas Dinding Kuning")).toBe(9);
    expect(titleSizeCqw("The Adventures of Sherlock Holmes in London")).toBe(7.5);
    expect(titleSizeCqw("A Very Long Classical Nineteenth Century Novel Title Indeed")).toBe(6.2);
  });

  it("formats author strings cleanly for cover display", () => {
    expect(formatCoverAuthor("Gilman, Charlotte Perkins, 1860-1935")).toBe("Charlotte Perkins Gilman");
    expect(formatCoverAuthor("Marx, Karl, 1818-1883; Engels, Friedrich, 1820-1895")).toBe("Karl Marx");
    expect(formatCoverAuthor("O. Henry")).toBe("O. Henry");
  });

  it("renders a valid 2:3 cream SVG cover with no status or credit text", () => {
    const svg = renderCoverSvg({
      title: "Kertas Dinding Kuning",
      author: "Gilman, Charlotte Perkins, 1860-1935",
      primaryGenre: "misteri",
    });
    expect(svg).toContain('width="600" height="900"');
    expect(svg).toContain(COVER_CREAM);
    expect(svg).toContain("#2E4057");
    expect(svg).toContain("Kertas Dinding");
    expect(svg).toContain("Kuning");
    expect(svg).toContain("CHARLOTTE PERKINS");
    expect(svg).toContain("GILMAN");
    expect(svg).toContain(COVER_SERIES_LABEL);
    expect(svg).toContain('aria-label="Sampul Kertas Dinding Kuning karya Charlotte Perkins Gilman"');
    expect(svg).not.toContain("Terjemahan disupport oleh");
    expect(svg).not.toContain("Project Gutenberg");
    expect(svg).not.toContain("...");
  });
});
