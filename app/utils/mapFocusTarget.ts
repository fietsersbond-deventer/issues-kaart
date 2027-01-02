import type { BBox, Geometry } from "geojson";
import toBbox from "@turf/bbox";
import { getIssuesBbox } from "./getIssuesBbox";

/** Waar de kaart naartoe zoomt: de bounding box (bbox) en waarom. */
export type FocusTarget =
  /** het hele gebied van de afdeling, zoals bij het openen van de kaart */
  | { type: "area"; bbox: BBox }
  /** de onderwerpen die aan het filter voldoen */
  | { type: "filter"; bbox: BBox }
  /** alle onderwerpen, er staat geen filter aan */
  | { type: "overview"; bbox: BBox }
  /** het geselecteerde onderwerp */
  | { type: "issue"; id: number; bbox: BBox; isPoint: boolean };

export interface FocusInput {
  /**
   * Wat de gebruiker het laatst deed:
   * - "issue": een onderwerp kiezen of sluiten, of de kaart openen
   * - "overview": het filter wijzigen of op "Toon alle onderwerpen" klikken
   */
  prefer: "issue" | "overview";
  /** het gebied van de afdeling; niet elke kaart heeft er een */
  areaBbox?: BBox;
  /** het onderwerp uit de URL, of null als er geen gekozen is */
  selectedId: number | null;
  /** het geladen onderwerp; loopt tijdens het laden achter op selectedId */
  issue?: { id?: number; geometry?: Geometry | null } | null;
  filterActive: boolean;
  /** de onderwerpen op de kaart: gefilterd, of allemaal zonder filter */
  selectedIssues: { geometry?: Geometry | null }[];
}

/**
 * Bepaalt wat de kaart moet tonen. De eerste die iets oplevert, wint:
 * 1. het gekozen onderwerp, als dat de laatste actie was
 * 2. de onderwerpen op de kaart
 * 3. het hele gebied
 *
 * Geeft undefined als de kaart moet blijven staan: het onderwerp wordt nog
 * geladen, of er is niets om te tonen.
 */
export function resolveFocusTarget(input: FocusInput): FocusTarget | undefined {
  if (input.prefer === "issue") {
    // Wacht op het onderwerp, anders springt de kaart eerst ergens anders heen.
    if (isIssueLoading(input)) return undefined;

    const issueTarget = getSelectedIssueTarget(input);
    if (issueTarget) return issueTarget;
  }

  return getVisibleIssuesTarget(input) ?? getAreaTarget(input);
}

function isIssueLoading({ selectedId, issue }: FocusInput): boolean {
  return selectedId !== null && issue?.id !== selectedId;
}

/** Het gekozen onderwerp, als dat een plek op de kaart heeft. */
function getSelectedIssueTarget({
  selectedId,
  issue,
}: FocusInput): FocusTarget | undefined {
  if (selectedId === null || !issue?.geometry) return undefined;
  return {
    type: "issue",
    id: selectedId,
    bbox: toBbox(issue.geometry),
    isPoint: issue.geometry.type === "Point",
  };
}

/** De bounding box om alle onderwerpen op de kaart. */
function getVisibleIssuesTarget({
  prefer,
  filterActive,
  selectedIssues,
}: FocusInput): FocusTarget | undefined {
  // Zonder filter alleen als erom gevraagd is: bij het openen van de kaart
  // hoort het hele gebied in beeld.
  if (!filterActive && prefer !== "overview") return undefined;

  // Geen bbox betekent: er zijn geen onderwerpen met een plek op de kaart.
  const bbox = getIssuesBbox(selectedIssues);
  return bbox && { type: filterActive ? "filter" : "overview", bbox };
}

function getAreaTarget({ areaBbox }: FocusInput): FocusTarget | undefined {
  return areaBbox && { type: "area", bbox: areaBbox };
}

/**
 * Sleutel waaraan je ziet of de kaart moet bewegen: die verandert alleen als er
 * iets anders in beeld moet, dus niet als je bijvoorbeeld een titel aanpast.
 */
export function focusKey(target: FocusTarget): string {
  const id = target.type === "issue" ? target.id : "";
  // Zes decimalen is ongeveer tien centimeter; kleinere verschillen tellen niet.
  return `${target.type}${id}:${target.bbox.map((n) => n.toFixed(6)).join(",")}`;
}
