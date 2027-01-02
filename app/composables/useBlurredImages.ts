const STORED_IMAGE = /^\/api\/images\/([0-9a-f]{64})$/;

/** Opgeslagen foto's waarvan de tekst een vervaagde versie heeft gekregen. */
const originals = new Set<string>();

export function useBlurredImages() {
  const { showError } = useSnackbar();

  function addOriginal(src: string) {
    const hash = src.match(STORED_IMAGE)?.[1];
    if (hash) originals.add(hash);
  }

  /**
   * Haalt de originelen van de server. Roep dit aan na het opslaan van de tekst:
   * een foto die nog in een tekst staat, blijft bewaard.
   */
  async function deleteOriginals() {
    const hashes = [...originals];
    originals.clear();
    try {
      await Promise.all(
        hashes.map((hash) =>
          $fetch(`/api/images/${hash}`, { method: "DELETE" }),
        ),
      );
    } catch (error) {
      console.error("Failed to delete original image:", error);
      showError("De foto van vóór het vervagen kon niet worden verwijderd");
    }
  }

  return { addOriginal, deleteOriginals };
}
