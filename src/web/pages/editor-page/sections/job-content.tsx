import { AiBadge } from "@components/ai-button";
import { useState } from "react";
import dayjs from "dayjs";
import {
  Box,
  IconButton,
  MenuItem,
  TextField,
  Typography,
} from "@components/ui";
import { ExpandMoreOutlined as ExpandMoreIcon } from "@components/ui/icons";
import { DndContext, closestCenter, DragEndEvent } from "@dnd-kit/core";
import {
  SortableContext,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { EyeToggle } from "@pages/workspace/eye-toggle";
import { ItemParts, itemPartsOf } from "@pages/workspace/item-parts";
import { RelevanceBadge } from "@pages/workspace/relevance-badge";
import { wideFrom } from "@pages/workspace/narrow-tables";
import { Variant, Wording } from "@custom-types/variant-types";
import { Item, Section } from "@custom-types/vault-types";
import {
  entryColumns,
  getItemLabel,
  shorten,
} from "@shared/variant/item-label";
import {
  jobBullets,
  sortBulletsByVariant,
  sortItemsByVariant,
} from "@shared/variant/render";
import {
  computeBulletOrders,
  computeItemOrders,
} from "@shared/variant/variant-utils";
import {
  SortableRow,
  WORDING_LABELS,
  availableWordings,
  getDropIndex,
  useReorderSensors,
} from "@pages/editor-page/sections/job-section-items";
import { JobHeadline } from "@pages/editor-page/sections/job-headline";
import { JobLinks } from "@pages/editor-page/sections/job-links";
import { WORKSPACE_COLORS } from "@pages/workspace/workspace-tokens";
import { useAppDispatch, useAppSelector } from "@store/store-helper";
import {
  activeVariantSelector,
  setBulletOrders,
  setBulletSelection,
  setItemOrders,
  setItemSelection,
} from "@store/jobs/jobs-slice";
import { styleSelector } from "@store/cv-data/cv-data-slice";
import { sectionsSelector } from "@store/vault/vault-slice";

/** From this width of the card an entry is one table line: title, organisation, dates, relevancy */
const WIDE = wideFrom(860);

/** From this width of the card the dates sit to the right of the title; below it they go under it */
const ROOMY = wideFrom(480);

/** One of the small buttons at the start of a row: drag handle, eye, expand arrow */
const LEAD_SLOT_PX = 32;

/** The width of the relevancy badge's column, so the badges line up */
const SCORE_COLUMN = "112px";

/** The narrow group at the start of a row: one slot per button */
function leadColumns(slots: number): string {
  return `repeat(${slots}, ${LEAD_SLOT_PX}px)`;
}

/** The buttons at the start of a row, then everything else across the rest of the width */
function rowGrid(slots: number): Record<string, unknown> {
  return {
    display: "grid",
    gridTemplateColumns: `${slots * LEAD_SLOT_PX}px minmax(0, 1fr)`,
    alignItems: "center",
    columnGap: 1,
    pl: 1,
    pr: 2,
  } as const;
}

/** An entry's title, organisation and dates: always shown in full */
const WRAP = { overflowWrap: "anywhere" } as const;

/** Inside the Entry cell: title, organisation, dates */
interface ShownColumns {
  hasOrganisation: boolean;
  hasDates: boolean;
}

/** The text columns of the wide table; organisation and dates only exist when an entry of the section has them */
function wideColumns(
  { hasOrganisation, hasDates }: ShownColumns,
  hasRelevance: boolean
): string {
  return [
    "minmax(0, 1.4fr)",
    ...(hasOrganisation ? ["minmax(0, 1fr)"] : []),
    ...(hasDates ? ["minmax(0, 0.9fr)"] : []),
    ...(hasRelevance ? [SCORE_COLUMN] : []),
  ].join(" ");
}

/**
 * The text of an entry. Narrow: title, organisation, dates and score under each other. With some
 * room: dates and score to the right of the title and organisation. Wide: one table line.
 */
function entryLayout(
  shown: ShownColumns,
  hasRelevance: boolean
): Record<string, unknown> {
  const wideAreas = [
    "title",
    ...(shown.hasOrganisation ? ["organisation"] : []),
    ...(shown.hasDates ? ["dates"] : []),
    ...(hasRelevance ? ["score"] : []),
  ].join(" ");
  return {
    display: "grid",
    gridTemplateColumns: "minmax(0, 1fr)",
    gridTemplateAreas: '"title" "organisation" "dates" "score"',
    columnGap: 1.5,
    alignItems: "center",
    minWidth: 0,
    py: 0.75,
    [ROOMY]: {
      gridTemplateColumns: "minmax(0, 1fr) auto",
      gridTemplateAreas: '"title dates" "organisation score"',
    },
    [WIDE]: {
      gridTemplateColumns: wideColumns(shown, hasRelevance),
      gridTemplateAreas: `"${wideAreas}"`,
    },
  } as const;
}

/** Which of the optional columns a section needs (a summary or a skills group has neither) */
function shownColumnsOf(section: Section): ShownColumns {
  const all = section.items.map((item) => entryColumns(item, () => ""));
  return {
    hasOrganisation: all.some((entry) => entry.organisation !== ""),
    hasDates: all.some((entry) => entry.dates !== ""),
  };
}

/** True when some entry or bullet has a relevancy score */
function useHasRelevance(): boolean {
  const { selection } = useAppSelector(activeVariantSelector);
  return Object.values(selection).some(
    (choice) =>
      choice.relevance !== undefined ||
      Object.values(choice.bullets ?? {}).some(
        (bullet) => bullet.relevance !== undefined
      )
  );
}

/** How many entries and bullets this job shows, out of those in the vault */
function countShown(
  sections: Section[],
  selection: Variant["selection"],
  hiddenSections: string[]
): { entries: [number, number]; bullets: [number, number] } {
  const result = {
    entries: [0, 0] as [number, number],
    bullets: [0, 0] as [number, number],
  };
  for (const section of sections) {
    const isOn = !hiddenSections.includes(section.id);
    for (const item of section.items) {
      const isItemShown = selection[item.id]?.isVisible !== false;
      result.entries[1] += 1;
      if (isOn && isItemShown) {
        result.entries[0] += 1;
      }
      for (const bullet of jobBullets(item, selection)) {
        result.bullets[1] += 1;
        if (
          isOn &&
          isItemShown &&
          selection[item.id]?.bullets?.[bullet.id]?.isVisible !== false
        ) {
          result.bullets[0] += 1;
        }
      }
    }
  }
  return result;
}

interface BulletRowsProps {
  item: Item;
  isDimmed: boolean;
}

/** The bullets of one item, indented under it: drag handle, tick, text, wording */
function BulletRows({ item, isDimmed }: BulletRowsProps): JSX.Element {
  const hasRelevance = useHasRelevance();
  const dispatch = useAppDispatch();
  const variant = useAppSelector(activeVariantSelector);
  const sensors = useReorderSensors();
  const bullets = sortBulletsByVariant(item, variant.selection);
  const ids = bullets.map((b) => b.id);

  function handleDragEnd(event: DragEndEvent): void {
    const index = getDropIndex(ids, event);
    if (index !== null) {
      dispatch(
        setBulletOrders({
          jobId: variant.id,
          itemId: item.id,
          orders: computeBulletOrders(
            item,
            variant,
            String(event.active.id),
            index
          ),
        })
      );
    }
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={handleDragEnd}
    >
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        {bullets.map((bullet) => {
          const choice = variant.selection[item.id]?.bullets?.[bullet.id];
          const isShown = choice?.isVisible !== false;
          const wordings: Wording[] = availableWordings(item, bullet.id);
          const isGenerated = variant.selection[item.id]?.generated?.some(
            (made) => made.id === bullet.id
          );
          return (
            <SortableRow key={bullet.id} id={bullet.id}>
              {(handle) => (
                <Box
                  sx={{
                    // The first slot is the indent: the text lines up with the entry's title
                    ...rowGrid(3),
                    minHeight: 44,
                    borderTop: `1px solid ${WORKSPACE_COLORS.border}`,
                    bgcolor: WORKSPACE_COLORS.panelAlt,
                  }}
                >
                  <Box
                    sx={{
                      display: "grid",
                      gridTemplateColumns: leadColumns(3),
                      alignItems: "center",
                      justifyItems: "center",
                    }}
                  >
                    <span />
                    {handle}
                    <EyeToggle
                      isShown={isShown}
                      label={`bullet: ${shorten(bullet.text)}`}
                      onChange={(next) =>
                        dispatch(
                          setBulletSelection({
                            jobId: variant.id,
                            itemId: item.id,
                            bulletId: bullet.id,
                            change: { isVisible: next },
                          })
                        )
                      }
                    />
                  </Box>
                  <Box
                    sx={{
                      display: "flex",
                      flexWrap: "wrap",
                      alignItems: "center",
                      columnGap: 1.5,
                      rowGap: 0.5,
                      minWidth: 0,
                      py: 0.5,
                    }}
                  >
                    <Typography
                      sx={{
                        ...WRAP,
                        flex: "1 1 240px",
                        fontSize: 13.5,
                        minWidth: 0,
                        color:
                          isShown && !isDimmed
                            ? WORKSPACE_COLORS.text
                            : WORKSPACE_COLORS.muted,
                      }}
                    >
                      {bullet.text}
                    </Typography>
                    {wordings.length > 1 && (
                      <TextField
                        select
                        size="small"
                        value={choice?.wording ?? "text"}
                        slotProps={{
                          htmlInput: {
                            "aria-label": `Wording for ${shorten(bullet.text, 40)}`,
                          },
                        }}
                        onChange={(event) =>
                          dispatch(
                            setBulletSelection({
                              jobId: variant.id,
                              itemId: item.id,
                              bulletId: bullet.id,
                              change: {
                                wording: event.target.value as Wording,
                              },
                            })
                          )
                        }
                        sx={{ width: 124 }}
                      >
                        {wordings.map((w) => (
                          <MenuItem key={w} value={w}>
                            {WORDING_LABELS[w]}
                          </MenuItem>
                        ))}
                      </TextField>
                    )}
                    {isGenerated && <AiBadge />}
                    {hasRelevance && (
                      <Box
                        sx={{
                          display: "flex",
                          justifyContent: "flex-end",
                          width: SCORE_COLUMN,
                          ml: "auto",
                        }}
                      >
                        {choice?.relevance !== undefined && (
                          <RelevanceBadge
                            relevance={choice.relevance}
                            reason={choice.relevanceReason}
                          />
                        )}
                      </Box>
                    )}
                  </Box>
                </Box>
              )}
            </SortableRow>
          );
        })}
      </SortableContext>
    </DndContext>
  );
}

/** The column titles above the entries of one section (skills have no organisation or dates) */
function ColumnHeader({
  columns,
  hasRelevance,
  slots,
}: {
  columns: ShownColumns;
  hasRelevance: boolean;
  slots: number;
}): JSX.Element {
  return (
    <Box
      data-testid="job-content-header"
      sx={{
        ...rowGrid(slots),
        // Stacked rows have no columns to name
        display: "none",
        [WIDE]: { display: "grid" },
        py: 1,
        borderTop: `1px solid ${WORKSPACE_COLORS.border}`,
        fontSize: 11,
        fontWeight: 600,
        letterSpacing: "0.06em",
        textTransform: "uppercase",
        color: WORKSPACE_COLORS.muted,
      }}
    >
      <span />
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: wideColumns(columns, hasRelevance),
          columnGap: 1.5,
        }}
      >
        <span>Entry</span>
        {columns.hasOrganisation && <span>Organisation</span>}
        {columns.hasDates && (
          <Box component="span" sx={{ textAlign: "right" }}>
            Dates
          </Box>
        )}
        {hasRelevance && (
          <Box component="span" sx={{ textAlign: "right" }}>
            Relevancy
          </Box>
        )}
      </Box>
    </Box>
  );
}

interface SectionRowsProps {
  section: Section;
  isOn: boolean;
}

/** The section row (with its switch) and, when it is shown, the entries of the section */
function SectionRows({ section, isOn }: SectionRowsProps): JSX.Element {
  const hasRelevance = useHasRelevance();
  const dispatch = useAppDispatch();
  const variant = useAppSelector(activeVariantSelector);
  const { dateFormat } = useAppSelector(styleSelector);
  const sensors = useReorderSensors();
  const [openIds, setOpenIds] = useState<string[]>([]);
  const items = sortItemsByVariant(section.items, variant.selection);
  const shown = shownColumnsOf(section);
  const ids = items.map((i) => i.id);
  const shownCount = items.filter(
    (i) => variant.selection[i.id]?.isVisible !== false
  ).length;

  function moveItem(itemId: string, toIndex: number): void {
    dispatch(
      setItemOrders({
        jobId: variant.id,
        orders: computeItemOrders(section.items, variant, itemId, toIndex),
      })
    );
  }

  // The expand arrow's slot is kept for every entry once one of them has it, so titles line up
  const canExpand = items.map(
    (item) =>
      jobBullets(item, variant.selection).length > 0 ||
      (section.type !== "skills" && itemPartsOf(section, item).length > 0)
  );
  const slots = canExpand.includes(true) ? 3 : 2;

  function toggleOpen(id: string): void {
    setOpenIds((current) =>
      current.includes(id) ? current.filter((x) => x !== id) : [...current, id]
    );
  }

  return (
    <>
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1.5,
          minHeight: 48,
          px: 2.5,
          bgcolor: WORKSPACE_COLORS.panelAlt,
          borderTop: `1px solid ${WORKSPACE_COLORS.border}`,
        }}
      >
        <Typography sx={{ fontWeight: 600, fontSize: 14 }}>
          {section.title}
        </Typography>
        <Typography sx={{ fontSize: 12.5, color: WORKSPACE_COLORS.muted }}>
          {isOn
            ? `${shownCount} of ${items.length} shown`
            : "Removed from this job on the template"}
        </Typography>
      </Box>
      {isOn && items.length > 0 && (
        <ColumnHeader
          columns={shown}
          hasRelevance={hasRelevance}
          slots={slots}
        />
      )}
      {isOn && items.length > 0 && (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={(event) => {
            const index = getDropIndex(ids, event);
            if (index !== null) {
              moveItem(String(event.active.id), index);
            }
          }}
        >
          <SortableContext items={ids} strategy={verticalListSortingStrategy}>
            {items.map((item, index) => {
              const selection = variant.selection[item.id];
              const isShown = selection?.isVisible !== false;
              const isOpen = openIds.includes(item.id);
              const label = getItemLabel(item);
              const columns = entryColumns(item, (day) =>
                dayjs(day).format(dateFormat)
              );
              const itemBullets = jobBullets(item, variant.selection);
              const hasParts =
                section.type !== "skills" &&
                itemPartsOf(section, item).length > 0;
              const bulletsShown = itemBullets.filter(
                (b) => selection?.bullets?.[b.id]?.isVisible !== false
              ).length;
              const textColor = isShown
                ? WORKSPACE_COLORS.text
                : WORKSPACE_COLORS.muted;
              return (
                <SortableRow key={item.id} id={item.id}>
                  {(handle) => (
                    <Box data-testid="job-content-item">
                      <Box
                        sx={{
                          ...rowGrid(slots),
                          minHeight: 52,
                          borderTop: `1px solid ${WORKSPACE_COLORS.border}`,
                          bgcolor: isShown
                            ? WORKSPACE_COLORS.panel
                            : WORKSPACE_COLORS.panelAlt,
                        }}
                      >
                        <Box
                          sx={{
                            display: "grid",
                            gridTemplateColumns: leadColumns(slots),
                            alignItems: "center",
                            justifyItems: "center",
                          }}
                        >
                          {handle}
                          <EyeToggle
                            isShown={isShown}
                            label={label}
                            onChange={(next) =>
                              dispatch(
                                setItemSelection({
                                  jobId: variant.id,
                                  itemId: item.id,
                                  change: { isVisible: next },
                                })
                              )
                            }
                          />
                          {canExpand[index] && (
                            <IconButton
                              size="small"
                              aria-expanded={isOpen}
                              aria-label={`${isOpen ? "Collapse" : "Expand"} ${label}`}
                              onClick={() => toggleOpen(item.id)}
                            >
                              <ExpandMoreIcon
                                fontSize="small"
                                sx={{
                                  transform: isOpen ? "none" : "rotate(-90deg)",
                                }}
                              />
                            </IconButton>
                          )}
                        </Box>
                        <Box
                          data-testid="job-content-entry"
                          sx={entryLayout(shown, hasRelevance)}
                        >
                          <Box
                            sx={{
                              gridArea: "title",
                              display: "flex",
                              flexWrap: "wrap",
                              alignItems: "baseline",
                              columnGap: 1,
                              minWidth: 0,
                              color: textColor,
                            }}
                          >
                            <Typography
                              sx={{
                                ...WRAP,
                                fontSize: 14,
                                fontWeight: 600,
                                minWidth: 0,
                              }}
                            >
                              {label}
                            </Typography>
                            {itemBullets.length > 0 && (
                              <Typography
                                sx={{
                                  flex: "none",
                                  fontSize: 12,
                                  color: WORKSPACE_COLORS.muted,
                                }}
                              >
                                {bulletsShown} of {itemBullets.length}
                              </Typography>
                            )}
                          </Box>
                          {shown.hasOrganisation && (
                            <Box
                              sx={{
                                gridArea: "organisation",
                                minWidth: 0,
                                color: textColor,
                              }}
                            >
                              <Typography sx={{ ...WRAP, fontSize: 13 }}>
                                {columns.organisation}
                              </Typography>
                              {columns.location && (
                                <Typography
                                  sx={{
                                    ...WRAP,
                                    fontSize: 11.5,
                                    color: WORKSPACE_COLORS.muted,
                                  }}
                                >
                                  {columns.location}
                                </Typography>
                              )}
                            </Box>
                          )}
                          {shown.hasDates && (
                            <Typography
                              sx={{
                                ...WRAP,
                                gridArea: "dates",
                                fontSize: 12.5,
                                color: textColor,
                                [ROOMY]: { textAlign: "right" },
                              }}
                            >
                              {columns.dates}
                            </Typography>
                          )}
                          {hasRelevance && (
                            <Box
                              sx={{
                                gridArea: "score",
                                display: "flex",
                                [ROOMY]: { justifyContent: "flex-end" },
                              }}
                            >
                              {selection?.relevance !== undefined && (
                                <RelevanceBadge
                                  relevance={selection.relevance}
                                  reason={selection.relevanceReason}
                                />
                              )}
                            </Box>
                          )}
                        </Box>
                      </Box>
                      {isOpen && hasParts && (
                        <ItemParts
                          section={section}
                          item={item}
                          isDimmed={!isShown}
                        />
                      )}
                      {isOpen && <BulletRows item={item} isDimmed={!isShown} />}
                    </Box>
                  )}
                </SortableRow>
              );
            })}
          </SortableContext>
        </DndContext>
      )}
    </>
  );
}

/**
 * The Content tab: which sections and entries this job shows, in what order, with which
 * wording. Changes apply at once and only change the job.
 */
export function JobContent({
  only,
}: {
  /** Show just this section (its id), or just the header and links ("header") */
  only?: string;
}): JSX.Element {
  const sections = useAppSelector(sectionsSelector);
  const variant = useAppSelector(activeVariantSelector);
  const hidden = variant.hiddenSections ?? [];
  const counts = countShown(sections, variant.selection, hidden);

  return (
    <Box
      component="section"
      sx={{
        border: `1px solid ${WORKSPACE_COLORS.border}`,
        borderRadius: 1.5,
        bgcolor: WORKSPACE_COLORS.panel,
        overflow: "hidden",
        // The rows are laid out by the width of this card, see `narrow-tables.ts`
        containerType: "inline-size",
      }}
    >
      <Box
        sx={{
          px: 2.5,
          py: 1.75,
          display: only === undefined ? "flex" : "none",
          gap: 1.5,
        }}
      >
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography sx={{ fontWeight: 600, fontSize: 15 }}>
            What appears on this CV
          </Typography>
          <Typography sx={{ fontSize: 12.5, color: WORKSPACE_COLORS.muted }}>
            Untick to hide from this job only. Your vault keeps everything. Drag
            the dots to reorder entries inside a section.
          </Typography>
        </Box>
        <Typography sx={{ fontSize: 12.5, textAlign: "right" }}>
          {counts.entries[0]} of {counts.entries[1]}{" "}
          {counts.entries[1] === 1 ? "entry" : "entries"}
          {" · "}
          {counts.bullets[0]} of {counts.bullets[1]}{" "}
          {counts.bullets[1] === 1 ? "bullet" : "bullets"}
        </Typography>
      </Box>
      {sections
        .filter((section) => only === undefined || section.id === only)
        .map((section) => (
          <SectionRows
            key={section.id}
            section={section}
            isOn={!hidden.includes(section.id)}
          />
        ))}
      {(only === undefined || only === "header") && (
        <JobHeadline hasScoring={only === undefined} />
      )}
      {(only === undefined || only === "header") && <JobLinks />}
    </Box>
  );
}
