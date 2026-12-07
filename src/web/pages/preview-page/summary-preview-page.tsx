import { Grid } from "@components/ui";
import { RenderedSection } from "@shared/variant/render";
import { hasBulletLines } from "@shared/vault/description-bullets";
import { ItemDescription } from "@pages/preview-page/item-description";
import { CvTypography } from "@components/cv-typography";

interface Props {
  section: RenderedSection;
}

/** Shows the professional summary page in preview mode */
export function SummaryPreviewPage({ section }: Props): JSX.Element | null {
  const text = section.items[0]?.fields.text;

  if (!text) {
    return null;
  }
  return (
    <Grid
      data-cv-section={section.id}
      container
      sx={{
        flexDirection: "column",
        alignItems: "flex-start",
        m: "0px",
        p: "0px",
      }}
    >
      <CvTypography
        variant="headingMd"
        pageBreak="keep-with-next"
        text={section.title}
      />
      {hasBulletLines(text) ? (
        <ItemDescription text={text} />
      ) : (
        <CvTypography
          variant="bulletText"
          pageBreak="avoid-inside"
          text={text}
        />
      )}
    </Grid>
  );
}
