import { LexicalComposer } from "@lexical/react/LexicalComposer";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { ContentEditable } from "@lexical/react/LexicalContentEditable";
import { LexicalErrorBoundary } from "@lexical/react/LexicalErrorBoundary";
import { HistoryPlugin } from "@lexical/react/LexicalHistoryPlugin";
import { RichTextPlugin } from "@lexical/react/LexicalRichTextPlugin";
import { $createHeadingNode, $isHeadingNode } from "@lexical/rich-text";
import { $setBlocksType } from "@lexical/selection";
import { mergeRegister } from "@lexical/utils";
import {
  TextAlignCenterIcon,
  TextAlignLeftIcon,
  TextAlignRightIcon,
} from "@phosphor-icons/react";
import {
  $createParagraphNode,
  $createTextNode,
  $getRoot,
  $getSelection,
  $isElementNode,
  $isRangeSelection,
  type ElementFormatType,
  FORMAT_ELEMENT_COMMAND,
  HISTORY_MERGE_TAG,
  SELECTION_CHANGE_COMMAND,
  SKIP_SCROLL_INTO_VIEW_TAG,
} from "lexical";
import {
  type CSSProperties,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { ButtonGroup } from "@/components/ui/button-group";
import { EditableValue } from "@/components/ui/editable-value";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Slider } from "@/components/ui/slider";
import { useMountEffect } from "@/hooks/use-mount-effect";
import type { FontInstance } from "@/lib/fonts/types";
import { useBlockAxes } from "@/lib/tester/block-axes";
import { cn } from "@/lib/utils";
import { SIZE_MAX, SIZE_MIN, SIZE_PRESETS } from "./detail-sidebar";
import { InstanceChip } from "./instance-chip";
import {
  coordsFromStyle,
  instanceStyle,
  isTesterBlock,
  TESTER_NODES,
} from "./tester-nodes";

type BlockType = "normal" | "h1" | "h2" | "h3";
const BLOCK_OPTIONS: { value: BlockType; label: string }[] = [
  { value: "h1", label: "Heading 1" },
  { value: "h2", label: "Heading 2" },
  { value: "h3", label: "Heading 3" },
  { value: "normal", label: "Normal text" },
];

export function Tester({
  fontStyle,
  fontLoaded,
  seedLines,
  instances,
  fontName,
}: {
  fontStyle: CSSProperties;
  fontLoaded: boolean;
  seedLines: string[];
  instances: FontInstance[];
  fontName: string;
}) {
  const initialConfig = {
    namespace: "font-tester",
    nodes: TESTER_NODES,
    onError: (error: Error) => {
      throw error;
    },
    editorState: () => {
      const root = $getRoot();
      if (root.getFirstChild() !== null) return;
      const tags = ["h1", "h2", "h3"] as const;
      for (const [i, line] of seedLines.entries()) {
        const tag = tags[i];
        const block = tag ? $createHeadingNode(tag) : $createParagraphNode();
        const seedInstance = tag ? headingInstance(instances, tag) : undefined;
        if (seedInstance && isTesterBlock(block)) {
          block.setStyle(
            instanceStyle(seedInstance.coords, seedInstance.italic)
          );
        }
        block.append($createTextNode(line));
        root.append(block);
      }
    },
  };

  return (
    <LexicalComposer initialConfig={initialConfig}>
      <TesterInner
        fontStyle={fontStyle}
        fontLoaded={fontLoaded}
        instances={instances}
        fontName={fontName}
      />
    </LexicalComposer>
  );
}

const DEFAULT_SIZE: Record<BlockType, number> = {
  h1: 48,
  h2: 28,
  h3: 24,
  normal: 18,
};

const LEADING_MIN = 70;
const LEADING_MAX = 250;
const LEADING_STEP = 5;
const LEADING_PRESETS = [
  80, 100, 110, 120, 130, 140, 150, 160, 170, 180, 190, 200, 250,
];
const DEFAULT_LEADING: Record<BlockType, number> = {
  h1: 120,
  h2: 120,
  h3: 120,
  normal: 120,
};

const HEADING_WEIGHT: Record<"h1" | "h2" | "h3", number> = {
  h1: 700,
  h2: 600,
  h3: 500,
};

const REGULAR_WEIGHT = 400;

const ALIGNMENTS: {
  id: Exclude<ElementFormatType, "" | "justify" | "start" | "end">;
  icon: typeof TextAlignLeftIcon;
  label: (rtl: boolean) => string;
}[] = [
  {
    id: "left",
    icon: TextAlignLeftIcon,
    label: (rtl) => (rtl ? "Align left (end of line)" : "Align left"),
  },
  { id: "center", icon: TextAlignCenterIcon, label: () => "Align center" },
  {
    id: "right",
    icon: TextAlignRightIcon,
    label: (rtl) => (rtl ? "Align right" : "Align right (end of line)"),
  },
];

function alignedAs(
  format: ElementFormatType,
  rtl: boolean
): "left" | "center" | "right" | null {
  if (format === "center") return "center";
  if (format === "left" || format === "right") return format;
  if (format === "" || format === "start") return rtl ? "right" : "left";
  if (format === "end") return rtl ? "left" : "right";
  return null;
}

function headingInstance(
  instances: FontInstance[],
  tag: "h1" | "h2" | "h3"
): FontInstance | undefined {
  const want = HEADING_WEIGHT[tag];
  const upright = instances.filter((i) => !i.italic);
  if (upright.length === 0) return undefined;
  const weightOf = (i: FontInstance) => i.coords.wght ?? REGULAR_WEIGHT;
  return upright.reduce((best, i) =>
    Math.abs(weightOf(i) - want) < Math.abs(weightOf(best) - want) ? i : best
  );
}

function TesterInner({
  fontStyle,
  fontLoaded,
  instances,
  fontName,
}: {
  fontStyle: CSSProperties;
  fontLoaded: boolean;
  instances: FontInstance[];
  fontName: string;
}) {
  const [editor] = useLexicalComposerContext();
  const [block, setBlock] = useState<BlockType>("normal");
  const [align, setAlign] = useState<ElementFormatType>("");
  const [rtl, setRtl] = useState(false);
  const [blockStyle, setBlockStyle] = useState("");
  const [activeKeys, setActiveKeys] = useState<string[]>([]);
  const [sizes, setSizes] = useState<Record<BlockType, number>>(DEFAULT_SIZE);
  const size = sizes[block];
  const setSize = (v: number) => setSizes((s) => ({ ...s, [block]: v }));
  const [leadings, setLeadings] =
    useState<Record<BlockType, number>>(DEFAULT_LEADING);
  const leading = leadings[block];
  const setLeading = (v: number) =>
    setLeadings((l) => ({ ...l, [block]: Math.round(v) }));

  const syncFromSelection = useCallback(() => {
    const selection = $getSelection();
    if (!$isRangeSelection(selection)) {
      setActiveKeys([]);
      setBlockAxesTargetRef.current?.(null);
      return;
    }
    const anchorNode = selection.anchor.getNode();
    const element =
      anchorNode.getKey() === "root"
        ? anchorNode
        : anchorNode.getTopLevelElementOrThrow();
    const next: BlockType = $isHeadingNode(element)
      ? (element.getTag() as BlockType)
      : "normal";
    setBlock(next);
    const style = isTesterBlock(element) ? element.getStyle() : "";
    setBlockStyle(style);
    setAlign($isElementNode(element) ? element.getFormatType() : "");
    const dom = editor.getElementByKey(element.getKey());
    setRtl(dom ? getComputedStyle(dom).direction === "rtl" : false);
    const keys = Array.from(
      new Set(
        selection
          .getNodes()
          .map((n) =>
            n.getKey() === "root" ? n : n.getTopLevelElementOrThrow()
          )
          .map((n) => n.getKey())
      )
    );
    setActiveKeys(keys);
    if (setBlockAxesTargetRef.current) {
      if (keys.length === 0) {
        setBlockAxesTargetRef.current(null);
      } else {
        setBlockAxesTargetRef.current({
          coords: coordsFromStyle(style),
          setAxis: setBlockAxisRef.current,
        });
      }
    }
  }, [editor]);

  useEffect(() => {
    return mergeRegister(
      editor.registerUpdateListener(({ editorState }) => {
        editorState.read(syncFromSelection);
      }),
      editor.registerCommand(
        SELECTION_CHANGE_COMMAND,
        () => {
          syncFromSelection();
          return false;
        },
        1
      )
    );
  }, [editor, syncFromSelection]);

  // Not selected in the initial state: Lexical would scroll the first line into
  // view and push the controls off small screens. Runs again once the font is
  // ready, because hiding the editor drops its focus.
  useEffect(() => {
    if (!fontLoaded) return;
    const focused = document.activeElement;
    if (focused !== null && focused !== document.body) return;
    editor.update(
      () => {
        const selection = $getSelection();
        if (selection === null) $getRoot().getFirstChild()?.selectStart();
        else selection.dirty = true;
      },
      { tag: [HISTORY_MERGE_TAG, SKIP_SCROLL_INTO_VIEW_TAG] }
    );
  }, [editor, fontLoaded]);

  // DOM attribute instead of Lexical state to avoid polluting undo history.
  useEffect(() => {
    const marked = activeKeys
      .map((key) => editor.getElementByKey(key))
      .filter((el): el is HTMLElement => el != null);
    for (const el of marked) el.dataset.pgActive = "true";
    return () => {
      for (const el of marked) delete el.dataset.pgActive;
    };
  }, [editor, activeKeys]);

  const setBlockAxis = useCallback(
    (tag: string, value: number) => {
      editor.update(() => {
        const selection = $getSelection();
        if (!$isRangeSelection(selection)) return;
        const blocks = new Set(
          selection
            .getNodes()
            .map((n) =>
              n.getKey() === "root" ? n : n.getTopLevelElementOrThrow()
            )
        );
        for (const b of blocks) {
          if (!isTesterBlock(b)) continue;
          const style = b.getStyle();
          const next = { ...coordsFromStyle(style), [tag]: value };
          b.setStyle(instanceStyle(next, /italic/.test(style)));
        }
      });
    },
    [editor]
  );

  const blockAxesCtx = useBlockAxes();
  const setBlockAxesTarget = blockAxesCtx?.setTarget;
  const setBlockAxesTargetRef = useRef(setBlockAxesTarget);
  setBlockAxesTargetRef.current = setBlockAxesTarget;
  const setBlockAxisRef = useRef(setBlockAxis);
  setBlockAxisRef.current = setBlockAxis;
  useMountEffect(() => () => setBlockAxesTargetRef.current?.(null));

  const applyBlock = (value: BlockType) => {
    editor.update(() => {
      const selection = $getSelection();
      if (!$isRangeSelection(selection)) return;
      $setBlocksType(selection, () =>
        value === "normal" ? $createParagraphNode() : $createHeadingNode(value)
      );
    });
    setBlock(value);
  };

  const applyInstance = (inst: FontInstance) => {
    const next = instanceStyle(inst.coords, inst.italic);
    const clearing = next === blockStyle;
    editor.update(() => {
      const selection = $getSelection();
      if (!$isRangeSelection(selection)) return;
      const blocks = new Set(
        selection
          .getNodes()
          .map((n) =>
            n.getKey() === "root" ? n : n.getTopLevelElementOrThrow()
          )
      );
      for (const b of blocks) {
        if (isTesterBlock(b)) b.setStyle(clearing ? "" : next);
      }
    });
    setBlockStyle(clearing ? "" : next);
  };

  const editorStyle: CSSProperties = {
    ...fontStyle,
    "--pg-size-h1": `${sizes.h1}px`,
    "--pg-size-h2": `${sizes.h2}px`,
    "--pg-size-h3": `${sizes.h3}px`,
    "--pg-size-normal": `${sizes.normal}px`,
    "--pg-leading-h1": leadings.h1 / 100,
    "--pg-leading-h2": leadings.h2 / 100,
    "--pg-leading-h3": leadings.h3 / 100,
    "--pg-leading-normal": leadings.normal / 100,
  } as CSSProperties;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-8 gap-y-2">
        <div className="flex items-center gap-2 text-xs">
          <span>Style</span>
          <Select
            value={block}
            onValueChange={(v) => applyBlock(v as BlockType)}
          >
            <SelectTrigger
              aria-label="Text style"
              className="h-8 w-36 min-w-0"
            />
            <SelectContent>
              {BLOCK_OPTIONS.map((o, i) => (
                <SelectItem key={o.value} index={i} value={o.value}>
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span>Size</span>
          <div className="w-32 shrink-0">
            <Slider
              label="Font size"
              min={SIZE_MIN}
              max={SIZE_MAX}
              value={size}
              onChange={(v) => setSize(v as number)}
              showValue={false}
              tooltipSide="bottom"
              className="mb-0"
            />
          </div>
          <span className="flex w-8 shrink-0 items-center justify-end">
            <EditableValue
              value={size}
              min={SIZE_MIN}
              max={SIZE_MAX}
              suffix="px"
              presets={SIZE_PRESETS}
              defaultValue={DEFAULT_SIZE[block]}
              onChange={setSize}
              ariaLabel={`${block} font size`}
            />
          </span>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span>Leading</span>
          <div className="w-32 shrink-0">
            <Slider
              label="Line height"
              min={LEADING_MIN}
              max={LEADING_MAX}
              step={LEADING_STEP}
              value={leading}
              onChange={(v) => setLeading(v as number)}
              showValue={false}
              tooltipSide="bottom"
              className="mb-0"
            />
          </div>
          <span className="flex w-10 shrink-0 items-center justify-end">
            <EditableValue
              value={leading}
              min={LEADING_MIN}
              max={LEADING_MAX}
              suffix="%"
              presets={LEADING_PRESETS}
              defaultValue={DEFAULT_LEADING[block]}
              onChange={setLeading}
              ariaLabel={`${block} line height`}
            />
          </span>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span>Align</span>
          <ButtonGroup>
            {ALIGNMENTS.map(({ id, icon: Icon, label }) => {
              const on = alignedAs(align, rtl) === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() =>
                    editor.dispatchCommand(FORMAT_ELEMENT_COMMAND, id)
                  }
                  aria-label={label(rtl)}
                  aria-pressed={on}
                  className={cn(
                    "flex size-8 items-center justify-center border border-input transition-colors first:rounded-l-md last:rounded-r-md",
                    on
                      ? "border-primary bg-muted text-foreground"
                      : "hover:bg-muted hover:text-primary"
                  )}
                >
                  <Icon className="size-4" />
                </button>
              );
            })}
          </ButtonGroup>
        </div>
      </div>

      {instances.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <span className="text-xs">Instance</span>
          {instances.map((inst) => {
            const style = instanceStyle(inst.coords, inst.italic);
            const active = style === blockStyle;
            return (
              <InstanceChip
                key={`pg-chip:${inst.italic ? "i" : "u"}:${inst.name}`}
                instance={inst}
                fontName={fontName}
                fontLoaded={fontLoaded}
                active={active}
                onSelect={() => applyInstance(inst)}
              />
            );
          })}
        </div>
      )}

      <Separator className="-mx-4 data-horizontal:w-auto md:-mx-6" />
      {/* Hidden until the font is ready, or the text would appear in a fallback,
          vanish while the font downloads, then reflow. */}
      <div className={cn("py-2", !fontLoaded && "invisible")}>
        <RichTextPlugin
          contentEditable={
            <ContentEditable
              aria-label="Tester editor"
              className="tester-editor w-full break-words outline-none"
              style={editorStyle}
            />
          }
          ErrorBoundary={LexicalErrorBoundary}
        />
      </div>
      <HistoryPlugin />
    </div>
  );
}
