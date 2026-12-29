/** De achtergrondkaart van PDOK (Kadaster) als tegels in Web Mercator. */
export function pdokBaseMapUrl(style: "standaard" | "grijs") {
  return `https://service.pdok.nl/brt/achtergrondkaart/wmts/v2_0/${style}/EPSG:3857/{z}/{x}/{y}.png`;
}
