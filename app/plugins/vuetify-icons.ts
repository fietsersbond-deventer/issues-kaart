import { h } from "vue";
import { aliases } from "vuetify/iconsets/mdi";
import type { IconProps, IconSet } from "vuetify";
import { Icon } from "#components";
import { toIconifyName } from "~/utils/toIconifyName";

// Vuetify tekent "mdi-name" als SVG via @nuxt/icon, zodat het volledige
// MDI-font (font plus CSS) niet meer bij elke bezoeker wordt geladen.
const svgIcons: IconSet = {
  component: ({ icon, tag }: IconProps) =>
    h(tag, [h(Icon, { name: toIconifyName(String(icon)) })]),
};

export default defineNuxtPlugin((nuxtApp) => {
  nuxtApp.hook("vuetify:before-create", ({ vuetifyOptions }) => {
    vuetifyOptions.icons = {
      defaultSet: "mdi",
      aliases,
      sets: { mdi: svgIcons },
    };
  });
});
