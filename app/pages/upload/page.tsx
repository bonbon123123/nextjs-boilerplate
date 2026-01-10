"use client";
import { useState, useEffect } from "react";
import { useDropzone } from "react-dropzone";
import ImageDisplay from "@/app/components/ImageDisplay";
import Button from "@/app/components/Button";

interface FileWithTags {
  file: File;
  tags: string[];
}

interface JobStatus {
  job_id: string;
  status: "queued" | "processing" | "completed" | "failed";
  total: number;
  processed: number;
  results?: any[];
  error?: string;
}

// Funkcja pomocnicza do pobierania wymiarów obrazu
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
  const [batchStatus, setBatchStatus] = useState<string>("");
  const [showUploadAll, setShowUploadAll] = useState(false);
  const [uploadingAll, setUploadingAll] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [currentJobId, setCurrentJobId] = useState<string | null>(null);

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

  const clearAllFiles = () => {
    if (confirm(`Remove all ${files.length} files?`)) {
      setFiles([]);
      setCurrentIndex(0);
    }
  };

  // Polling statusu joba
  const pollJobStatus = async (jobId: string): Promise<JobStatus> => {
    const response = await fetch(`${ML_SERVICE_URL}/job/${jobId}`);
    if (!response.ok) {
      throw new Error(`Failed to get job status: ${response.status}`);
    }
    return await response.json();
  };

  // Czekaj na zakończenie joba
  const waitForJob = async (jobId: string): Promise<JobStatus> => {
    const POLL_INTERVAL = 2000; // 2 sekundy
    const MAX_POLLS = 1800; // Max 1 godzina (1800 * 2s)

    for (let i = 0; i < MAX_POLLS; i++) {
      const status = await pollJobStatus(jobId);

      // Aktualizuj UI
      if (status.status === "processing") {
        setBatchStatus(
          `Przetwarzanie... ${status.processed || 0}/${status.total}`
        );
        setBatchProgress(
          status.total > 0
            ? Math.round((status.processed / status.total) * 100)
            : 0
        );
      } else if (status.status === "queued") {
        setBatchStatus(`W kolejce... (${status.total} obrazów)`);
      }

      // Sprawdź czy zakończone
      if (status.status === "completed" || status.status === "failed") {
        return status;
      }

      // Czekaj przed kolejnym pollem
      await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL));
    }

    throw new Error("Job timed out after 1 hour");
  };

  const handleBatchAITagging = async () => {
    if (files.length === 0) return;

    setBatchTagging(true);
    setBatchProgress(0);
    setBatchStatus("Wysyłanie do serwera...");

    try {
      const formData = new FormData();
      files.forEach((fileWithTags) => {
        formData.append("files", fileWithTags.file);
      });

      // Dla małych batchów (<=20) użyj synchronicznego endpointu
      if (files.length <= 20) {
        setBatchStatus(`Tagowanie ${files.length} obrazów...`);

        const response = await fetch(`${ML_SERVICE_URL}/predict-batch`, {
          method: "POST",
          body: formData,
        });

        if (!response.ok) {
          const errorData = await response.json().catch(() => ({}));
          throw new Error(
            errorData.error || `ML Service error: ${response.status}`
          );
        }

        const data = await response.json();
        processResults(data.results);
      } else {
        // Dla dużych batchów użyj kolejki
        setBatchStatus("Wysyłanie do kolejki...");

        const submitResponse = await fetch(`${ML_SERVICE_URL}/submit-batch`, {
          method: "POST",
          body: formData,
        });

        if (!submitResponse.ok) {
          throw new Error(`Failed to submit batch: ${submitResponse.status}`);
        }

        const submitData = await submitResponse.json();
        const jobId = submitData.job_id;
        setCurrentJobId(jobId);

        setBatchStatus(`Job utworzony: ${jobId.slice(0, 8)}... Oczekiwanie...`);

        // Czekaj na zakończenie
        const finalStatus = await waitForJob(jobId);

        if (finalStatus.status === "failed") {
          throw new Error(finalStatus.error || "Job failed");
        }

        if (finalStatus.results) {
          processResults(finalStatus.results);
        }
      }
    } catch (error) {
      console.error("Batch AI tagging error:", error);
      alert(
        `Failed to perform batch AI tagging: ${
          error instanceof Error ? error.message : "Unknown error"
        }`
      );
    } finally {
      setBatchTagging(false);
      setBatchProgress(0);
      setBatchStatus("");
      setCurrentJobId(null);
    }
  };

  // Przetwórz wyniki tagowania
  const processResults = (results: any[]) => {
    const allAITags = new Set<string>();

    const updatedFiles = files.map((fileWithTags) => {
      const result = results.find(
        (r: any) => r.filename === fileWithTags.file.name
      );

      if (result && result.confident_tags) {
        const autoTags = result.confident_tags
          .filter((t: any) => t.confidence > 0.5)
          .map((t: any) => t.tag);

        autoTags.forEach((tag: string) => allAITags.add(tag));

        const existingTags = fileWithTags.tags;
        const newTags = [...new Set([...existingTags, ...autoTags])];

        return { ...fileWithTags, tags: newTags };
      }

      return fileWithTags;
    });

    setFiles(updatedFiles);
    setShowUploadAll(true);

    // Zapisz tagi do bazy
    if (allAITags.size > 0) {
      fetch("/api/mongo/tags", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tags: Array.from(allAITags),
          source: "ai",
        }),
      }).catch((err) => console.error("Failed to save batch AI tags:", err));
    }

    alert(`Successfully tagged ${results.length} images!`);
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

        {/* Batch Progress - Rozbudowany */}
        {batchTagging && (
          <div className="card shadow-lg bg-base-200 p-4 mb-4">
            <div className="flex items-center gap-3 mb-2">
              <span className="loading loading-spinner loading-md text-secondary"></span>
              <div>
                <p className="text-sm font-semibold">
                  AI taguje {files.length} obrazów...
                </p>
                <p className="text-xs opacity-70">{batchStatus}</p>
              </div>
            </div>
            {batchProgress > 0 ? (
              <progress
                className="progress progress-secondary w-full"
                value={batchProgress}
                max={100}
              ></progress>
            ) : (
              <progress className="progress progress-secondary w-full"></progress>
            )}
            {currentJobId && (
              <p className="text-xs opacity-50 mt-2">Job ID: {currentJobId}</p>
            )}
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
