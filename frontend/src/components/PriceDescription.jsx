import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";

const LONG_TEXT_CHAR_THRESHOLD = 110;
const CLAMP_LINE_LIMIT = 3;

export function PriceDescription({
  text,
  clamp = false,
  className = "",
  stopLinkNavigation = false,
}) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const [isOverflowing, setIsOverflowing] = useState(false);
  const paragraphRef = useRef(null);

  const content = typeof text === "string" ? text.trim() : "";

  const exceedsHeuristic =
    clamp &&
    (content.length > LONG_TEXT_CHAR_THRESHOLD ||
      content.split("\n").length > CLAMP_LINE_LIMIT);

  useEffect(() => {
    if (!clamp || !content || expanded) return;
    const el = paragraphRef.current;
    if (!el) return;
    if (el.scrollHeight > el.clientHeight + 1) {
      setIsOverflowing(true);
    }
  }, [clamp, content, expanded]);

  if (!content) return null;

  const canToggle = clamp && (exceedsHeuristic || isOverflowing);

  const handleToggle = (e) => {
    if (stopLinkNavigation) {
      e.preventDefault();
      e.stopPropagation();
    }
    setExpanded((prev) => !prev);
  };

  return (
    <div className={cn("min-w-0", className)} data-testid="price-description">
      <p
        ref={paragraphRef}
        className={cn(
          "whitespace-pre-line break-words",
          clamp && !expanded && "line-clamp-3"
        )}
      >
        {content}
      </p>
      {canToggle && (
        <button
          type="button"
          onClick={handleToggle}
          className="mt-1 inline-flex text-xs font-medium text-amber-700 underline underline-offset-4 hover:text-amber-800 cursor-pointer"
        >
          {expanded ? t("common.showLess") : t("common.showMore")}
        </button>
      )}
    </div>
  );
}
