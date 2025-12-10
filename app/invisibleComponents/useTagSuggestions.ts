import { useState, useEffect, useCallback } from "react";

interface UseTagSuggestionsOptions {
  minChars?: number;
  maxSuggestions?: number;
  fuzzyThreshold?: number;
}

function levenshteinDistance(str1: string, str2: string): number {
  const len1 = str1.length;
  const len2 = str2.length;
  const matrix: number[][] = [];

  for (let i = 0; i <= len1; i++) {
    matrix[i] = [i];
  }

  for (let j = 0; j <= len2; j++) {
    matrix[0][j] = j;
  }

  for (let i = 1; i <= len1; i++) {
    for (let j = 1; j <= len2; j++) {
      if (str1[i - 1] === str2[j - 1]) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1,
          matrix[i][j - 1] + 1,
          matrix[i - 1][j] + 1
        );
      }
    }
  }

  return matrix[len1][len2];
}

function calculateSimilarity(query: string, target: string): number {
  const lowerQuery = query.toLowerCase();
  const lowerTarget = target.toLowerCase();

  if (lowerTarget.includes(lowerQuery)) {
    if (lowerTarget.startsWith(lowerQuery)) {
      return 1.0;
    }
    return 0.9;
  }

  const distance = levenshteinDistance(lowerQuery, lowerTarget);
  const maxLen = Math.max(lowerQuery.length, lowerTarget.length);

  return 1 - distance / maxLen;
}

export function useTagSuggestions(options: UseTagSuggestionsOptions = {}) {
  const { minChars = 1, maxSuggestions = 8, fuzzyThreshold = 0.5 } = options;

  const [allTags, setAllTags] = useState<string[]>([]);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [selectedIndex, setSelectedIndex] = useState<number>(-1);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    const loadTags = async () => {
      try {
        const response = await fetch("/api/mongo/tags");
        const data = await response.json();
        if (data.success) {
          setAllTags(data.tags);
        }
      } catch (error) {
        console.error("Failed to load tags:", error);
      }
    };

    loadTags();
  }, []);

  const searchTags = useCallback(
    (query: string, existingTags: string[] = []) => {
      console.log(
        "🔍 Searching for:",
        query,
        "| Existing tags:",
        existingTags.length
      );

      if (!query || query.length < minChars) {
        console.log("⏭️ Query too short or empty");
        setSuggestions([]);
        setSelectedIndex(-1);
        return;
      }

      if (allTags.length === 0) {
        console.log("⚠️ No tags loaded yet!");
        setSuggestions([]);
        setSelectedIndex(-1);
        return;
      }

      const lowerQuery = query.toLowerCase();
      console.log("📊 Total tags available:", allTags.length);

      const scoredTags = allTags
        .filter((tag) => !existingTags.includes(tag))
        .map((tag) => ({
          tag,
          similarity: calculateSimilarity(query, tag),
          startsWithQuery: tag.toLowerCase().startsWith(lowerQuery),
        }))
        .filter((item) => item.similarity >= fuzzyThreshold)
        .sort((a, b) => {
          if (a.startsWithQuery && !b.startsWithQuery) return -1;
          if (!a.startsWithQuery && b.startsWithQuery) return 1;
          if (a.similarity !== b.similarity) {
            return b.similarity - a.similarity;
          }

          return a.tag.localeCompare(b.tag);
        })
        .slice(0, maxSuggestions)
        .map((item) => item.tag);

      console.log("✨ Found suggestions:", scoredTags);
      setSuggestions(scoredTags);
      setSelectedIndex(scoredTags.length > 0 ? 0 : -1);
    },
    [allTags, minChars, maxSuggestions, fuzzyThreshold]
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent, currentValue: string): string | null => {
      if (suggestions.length === 0) return null;

      switch (e.key) {
        case "Tab":
          e.preventDefault();
          setSelectedIndex((prev) => (prev + 1) % suggestions.length);
          return null;

        case "Enter":
          e.preventDefault();
          if (selectedIndex >= 0 && selectedIndex < suggestions.length) {
            const selected = suggestions[selectedIndex];
            setSuggestions([]);
            setSelectedIndex(-1);
            return selected;
          }
          return null;

        case "Escape":
          e.preventDefault();
          setSuggestions([]);
          setSelectedIndex(-1);
          return null;

        case "ArrowDown":
          e.preventDefault();
          setSelectedIndex((prev) =>
            prev < suggestions.length - 1 ? prev + 1 : 0
          );
          return null;

        case "ArrowUp":
          e.preventDefault();
          setSelectedIndex((prev) =>
            prev > 0 ? prev - 1 : suggestions.length - 1
          );
          return null;

        default:
          return null;
      }
    },
    [suggestions, selectedIndex]
  );

  // Wybierz tag kliknięciem
  const selectSuggestion = useCallback((tag: string) => {
    setSuggestions([]);
    setSelectedIndex(-1);
    return tag;
  }, []);
  const addNewTags = useCallback(
    async (tags: string[]) => {
      if (tags.length === 0) return;

      try {
        const response = await fetch("/api/mongo/tags", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ tags, source: "user" }),
        });

        const data = await response.json();

        if (data.success) {
          const newTags = tags.filter((tag) => !allTags.includes(tag));
          if (newTags.length > 0) {
            setAllTags((prev) => [...prev, ...newTags]);
          }
        }
      } catch (error) {
        console.error("Failed to save new tags:", error);
      }
    },
    [allTags]
  );
  const addAITags = useCallback(
    async (tags: string[]) => {
      if (tags.length === 0) return;

      try {
        await fetch("/api/mongo/tags", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ tags, source: "ai" }),
        });

        const newTags = tags.filter((tag) => !allTags.includes(tag));
        if (newTags.length > 0) {
          setAllTags((prev) => [...prev, ...newTags]);
        }
      } catch (error) {
        console.error("Failed to save AI tags:", error);
      }
    },
    [allTags]
  );

  const clearSuggestions = useCallback(() => {
    setSuggestions([]);
    setSelectedIndex(-1);
  }, []);

  return {
    suggestions,
    selectedIndex,
    isLoading,
    searchTags,
    handleKeyDown,
    selectSuggestion,
    clearSuggestions,
    addNewTags,
    addAITags,
    allTags,
  };
}
