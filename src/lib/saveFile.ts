/** Offers a file: the share sheet on phones, a download elsewhere. */
export async function saveFile(name: string, text: string, { type, title }: { type: string; title: string }) {
  const file = new File([text], name, { type });
  const isPhone = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
  if (isPhone && navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file], title });
    return;
  }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = name;
  document.body.append(link);
  link.click();
  setTimeout(() => {
    URL.revokeObjectURL(link.href);
    link.remove();
  }, 1500);
}
