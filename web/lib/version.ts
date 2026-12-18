import { getBrandName } from "./brand";

/** Normalize a version string into a ``vMAJOR.MINOR.PATCH`` tag form.
 *
 * Accepts PEP 440 / semver forms used in ``deeptutor/__version__.py`` and
 * GitHub release tags (``1.4.0``, ``v1.4.0``, ``1.4.0rc1``, ``v1.0.0-beta.4``)
 * while rejecting git-describe output like ``v1.2.3-5-gabc1234``.
 */
export function normalizeVersionTag(
  raw: string | null | undefined,
): string | null {
  const value = raw?.trim();
  if (!value) return null;
  const match = value.match(
    /^v?(\d+\.\d+\.\d+(?:(?:rc|a|b)\d+|\.dev\d+|\.post\d+|-[A-Za-z][0-9A-Za-z.-]*)?)$/,
  );
  return match ? `v${match[1]}` : null;
}

/** Client names, matching ``edition()`` in apps/desktop/src/platform.mjs.
 *
 * ``full`` (start screen, Settings): ``Open {brand} for MacOS with Apple Silicon``.
 * ``short`` where space is tight: ``MacOS (Apple Silicon)``.
 */
export interface ClientEdition {
  full: string;
  short: string;
}

function editions(brand: string): Record<string, ClientEdition> {
  return {
    "macOS; arm64": {
      full: `Open ${brand} for MacOS with Apple Silicon`,
      short: "MacOS (Apple Silicon)",
    },
    "macOS; x64": {
      full: `Open ${brand} for MacOS with Intel Silicon`,
      short: "MacOS (Intel)",
    },
    "Windows; x64": { full: `Open ${brand} for Windows`, short: "Windows" },
    "Linux; x64": { full: `Open ${brand} for Linux`, short: "Linux (x64)" },
    // Shells from 1.7.0 sent no architecture.
    macOS: { full: `Open ${brand} for MacOS`, short: "MacOS" },
    Windows: { full: `Open ${brand} for Windows`, short: "Windows" },
    Linux: { full: `Open ${brand} for Linux`, short: "Linux (x64)" },
  };
}

/** The desktop shell appends ``OpenDeepTutor/<version> (macOS; arm64)`` to its user agent. */
const DESKTOP_AGENT = /\bOpenDeepTutor\/\S+ \(([^)]+)\)/;

/** The client this page runs in: a desktop edition, or the web UI in a browser. */
export function clientEdition(userAgent?: string | null): ClientEdition {
  const agent =
    userAgent ?? (typeof navigator === "undefined" ? "" : navigator.userAgent);
  const platform = DESKTOP_AGENT.exec(agent)?.[1];
  const brand = getBrandName();
  return (
    (platform && editions(brand)[platform]) || {
      full: `Open ${brand} Web`,
      short: "Web",
    }
  );
}

/** ``Open {brand} for MacOS with Apple Silicon v1.7.1`` / ``Open {brand} Web v1.7.1``. */
export function clientEditionLabel(
  version: string | null | undefined,
  userAgent?: string | null,
  form: keyof ClientEdition = "full",
): string {
  const tag = normalizeVersionTag(version);
  return [clientEdition(userAgent)[form], tag].filter(Boolean).join(" ");
}
