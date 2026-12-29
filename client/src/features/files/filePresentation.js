export function previewKind(mime = "") {
  if (/^image\/(jpeg|png|gif|webp|avif|bmp)$/i.test(mime)) return "image";
  if (mime.toLowerCase() === "application/pdf") return "pdf";
  if (/^video\/[a-z0-9.+-]+$/i.test(mime)) return "video";
  if (/^audio\/[a-z0-9.+-]+$/i.test(mime)) return "audio";
  if (/^text\/(plain|csv)$/i.test(mime)) return "text";
  return "unsupported";
}

export function isArchive(mime = "", name = "") {
  return ["application/zip", "application/x-zip-compressed", "application/x-7z-compressed", "application/x-rar-compressed"].includes(mime.toLowerCase()) || /\.(zip|7z|rar)$/i.test(name);
}

export function fileMatchesType(file, type) {
  const mime = file.mimeType ?? "";
  if (type === "all") return true;
  if (["image", "video", "audio"].includes(type)) return mime.toLowerCase().startsWith(`${type}/`);
  if (type === "document") return /^(application\/(pdf|msword|vnd\.|rtf)|text\/)/i.test(mime);
  return !/^(image|video|audio|text)\//i.test(mime) && !/^application\/(pdf|msword|vnd\.|rtf)/i.test(mime);
}

export function buildFolderPath(folder, byId) {
  const names = [folder.name];
  let parent = byId.get(folder.parentId);
  const visited = new Set([folder.id]);
  while (parent && !visited.has(parent.id)) { visited.add(parent.id); names.unshift(parent.name); parent = byId.get(parent.parentId); }
  return names.join(" / ");
}
