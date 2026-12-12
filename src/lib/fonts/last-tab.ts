import { useLocalStorageState } from "@/hooks/use-local-storage-state";

import { TAB_SLUGS, type TabSlug } from "./tab-slugs";

export { TAB_SLUGS, type TabSlug } from "./tab-slugs";

const KEY = "font-fridge.detail-tab";
const DEFAULT_TAB: TabSlug = "instances";

const isTabSlug = (raw: string): raw is TabSlug =>
  (TAB_SLUGS as readonly string[]).includes(raw);

export function useLastDetailTab(): [TabSlug, (slug: TabSlug) => void] {
  const [raw, setRaw] = useLocalStorageState(KEY, DEFAULT_TAB);
  return [isTabSlug(raw) ? raw : DEFAULT_TAB, setRaw];
}
