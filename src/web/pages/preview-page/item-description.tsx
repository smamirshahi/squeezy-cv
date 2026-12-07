import { Box } from "@components/ui";
import { CvBlock } from "@components/cv-block";
import { CvTypography } from "@components/cv-typography";
import { styleSelector } from "@store/cv-data/cv-data-slice";
import { useAppSelector } from "@store/store-helper";
import { useResolvedStyle } from "@hooks/use-resolved-style";
import { getBulletListStyle } from "@pages/preview-page/bullet-list-style";
import {
  DescriptionLine,
  parseDescription,
} from "@shared/vault/description-bullets";

interface Props {
  /** The free text of an item (`fields.description`) */
  text: string | undefined;
}

/** The lines of a free-text description, without empty ones and without bullet markers */
export function descriptionLines(text: string | undefined): string[] {
  return parseDescription(text).map((line) => line.text);
}

/** Groups neighbouring bullet lines so each run becomes one list */
function groupLines(lines: DescriptionLine[]): DescriptionLine[][] {
  const groups: DescriptionLine[][] = [];
  for (const line of lines) {
    const last = groups[groups.length - 1];
    if (last && last[0].kind === "bullet" && line.kind === "bullet") {
      last.push(line);
    } else {
      groups.push([line]);
    }
  }
  return groups;
}

/**
 * Draws an item's free-text description: one block per line, so a page break can fall between
 * lines. Lines that start with `- `, `* ` or `• ` are bullets in the template's bullet style (#598).
 */
export function ItemDescription({ text }: Props): JSX.Element | null {
  const { bulletPointIcon } = useAppSelector(styleSelector);
  const { accent } = useResolvedStyle();
  const lines = parseDescription(text);

  if (lines.length === 0) {
    return null;
  }
  return (
    <>
      {groupLines(lines).map((group, index) =>
        group[0].kind === "bullet" ? (
          <Box
            key={index}
            component="ul"
            sx={{
              my: "0px",
              pl: "20px",
              ...getBulletListStyle(bulletPointIcon),
              "& li::marker": { color: accent },
            }}
          >
            {group.map((line, lineIndex) => (
              <li
                key={lineIndex}
                data-cv-block=""
                style={{ breakInside: "avoid" }}
              >
                <CvTypography variant="bulletText" text={line.text} />
              </li>
            ))}
          </Box>
        ) : (
          <CvBlock key={index}>
            <CvTypography variant="bulletText" text={group[0].text} />
          </CvBlock>
        )
      )}
    </>
  );
}
