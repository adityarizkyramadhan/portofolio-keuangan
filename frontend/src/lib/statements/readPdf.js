// Membuka PDF di perangkat pengguna. File dan password tidak dikirim ke server.
// Build "legacy" dipakai supaya jalan di browser HP yang lebih lama.
export async function readPdf(file, password) {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url).toString();

  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), password: password || undefined });
  try {
    const doc = await task.promise;
    const pages = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const content = await (await doc.getPage(n)).getTextContent();
      pages.push(content.items.filter((i) => i.str?.trim()).map((i) => ({ s: i.str.trim(), x: i.transform[4], y: i.transform[5] })));
    }
    return pages;
  } finally {
    await task.destroy();
  }
}
