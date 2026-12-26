/**
 * Tables and row grids stack their cells when the box they sit in is narrow. The test is the
 * width of that box (a container query), not of the window: a side panel is narrow on a wide
 * screen too. The box needs `containerType: "inline-size"`.
 */
export function wideFrom(width: number): string {
  return `@container (min-width: ${width}px)`;
}
