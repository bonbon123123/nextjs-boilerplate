import React, { useState, useRef, useEffect } from "react";
import { SPECIAL_TAG_TYPES, parseTag, getTagColor } from "../interfaces/tags";
import { useTagSuggestions } from "@/app/invisibleComponents/useTagSuggestions";
import TagSuggestions from "./TagSuggestions";

interface TagInputProps {
  tags: string[];
  onChange: (tags: string[]) => void;
  showSpecialTags?: boolean;
}

const TagInput: React.FC<TagInputProps> = ({
  tags,
  onChange,
  showSpecialTags = false,
}) => {
  const [inputValue, setInputValue] = useState("");
  const [showSpecialTagMenu, setShowSpecialTagMenu] = useState(false);
  const [selectedSpecialType, setSelectedSpecialType] = useState<string | null>(
    null
  );
  const inputRef = useRef<HTMLInputElement>(null);
  const [inputRect, setInputRect] = useState<DOMRect | null>(null);

  const {
    suggestions,
    selectedIndex,
    searchTags,
    handleKeyDown,
    selectSuggestion,
    clearSuggestions,
    addNewTags,
  } = useTagSuggestions({ minChars: 1, maxSuggestions: 8 });

  // Aktualizuj pozycję inputa dla podpowiedzi
  useEffect(() => {
    const updateRect = () => {
      if (inputRef.current && suggestions.length > 0) {
        const rect = inputRef.current.getBoundingClientRect();
        setInputRect(rect);
      } else {
        setInputRect(null);
      }
    };

    updateRect();

    // Aktualizuj przy resize i scroll
    const handleUpdate = () => {
      if (suggestions.length > 0) {
        updateRect();
      }
    };

    window.addEventListener("resize", handleUpdate);
    window.addEventListener("scroll", handleUpdate, true);

    return () => {
      window.removeEventListener("resize", handleUpdate);
      window.removeEventListener("scroll", handleUpdate, true);
    };
  }, [suggestions.length]);

  // Wyszukuj podpowiedzi gdy zmienia się wartość inputa
  useEffect(() => {
    if (inputValue.trim()) {
      searchTags(inputValue.trim(), tags);
    } else {
      clearSuggestions();
    }
  }, [inputValue, tags, searchTags, clearSuggestions]);

  const handleAddTag = async (tagToAdd: string) => {
    const trimmedTag = tagToAdd.trim().toLowerCase();

    if (trimmedTag && !tags.includes(trimmedTag)) {
      const newTags = [...tags, trimmedTag];
      onChange(newTags);

      // Dodaj nowy tag do bazy jeśli nie istnieje
      await addNewTags([trimmedTag]);
    }

    setInputValue("");
    clearSuggestions();
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    // Sprawdź czy hook obsłuży ten klawisz (Tab, Enter, Escape, strzałki)
    const selectedTag = handleKeyDown(e, inputValue);

    if (selectedTag) {
      // Enter naciśnięty z aktywną podpowiedzią
      handleAddTag(selectedTag);
      return;
    }

    // Standardowa obsługa Enter gdy nie ma podpowiedzi
    if (e.key === "Enter" && suggestions.length === 0) {
      e.preventDefault();
      if (inputValue.trim()) {
        handleAddTag(inputValue);
      }
    }

    // Backspace usuwa ostatni tag gdy input jest pusty
    if (e.key === "Backspace" && inputValue === "" && tags.length > 0) {
      e.preventDefault();
      onChange(tags.slice(0, -1));
    }
  };

  const handleSuggestionSelect = (tag: string) => {
    handleAddTag(tag);
  };

  const handleRemoveTag = (tagToRemove: string) => {
    onChange(tags.filter((t) => t !== tagToRemove));
  };

  const handleSpecialTagAdd = (prefix: string, value: string) => {
    const specialTag = `${prefix}:${value}`;

    // Usuń poprzedni tag z tym samym prefixem (jeśli multiple = false)
    const specialType = SPECIAL_TAG_TYPES.find((t) => t.prefix === prefix);
    if (specialType && !specialType.multiple) {
      const filteredTags = tags.filter((t) => !t.startsWith(`${prefix}:`));
      onChange([...filteredTags, specialTag]);
    } else {
      if (!tags.includes(specialTag)) {
        onChange([...tags, specialTag]);
      }
    }

    setShowSpecialTagMenu(false);
    setSelectedSpecialType(null);
  };

  return (
    <div className="w-full">
      {/* Wyświetlanie tagów */}
      <div className="flex flex-wrap gap-2 mb-3">
        {tags.map((tag) => {
          const parsed = parseTag(tag);
          const colorClass = getTagColor(tag);

          return (
            <div
              key={tag}
              className={`badge ${colorClass} gap-2 text-sm font-semibold px-3 py-2`}
            >
              {parsed.type === "special" && parsed.specialType && (
                <span className="text-xs opacity-70">
                  {parsed.specialType.label}:
                </span>
              )}
              <span>{parsed.value}</span>
              <button
                type="button"
                onClick={() => handleRemoveTag(tag)}
                className="hover:text-error transition-colors"
                aria-label={`Remove ${tag}`}
              >
                ✕
              </button>
            </div>
          );
        })}
      </div>

      {/* Input z podpowiedziami */}
      <div className="relative">
        <input
          ref={inputRef}
          type="text"
          value={inputValue}
          onChange={(e) => setInputValue(e.target.value)}
          onKeyDown={handleInputKeyDown}
          placeholder="Type a tag... (Tab to cycle suggestions, Enter to add)"
          className="input input-bordered w-full"
          autoComplete="off"
        />

        {/* Komponent podpowiedzi */}
        <TagSuggestions
          suggestions={suggestions}
          selectedIndex={selectedIndex}
          onSelect={handleSuggestionSelect}
          inputRect={inputRect}
        />
      </div>

      {/* Special Tags */}
      {showSpecialTags && (
        <div className="mt-3">
          <button
            type="button"
            onClick={() => setShowSpecialTagMenu(!showSpecialTagMenu)}
            className="btn btn-sm btn-outline"
          >
            Add Special Tag
          </button>

          {showSpecialTagMenu && (
            <div className="mt-2 p-3 bg-base-200 rounded-lg">
              <div className="flex flex-wrap gap-2 mb-2">
                {SPECIAL_TAG_TYPES.map((type) => (
                  <button
                    key={type.id}
                    type="button"
                    onClick={() => setSelectedSpecialType(type.id)}
                    className={`btn btn-xs ${
                      selectedSpecialType === type.id
                        ? "btn-primary"
                        : "btn-ghost"
                    }`}
                  >
                    {type.label}
                  </button>
                ))}
              </div>

              {selectedSpecialType === "danger" && (
                <div className="flex gap-2 mt-2">
                  <button
                    type="button"
                    onClick={() => handleSpecialTagAdd("danger", "sfw")}
                    className="btn btn-sm btn-success"
                  >
                    SFW
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSpecialTagAdd("danger", "nsfw")}
                    className="btn btn-sm btn-error"
                  >
                    NSFW
                  </button>
                </div>
              )}

              {selectedSpecialType && selectedSpecialType !== "danger" && (
                <input
                  type="text"
                  placeholder={`Enter ${
                    SPECIAL_TAG_TYPES.find((t) => t.id === selectedSpecialType)
                      ?.label
                  }...`}
                  className="input input-sm input-bordered w-full mt-2"
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      const value = e.currentTarget.value.trim();
                      if (value && selectedSpecialType) {
                        handleSpecialTagAdd(selectedSpecialType, value);
                        e.currentTarget.value = "";
                      }
                    }
                  }}
                />
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default TagInput;
