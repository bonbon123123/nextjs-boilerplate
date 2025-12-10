import React, { useEffect, useRef, useState } from "react";

interface TagSuggestionsProps {
  suggestions: string[];
  selectedIndex: number;
  onSelect: (tag: string) => void;
  inputRect: DOMRect | null;
}

const TagSuggestions: React.FC<TagSuggestionsProps> = ({
  suggestions,
  selectedIndex,
  onSelect,
  inputRect,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = React.useState<React.CSSProperties>({});

  useEffect(() => {
    if (inputRect) {
      const newPosition: React.CSSProperties = {
        position: "fixed",
        bottom: `${window.innerHeight - inputRect.top + 8}px`,
        left: `${inputRect.left}px`,
        maxWidth: `${Math.min(
          inputRect.width * 1.5,
          window.innerWidth - inputRect.left - 20
        )}px`,
        zIndex: 1000,
      };
      setPosition(newPosition);
    }
  }, [inputRect]);

  useEffect(() => {
    if (containerRef.current && selectedIndex >= 0) {
      const selectedElement = containerRef.current.children[
        selectedIndex
      ] as HTMLElement;
      if (selectedElement) {
        selectedElement.scrollIntoView({
          inline: "center",
          behavior: "smooth",
          block: "nearest",
        });
      }
    }
  }, [selectedIndex]);

  if (suggestions.length === 0 || !inputRect) return null;

  return (
    <div
      ref={containerRef}
      style={position}
      className="bg-base-200 border-2 border-primary rounded-lg shadow-2xl px-3 py-2"
    >
      {/* Tagi w poziomie - używając Twoich gotowych styli */}
      <div className="flex flex-wrap gap-2">
        {suggestions.map((tag, index) => (
          <button
            key={tag}
            onClick={() => onSelect(tag)}
            className={`
              tag transition-all duration-200 cursor-pointer
              ${
                index === selectedIndex
                  ? "badge-success scale-110 shadow-lg ring-2 ring-success ring-offset-2 ring-offset-base-200"
                  : "badge-primary hover:scale-105 hover:shadow-md"
              }
            `}
          >
            {index === selectedIndex && <span className="text-xs mr-1">▶</span>}
            <span>{tag}</span>
          </button>
        ))}
      </div>
    </div>
  );
};

export default TagSuggestions;
