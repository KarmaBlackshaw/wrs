const REVOKE_DELAY_MS = 60_000;

export function printPdfBlob(blob: Blob) {
  const url = URL.createObjectURL(blob);
  const frame = document.createElement("iframe");

  frame.style.display = "none";
  frame.src = url;

  frame.addEventListener("load", () => {
    frame.contentWindow?.print();
  });

  document.body.appendChild(frame);

  setTimeout(() => {
    frame.remove();
    URL.revokeObjectURL(url);
  }, REVOKE_DELAY_MS);
}
