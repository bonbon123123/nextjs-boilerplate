"use client";
import { useState, useEffect } from "react";
import { useDropzone } from "react-dropzone";
import ImageDisplay from "@/app/components/ImageDisplay";
import Button from "@/app/components/Button";

interface FileWithTags {
  file: File;
  tags: string[];
}

const getImageDimensions = (
  file: File
): Promise<{ width: number; height: number }> => {
  return new Promise((resolve) => {
    const img = document.createElement("img");
    img.onload = () => {
      resolve({ width: img.width, height: img.height });
      URL.revokeObjectURL(img.src);
    };
    img.onerror = () => {
      resolve({ width: 0, height: 0 });
      URL.revokeObjectURL(img.src);
    };
    img.src = URL.createObjectURL(file);
  });
};

const UploadPage = () => {
  const [files, setFiles] = useState<FileWithTags[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [batchTagging, setBatchTagging] = useState(false);
  const [batchProgress, setBatchProgress] = useState(0);
  const [showUploadAll, setShowUploadAll] = useState(false);
  const [uploadingAll, setUploadingAll] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);

  const ML_SERVICE_URL = process.env.NEXT_PUBLIC_ML_SERVICE_URL;

  const handleImageSubmit = (fileToRemove: File) => {
    const newFiles = files.filter((f) => f.file !== fileToRemove);
    setFiles(newFiles);
    if (currentIndex >= newFiles.length && newFiles.length > 0) {
      setCurrentIndex(newFiles.length - 1);
    } else if (newFiles.length === 0) {
      setCurrentIndex(0);
    }
  };

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop: (acceptedFiles: File[]) => {
      const newFiles = acceptedFiles.map((f) => ({ file: f, tags: [] }));
      setFiles((prev) => [...prev, ...newFiles]);
    },
    accept: { "image/*": [] },
    multiple: true,
  });

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (files.length === 0) return;
      const activeElement = document.activeElement;
      if (
        activeElement?.tagName === "INPUT" ||
        activeElement?.tagName === "TEXTAREA"
      )
        return;

      if (event.key === "ArrowLeft") {
        event.preventDefault();
        setCurrentIndex(
          currentIndex === 0 ? files.length - 1 : currentIndex - 1
        );
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        setCurrentIndex(
          currentIndex === files.length - 1 ? 0 : currentIndex + 1
        );
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [currentIndex, files.length]);

  const updateTags = (file: File, newTags: string[]) => {
    setFiles((prev) =>
      prev.map((f) => (f.file === file ? { ...f, tags: newTags } : f))
    );
  };

  const clearAllFiles = () => {
    if (confirm(`Remove all ${files.length} files?`)) {
      setFiles([]);
      setCurrentIndex(0);
    }
  };

  const handleBatchAITagging = async () => {
    if (files.length === 0) return;

    setBatchTagging(true);
    setBatchProgress(0);

    try {
      const formData = new FormData();
      files.forEach((fileWithTags) => {
        formData.append("files", fileWithTags.file);
      });

      const response = await fetch(`${ML_SERVICE_URL}/predict-batch`, {
        method: "POST",
        body: formData,
      });

      if (!response.ok) {
        throw new Error(`ML Service error: ${response.status}`);
      }

      const data = await response.json();

      if (data.success && data.results) {
        // Zbierz wszystkie tagi AI do zapisania w bazie
        const allAITags = new Set<string>();

        const updatedFiles = files.map((fileWithTags) => {
          const result = data.results.find(
            (r: any) => r.filename === fileWithTags.file.name
          );

          if (result && result.confident_tags) {
            const autoTags = result.confident_tags
              .filter((t: any) => t.confidence > 0.5)
              .map((t: any) => t.tag);

            // Dodaj do zbioru wszystkich tagów AI
            autoTags.forEach((tag: string) => allAITags.add(tag));

            const existingTags = fileWithTags.tags;
            const newTags = [...new Set([...existingTags, ...autoTags])];

            return { ...fileWithTags, tags: newTags };
          }

          return fileWithTags;
        });

        setFiles(updatedFiles);
        setShowUploadAll(true);

        if (allAITags.size > 0) {
          try {
            await fetch("/api/mongo/tags", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                tags: Array.from(allAITags),
                source: "ai",
              }),
            });
          } catch (err) {
            console.error("Failed to save batch AI tags:", err);
          }
        }

        alert(`Successfully tagged ${data.total_processed} images!`);
      }
    } catch (error) {
      console.error("Batch AI tagging error:", error);
      alert(
        "Failed to perform batch AI tagging. Please check if ML service is running."
      );
    } finally {
      setBatchTagging(false);
      setBatchProgress(0);
    }
  };

  const uploadAll = async () => {
    if (files.length === 0) return;
    setUploadingAll(true);
    setUploadProgress(0);

    const allUserTags = new Set<string>();
    files.forEach((f) => {
      f.tags.forEach((tag) => allUserTags.add(tag));
    });

    if (allUserTags.size > 0) {
      try {
        await fetch("/api/mongo/tags", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            tags: Array.from(allUserTags),
            source: "user",
          }),
        });
      } catch (err) {
        console.error("Failed to save batch user tags:", err);
      }
    }

    try {
      for (let i = 0; i < files.length; i++) {
        const fileWithTags = files[i];

        // Pobierz wymiary obrazu przed uploadem
        const dimensions = await getImageDimensions(fileWithTags.file);

        const formData = new FormData();
        formData.append("files", fileWithTags.file);
        formData.append("tags", JSON.stringify(fileWithTags.tags || []));
        formData.append("userId", "");
        formData.append("width", dimensions.width.toString());
        formData.append("height", dimensions.height.toString());

        const res = await fetch("/api/uploadthing/fileUpload", {
          method: "POST",
          body: formData,
        });

        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(
            data.error || `Upload failed for ${fileWithTags.file.name}`
          );
        }

        setUploadProgress(Math.round(((i + 1) / files.length) * 100));
      }

      alert("All files uploaded successfully");
      setFiles([]);
      setCurrentIndex(0);
      setShowUploadAll(false);
    } catch (err: any) {
      console.error(err);
      alert(`Upload all failed: ${err.message || err}`);
    } finally {
      setUploadingAll(false);
      setUploadProgress(0);
    }
  };

  return (
    <div className="min-h-screen bg-base-100 px-4 md:px-8 py-4">
      <div className="max-w-7xl mx-auto">
        <div className="flex justify-between items-center mb-6">
          <h1 className="text-3xl font-bold text-base-content">
            Upload Images
          </h1>
          <div className="flex gap-2">
            {files.length > 0 && (
              <>
                <button
                  onClick={handleBatchAITagging}
                  disabled={batchTagging}
                  className="btn btn-secondary btn-sm"
                >
                  {batchTagging ? (
                    <>
                      <span className="loading loading-spinner loading-xs"></span>
                      AI Tagging...
                    </>
                  ) : (
                    <>AI Tag All ({files.length})</>
                  )}
                </button>
                <button
                  onClick={clearAllFiles}
                  className="btn btn-error btn-sm"
                >
                  Clear All ({files.length})
                </button>
                {(showUploadAll ||
                  (files.length > 0 && currentIndex === files.length - 1)) && (
                  <button
                    onClick={uploadAll}
                    disabled={uploadingAll}
                    className="btn btn-primary btn-sm"
                  >
                    {uploadingAll ? (
                      <>
                        <span className="loading loading-spinner loading-xs"></span>
                        Uploading {uploadProgress}%
                      </>
                    ) : (
                      <>Upload All</>
                    )}
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        {/* Dropzone */}
        <div
          {...getRootProps()}
          className={`card shadow-lg p-8 border-2 border-dashed mb-6 cursor-pointer transition-all ${
            isDragActive
              ? "border-primary bg-primary bg-opacity-10"
              : "border-base-300 bg-base-200"
          }`}
        >
          <input {...getInputProps()} />
          <div className="text-center">
            {isDragActive ? (
              <p className="text-lg text-primary font-semibold">
                Drop the files here ...
              </p>
            ) : (
              <>
                <p className="text-lg font-semibold mb-2">
                  Drag and drop images here
                </p>
                <p className="text-sm text-base-content opacity-60">
                  or click to select files
                </p>
              </>
            )}
          </div>
        </div>

        {/* Batch Progress */}
        {batchTagging && (
          <div className="card shadow-lg bg-base-200 p-4 mb-4">
            <p className="text-sm font-semibold mb-2">
              AI is analyzing {files.length} images...
            </p>
            <progress className="progress progress-secondary w-full"></progress>
          </div>
        )}

        {/* Image Display */}
        {files.length > 0 && (
          <div className="card shadow-lg bg-base-200 p-4">
            {/* Progress */}
            <div className="flex justify-between items-center mb-4">
              <span className="text-sm font-semibold">
                Image {currentIndex + 1} of {files.length}
              </span>
              <progress
                value={currentIndex + 1}
                max={files.length}
                className="progress progress-primary flex-1 mx-4"
              ></progress>
              <span className="text-xs opacity-70">
                {files.length - currentIndex - 1} remaining
              </span>
            </div>

            <div className="flex gap-4">
              <Button
                onClick={() =>
                  setCurrentIndex(
                    currentIndex === 0 ? files.length - 1 : currentIndex - 1
                  )
                }
              >
                ← Previous
              </Button>

              <div className="flex-1">
                <ImageDisplay
                  key={`${files[currentIndex].file.name}-${currentIndex}`}
                  image={files[currentIndex].file}
                  tags={files[currentIndex].tags}
                  onTagsChange={(file: File, newTags: string[]) => {
                    setFiles((prev) =>
                      prev.map((f) =>
                        f.file === file ? { ...f, tags: newTags } : f
                      )
                    );
                  }}
                  onImageSubmit={handleImageSubmit}
                />
              </div>

              <Button
                onClick={() =>
                  setCurrentIndex(
                    currentIndex === files.length - 1 ? 0 : currentIndex + 1
                  )
                }
              >
                Next →
              </Button>
            </div>
          </div>
        )}

        {files.length === 0 && (
          <div className="text-center py-12">
            <p className="text-lg opacity-70">
              No images selected. Drag and drop above to start.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};

export default UploadPage;
