import type { CSSProperties } from "react";
import {
  authorSizeCqw,
  COVER_SERIES_LABEL,
  formatCoverAuthor,
  getCoverGenreStyle,
  titleSizeCqw,
} from "@/lib/cover";

export function BookCover({
  title,
  author,
  primaryGenre,
  size = "md",
  decorative = true,
}: {
  id?: number;
  title: string;
  author: string;
  primaryGenre?: string | null;
  size?: "sm" | "md" | "lg";
  decorative?: boolean;
}) {
  const genreStyle = getCoverGenreStyle(primaryGenre);
  const cleanTitle = (title || "Tanpa Judul").trim();
  const cleanAuthor = formatCoverAuthor(author);
  const cssVars = {
    "--genre": genreStyle.band,
    "--genre-ink": genreStyle.text,
    "--title-size": `${titleSizeCqw(cleanTitle)}cqw`,
    "--author-size": `${authorSizeCqw(cleanAuthor)}cqw`,
  } as CSSProperties;

  return (
    <div
      className={`cover cover-${size}`}
      style={cssVars}
      {...(decorative
        ? { "aria-hidden": true }
        : { role: "img", "aria-label": `Sampul ${cleanTitle} karya ${cleanAuthor}` })}
    >
      <div className="cover-band">
        <span>{genreStyle.label}</span>
      </div>
      <div className="cover-body">
        <div className="cover-frame" aria-hidden="true" />
        <div className="cover-main">
          <div className="cover-title">{cleanTitle}</div>
          <div className="cover-ornament" aria-hidden="true">
            <span className="co-rule" />
            <span className="co-diamond" />
            <span className="co-rule" />
          </div>
          <div className="cover-author">{cleanAuthor}</div>
        </div>
        <div className="cover-colophon">
          <span className="cc-rule" aria-hidden="true" />
          <span>{COVER_SERIES_LABEL}</span>
        </div>
      </div>
    </div>
  );
}
