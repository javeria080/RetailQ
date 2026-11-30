/**
 * RETAILQ - Browser file download helper
 * Saves a Blob (e.g. an authenticated API response) to disk via a
 * temporary object URL.
 */
export function downloadBlob(blob, fileName) {
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
}

/** Reads the filename out of a Content-Disposition header, if present. */
export function fileNameFromDisposition(header, fallback) {
  const match = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(header || '');
  return match ? decodeURIComponent(match[1]) : fallback;
}

export default downloadBlob;
