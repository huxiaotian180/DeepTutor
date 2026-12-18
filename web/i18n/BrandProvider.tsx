"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import i18n from "i18next";

import { apiFetch, apiUrl } from "@/lib/api";
import { DEFAULT_BRAND_NAME, getBrandName, setBrandName } from "@/lib/brand";
import { initI18n } from "./init";

initI18n();

const BrandContext = createContext<string>(DEFAULT_BRAND_NAME);

export function useBrand(): string {
  return useContext(BrandContext);
}

function applyBrand(next: string): string {
  const previous = getBrandName();
  const brand = setBrandName(next);
  const interpolation = i18n.options.interpolation;
  if (interpolation) {
    interpolation.defaultVariables = {
      ...(interpolation.defaultVariables ?? {}),
      brand,
    };
  }
  if (typeof document !== "undefined") {
    if (
      !document.title ||
      document.title === previous ||
      document.title === DEFAULT_BRAND_NAME
    ) {
      document.title = brand;
    }
  }
  // Re-render subscribed translations with the new interpolation variable.
  i18n.emit("languageChanged", i18n.language);
  return brand;
}

export function BrandProvider({ children }: { children: ReactNode }) {
  const [brand, setBrand] = useState<string>(() => getBrandName());

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await apiFetch(apiUrl("/api/settings/ui"), {
          signal: controller.signal,
          skipAuthRedirect: true,
        });
        if (!response.ok) return;
        const payload = (await response.json()) as { brand?: unknown };
        if (typeof payload.brand === "string" && payload.brand.trim()) {
          setBrand(applyBrand(payload.brand.trim()));
        }
      } catch {
        // Offline or unauthenticated: keep the default brand.
      }
    })();
    return () => controller.abort();
  }, []);

  return (
    <BrandContext.Provider value={brand}>{children}</BrandContext.Provider>
  );
}
