import { BookOpenTextIcon } from "@phosphor-icons/react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// A plain anchor, so crawlers can reach the directory from the list page.
export function FamilyIndexLink() {
  return (
    <a
      href="/families"
      aria-label="Family index"
      title="Family index"
      className={cn(
        buttonVariants({ variant: "outline", size: "lg" }),
        "max-xl:w-9 max-xl:px-0"
      )}
    >
      <BookOpenTextIcon className="size-4 xl:hidden" />
      <span className="max-xl:hidden">Family index</span>
    </a>
  );
}
