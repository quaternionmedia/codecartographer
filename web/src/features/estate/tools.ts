/**
 * How the Harness panel words the tools the harness offers.
 *
 * Pure: it takes the document `/harness/tools` returns and gives back what
 * the panel shows, and imports nothing, so it is asserted under node.
 */

/** One property of a tool's input schema. */
export interface TakesRow {
  name: string;
  type: string;
  required: boolean;
  says: string;
}

/** One tool as the harness lists it. */
export interface ToolRow {
  name: string;
  says: string;
  cut: boolean;
  takes: TakesRow[];
}

/** `/harness/tools`. */
export interface ToolsDocument {
  where: string;
  tools: ToolRow[];
  count: number;
  more: number;
}

/** How many tools the harness offers. */
export function toolsShown(count: number): string {
  if (count === 0) return 'the harness offers no tool';
  return count === 1 ? 'the harness offers 1 tool' : `the harness offers ${count} tools`;
}

/** One thing a tool takes: its name, its type when the schema states one, and whether it is required. */
export function takesShown(takes: TakesRow): string {
  const said = [takes.name, takes.type, takes.required ? 'required' : 'optional'].filter((word) => word !== '').join(' · ');
  return takes.says ? `${said} — ${takes.says}` : said;
}

/** What is said of a tool whose schema names no property. */
export const TAKES_NOTHING = 'takes nothing';

/** What is said under a list of tools cut short, or ''. */
export function toolsMoreShown(more: number): string {
  return more > 0 ? `${more} more the harness offers are not listed here.` : '';
}
