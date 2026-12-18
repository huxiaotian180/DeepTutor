/** Runtime product brand name.
 *
 * The backend serves the configured value (`brand_name` in system.json) from
 * `/api/settings/ui`; `BrandProvider` writes it here so non-React helpers and
 * legacy literals follow the same value. Defaults to `chazuo` before the
 * fetch resolves (and during SSR).
 */
export const DEFAULT_BRAND_NAME = "chazuo";

let currentBrandName = DEFAULT_BRAND_NAME;

export function getBrandName(): string {
  return currentBrandName;
}

export function setBrandName(name: string | null | undefined): string {
  const next = typeof name === "string" ? name.trim() : "";
  currentBrandName = next || DEFAULT_BRAND_NAME;
  return currentBrandName;
}

/** Replace `{brand}` and literal historical brand names with the active brand. */
export function brandText(
  value: string,
  brand: string = getBrandName(),
): string {
  return value.replace(
    /\{brand\}|(?<![A-Za-z0-9_])(?:chazuo|DeepTutor)(?![A-Za-z0-9_])/g,
    brand,
  );
}
