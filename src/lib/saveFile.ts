export async function saveFile(name, text) {
  const file = new File([text], name, { type: 'application/json' });
  if (
    /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) &&
    navigator.canShare &&
    navigator.canShare({ files: [file] })
  ) {
    await navigator.share({ files: [file], title: 'Budget backup' });
    return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 1500);
}
