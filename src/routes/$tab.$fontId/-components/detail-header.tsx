import { ArrowLeftIcon, GoogleLogoIcon } from "@phosphor-icons/react";
import { Link, useCanGoBack, useRouter } from "@tanstack/react-router";
import type * as React from "react";
import { useLayoutEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { AboutLink } from "@/components/about-link";
import { FavoriteToggle } from "@/components/favorite-toggle";
import { FontTraits } from "@/components/font-traits";
import { GithubLink } from "@/components/github-link";
import {
  HeaderButtonGroup,
  HeaderButtonGroupItem,
} from "@/components/header-button-group";
import {
  RAIL_BTN_OFF,
  RAIL_HEADER_BTN,
  RAIL_HEADER_CELL,
} from "@/components/rail-button";
import { repoHostIcon } from "@/components/repo-host-icon";
import { ThemeToggle } from "@/components/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { useFaceReady } from "@/hooks/use-face-ready";
import { useMountEffect } from "@/hooks/use-mount-effect";
import { emptyFilter } from "@/lib/fonts/filter/state";
import type { FontRecord } from "@/lib/fonts/types";
import { backWithViewTransition } from "@/lib/view-transition";

const SECONDARY_HEADER_CELL = `${RAIL_HEADER_CELL} text-muted-foreground transition-colors duration-base ease-snap hover:text-foreground`;

export function DetailHeader({ font }: { font: FontRecord }) {
  const router = useRouter();
  // Deferred: server can't read browser history.
  const [mounted, setMounted] = useState(false);
  useMountEffect(() => setMounted(true));
  const canGoBack = useCanGoBack() && mounted;

  const RepoIcon = repoHostIcon(font.repositoryUrl);

  const copyName = async () => {
    try {
      await navigator.clipboard.writeText(font.name);
      toast.success("Copied font name", { description: font.name });
    } catch {
      toast.error("Copy failed");
    }
  };

  return (
    <>
      <div className="flex w-full min-w-0 items-center gap-1 md:w-auto">
        <div className={RAIL_HEADER_CELL}>
          {canGoBack ? (
            <button
              type="button"
              aria-label="Back to all fonts"
              onClick={() =>
                backWithViewTransition(() => router.history.back())
              }
              className={`${RAIL_HEADER_BTN} ${RAIL_BTN_OFF}`}
            >
              <ArrowLeftIcon className="size-5 shrink-0" />
            </button>
          ) : (
            <Link
              to="/"
              viewTransition
              aria-label="Back to all fonts"
              className={`${RAIL_HEADER_BTN} ${RAIL_BTN_OFF}`}
            >
              <ArrowLeftIcon className="size-5 shrink-0" />
            </Link>
          )}
        </div>
        <Separator aria-hidden orientation="vertical" className="mx-2 h-5" />
        {/* The padding keeps long descenders from being clipped by the overflow. */}
        <div className="-my-1 flex min-w-0 items-baseline gap-2 overflow-x-auto py-1">
          <h1 className="shrink-0 font-semibold text-lg leading-tight">
            <button
              type="button"
              onClick={copyName}
              aria-label={`Copy font name "${font.name}"`}
              title="Copy font name"
              className="relative cursor-pointer whitespace-nowrap rounded outline-none transition-colors hover:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
            >
              <FontNameLabel name={font.name} />
            </button>
          </h1>
          {font.designer && (
            <p className="shrink-0 whitespace-nowrap text-xs">
              {font.designer}
            </p>
          )}
        </div>
      </div>
      <div className="hidden w-full flex-wrap items-center gap-2 lg:ml-auto lg:flex lg:w-auto lg:shrink-0 lg:flex-nowrap">
        <FontTraits font={font} selection={emptyFilter} />
        {font.license && (
          <Badge variant="outline" className="bg-background">
            {font.license}
          </Badge>
        )}
      </div>

      <div className="ml-auto hidden shrink-0 items-center gap-1 md:flex lg:ml-0">
        <Separator aria-hidden orientation="vertical" className="mx-2 h-5" />
        <HeaderButtonGroup className="relative flex items-center gap-1">
          <HeaderButtonGroupItem index={0} className={RAIL_HEADER_CELL}>
            <HeaderLink
              href={`https://fonts.google.com/specimen/${font.name.replace(/\s+/g, "+")}`}
              aria-label={`View ${font.name} on Google Fonts`}
              icon={GoogleLogoIcon}
            />
          </HeaderButtonGroupItem>
          {font.repositoryUrl && (
            <HeaderButtonGroupItem index={1} className={RAIL_HEADER_CELL}>
              <HeaderLink
                href={font.repositoryUrl}
                aria-label={`View ${font.name}'s source repository`}
                icon={RepoIcon}
              />
            </HeaderButtonGroupItem>
          )}
          <Separator aria-hidden orientation="vertical" className="mx-2 h-5" />
          <HeaderButtonGroupItem
            index={font.repositoryUrl ? 2 : 1}
            className={SECONDARY_HEADER_CELL}
          >
            <ThemeToggle variant="header" />
          </HeaderButtonGroupItem>
          <HeaderButtonGroupItem
            index={font.repositoryUrl ? 3 : 2}
            className={SECONDARY_HEADER_CELL}
          >
            <AboutLink variant="header" />
          </HeaderButtonGroupItem>
          <HeaderButtonGroupItem
            index={font.repositoryUrl ? 4 : 3}
            className={SECONDARY_HEADER_CELL}
          >
            <GithubLink variant="header" />
          </HeaderButtonGroupItem>
          <HeaderButtonGroupItem
            index={font.repositoryUrl ? 5 : 4}
            className={SECONDARY_HEADER_CELL}
          >
            <FavoriteToggle fontId={font.id} variant="header" />
          </HeaderButtonGroupItem>
        </HeaderButtonGroup>
      </div>
    </>
  );
}

/**
 * The name in its own font, laid over an invisible copy in the interface font.
 * The copy sets the width, so the designer beside it stays put when the font
 * arrives; a wider font is scaled down to fit.
 */
function FontNameLabel({ name }: { name: string }) {
  const labelRef = useRef<HTMLSpanElement>(null);
  const ready = useFaceReady({ family: name, text: name, weight: 600 });

  useLayoutEffect(() => {
    const label = labelRef.current;
    const box = label?.parentElement;
    if (!(label && box)) return;
    const fit = ready ? box.offsetWidth / label.offsetWidth : 1;
    label.style.scale = fit < 1 ? fit.toFixed(3) : "";
  }, [ready]);

  return (
    <>
      <span aria-hidden className="invisible">
        {name}
      </span>
      <span
        ref={labelRef}
        className="absolute top-0 left-0 origin-left"
        style={
          ready ? { fontFamily: `"${name}", var(--font-sans)` } : undefined
        }
      >
        {name}
      </span>
    </>
  );
}

function HeaderLink({
  href,
  icon: Icon,
  "aria-label": ariaLabel,
}: {
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  "aria-label": string;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      aria-label={ariaLabel}
      className={RAIL_HEADER_BTN}
    >
      <Icon className="size-5 shrink-0" />
    </a>
  );
}
