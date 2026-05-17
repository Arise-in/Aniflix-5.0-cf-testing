export async function searchTraceMoeFile(file) {
  const buffer = await file.arrayBuffer();
  const response = await fetch("https://api.trace.moe/search", {
    method: "POST",
    headers: {
      "Content-Type": file.type || "image/jpeg",
    },
    body: buffer,
  });

  if (!response.ok) {
    throw new Error(`trace.moe API failed with status ${response.status}`);
  }

  return response.json();
}

export async function searchTraceMoeUrl(url) {
  const response = await fetch(
    `https://api.trace.moe/search?url=${encodeURIComponent(url)}`,
  );

  if (!response.ok) {
    throw new Error(`trace.moe API failed with status ${response.status}`);
  }

  return response.json();
}
