<template>
  <article class="issue-details">
    <div class="issue-details-heading d-flex align-start">
      <div class="issue-details-title">
        <h1>{{ issue.title }}</h1>
        <time
          v-if="issueDate"
          :datetime="issueDate.toISOString()"
          class="d-block text-body-2 text-medium-emphasis mb-3"
        >
          {{ dateFormat.format(issueDate) }}
        </time>
      </div>
      <ShareButton :title="issue.title" class="mt-2" />
    </div>

    <div class="issue-details-chips d-flex flex-wrap align-center ga-2 mb-4">
      <CategoryChip v-if="issue.legend" :legend="issue.legend" />

      <Tag v-for="tag in issue.tags" :key="tag" :tag="getTag(tag)" />
    </div>

    <!-- Street View-voorvertoningen openen geen lightbox: die laden via useStreetViewEmbeds.ts -->
    <ImageViewer selector="img:not(.streetview-embed img)">
      <!-- The API sanitizes descriptions on create/update with sanitizeHtml. -->
      <!-- eslint-disable vue/no-v-html -->
      <div
        ref="descriptionRef"
        class="ql-editor viewer"
        @click="onDescriptionClick"
        v-html="issue.description"
      />
      <!-- eslint-enable vue/no-v-html -->
    </ImageViewer>

    <template v-if="isAuthenticated && issue.id">
      <v-divider class="my-6" />
      <IssueComments :issue-id="issue.id" />
    </template>
  </article>
</template>

<script setup lang="ts">
import type { Issue } from "~~/shared/types/Issue";

const { status } = useAuth();
const isAuthenticated = computed(() => status.value === "authenticated");

const { issue } = defineProps<{
  issue: Issue;
}>();

const { getTag } = useTagsApi();

// A fixed time zone keeps server and client rendering the same date.
const dateFormat = new Intl.DateTimeFormat("nl-NL", {
  dateStyle: "long",
  timeZone: "Europe/Amsterdam",
});

// Date of the last change (the API falls back to the creation date).
const issueDate = computed(() => parseDbTimestamp(issue.updated_at));

// if a link is relative, use navigateTo()
function handleLocalLinks(event: MouseEvent) {
  const target = event.target;
  if (!(target instanceof Element)) {
    return;
  }

  const link = target.closest("a");
  const href = link?.getAttribute("href");
  if (
    !link ||
    !href ||
    /^[a-z][a-z\d+.-]*:/i.test(href) ||
    href.startsWith("//") ||
    href.startsWith("#")
  ) {
    return;
  }

  event.preventDefault();
  const destination = new URL(href, window.location.href);
  navigateTo(`${destination.pathname}${destination.search}${destination.hash}`);
}

// Referentie naar de container waarin de omschrijving (via v-html) gerenderd
// wordt. Nodig omdat we daarna handmatig door de resulterende DOM moeten lopen
// (v-html-inhoud is voor Vue "onzichtbare" platte HTML, geen component-tree).
const descriptionRef = ref<HTMLElement | null>(null);
const {
  activate: activateStreetViewEmbeds,
  handleClick: handleStreetViewClick,
} = useStreetViewEmbeds();

// Eén gecombineerde click-handler op de omschrijving-container: zowel interne
// links (handleLocalLinks) als het "klik om Street View te laden"-gedrag
// worden op hetzelfde click-event afgehandeld.
function onDescriptionClick(event: MouseEvent) {
  handleLocalLinks(event);
  handleStreetViewClick(event);
}

// Bij eerste keer tonen: verrijk alle streetview-embeds in de zojuist
// gerenderde omschrijving met hun "klik om te laden"-knop.
onMounted(() => {
  if (descriptionRef.value) {
    activateStreetViewEmbeds(descriptionRef.value);
  }
});

// v-html zet bij een andere omschrijving (ander issue) verse DOM neer zonder overlay-knoppen.
// flush: "post" zodat de nieuwe HTML al in de DOM staat.
watch(
  () => issue.description,
  () => {
    if (descriptionRef.value) {
      activateStreetViewEmbeds(descriptionRef.value);
    }
  },
  { flush: "post" },
);
</script>
<style>
/* One inset for title, date, chips and description: Quill's own padding,
   so the description text stays where it was. */
.issue-details {
  --issue-details-inset: 15px;
}

.issue-details-title {
  flex: 1;
  min-width: 0;
  padding-inline-start: var(--issue-details-inset);
}

/* The global h1 padding scales with the font size; only keep it vertically. */
.issue-details-title > h1 {
  overflow-wrap: anywhere;
  padding-inline: 0;
}

.issue-details-chips {
  padding-inline: var(--issue-details-inset);
}

.issue-details .ql-editor.viewer {
  padding-inline: var(--issue-details-inset);
}

/* Wrapper-element voor een streetview-embed: bevat afwisselend de statische
   voorvertoning + knop, of (na een klik) het live Google-iframe. */
.streetview-embed {
  position: relative;
  display: block;
}

/* Een inline img laat onder zich ruimte vrij voor de baseline; de overlay-knop
   (inset: 0) zou die strook ook bedekken en als grijze rand tonen. */
.streetview-embed img {
  display: block;
}

/* Zelfde beeldverhouding (8:5 = 640:400) als de server-side opgehaalde
   voorvertoning, zodat het live iframe na het klikken exact hetzelfde stukje
   van de panoramafoto laat zien (een afwijkende beeldverhouding zorgt voor een
   ander effectief gezichtsveld, ook bij identieke heading/pitch/fov). */
.streetview-embed iframe {
  width: 100%;
  height: auto;
  aspect-ratio: 8 / 5;
}

/* "Klik om Street View te laden"-overlay, precies over de voorvertoning heen. */
.streetview-load-btn {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  background: rgba(0, 0, 0, 0.45);
  color: #fff;
  border: none;
  font: inherit;
  cursor: pointer;

  /* dit overrides een setting van quill-editor */
  white-space: initial;
}

.streetview-load-btn .warning {
  font-style: italic;
  font-size: x-small;
  display: block;
}

/* Zodra geladen wordt de knop door useStreetViewEmbeds.ts al helemaal uit de
   DOM verwijderd (replaceChildren) - deze regel is puur een extra vangnet. */
.streetview-embed[data-loaded="true"] .streetview-load-btn {
  display: none;
}
</style>
