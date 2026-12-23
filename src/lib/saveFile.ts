/** Offers a JSON file: the share sheet on phones, a download elsewhere. */
export async function saveFile(name: string, text: string) {
  const file = new File([text], name, { type: 'application/json' });
  const isPhone = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
  if (isPhone && navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file], title: 'Budget backup' });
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
